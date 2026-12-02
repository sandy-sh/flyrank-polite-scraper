import { enrichInputSchema, enrichOutputSchema } from "../llm/schemas.js";
import { Router } from 'express';
import OpenAI from 'openai';
import { readFile, mkdir, appendFile } from 'node:fs/promises';

const router = Router();

const client = new OpenAI({
    baseURL: process.env.LLM_BASE_URL,
    apiKey: process.env.LLM_API_KEY
});

const systemPrompt = await readFile(
    new URL("../../prompts/enrich-v1.md", import.meta.url),
    "utf-8"
);

const quarantinePath = new URL("../../logs/quarantine.jsonl", import.meta.url);

function extractJsonObject (rawText) {
    if (typeof rawText !== "string") return "";

    // Strip markdown code fences if present
    const strippedText = rawText.trim().replace(/^```(?:json)?\s*/i, "").replace(/\s*```$/i, "").trim();

    // Find the outermost { ... } in case extra prose was added around it
    const firstBrace = strippedText.indexOf("{");
    const lastBrace = strippedText.lastIndexOf("}");

    if (firstBrace !== -1 && lastBrace > firstBrace) {
        return strippedText.slice(firstBrace, lastBrace + 1);
    }

    return strippedText;
}

function parseAndValidate (rawText) {
    let parsed;
    try {
        const jsonString = extractJsonObject(rawText);
        parsed = JSON.parse(jsonString);
    } catch (parseError) {
        return {
            ok: false,
            error: `Invalid JSON: ${parseError.message}`
        };
    }

    const result = enrichOutputSchema.safeParse(parsed);
    if (!result.success) {
        return {
            ok: false,
            error: `Schema validation failed: ${JSON.stringify(result.error.issues)}`
        };
    }

    return {
        ok: true,
        data: result.data
    }
}

async function quarantineFailure ({ input, rawText, repairOutput, error, promptVersion }) {
    await mkdir(new URL("../../logs", import.meta.url), { recursive: true });
    const entry = {
        timestamp: new Date().toISOString(),
        prompt_version: promptVersion,
        input,
        raw_output: rawText,
        repair_output: repairOutput,
        error
    };

    await appendFile(quarantinePath, JSON.stringify(entry) + "\n", "utf-8");

}

router.post("/enrich", async (req, res) => {
    try {
        const inputData = req.body;
        const validationResult = enrichInputSchema.safeParse(inputData);

        if (!validationResult.success) {
            return res.status(400).json({ 
                error: "Invalid input data", 
                details: validationResult.error.issues
            });
        }

        if (process.env.LLM_STUB === "1") {
            const stubResponse = {
                category: "other",
                summary: "Stub enrichment result.",
                quality_flags: []
            };

            const outputValidationResult = enrichOutputSchema.safeParse(stubResponse);
            if (!outputValidationResult.success) {
                return res.status(500).json({
                    error: "Stub response validation failed",
                    details: outputValidationResult.error.issues
                });
            }

            return res.status(200).json(outputValidationResult.data);
        } else {
            const userMessage = JSON.stringify(validationResult.data, null, 2);
            const messages = [
                { role: "system", content: systemPrompt },
                { role: "user", content: userMessage }
            ]
            const response = await client.chat.completions.create({
                model: process.env.LLM_MODEL,
                temperature: 0.2,
                messages
            });

            const rawText = response.choices[0].message.content;

            let result = parseAndValidate(rawText);
            let repairOutput = null;

            if (!result.ok) {
                console.warn("[WARN] Attempt 1 failed validation, running repair retry:", result.error);

                const repairResponse = await client.chat.completions.create({
                    model: process.env.LLM_MODEL,
                    temperature: 0.2,
                    messages: [
                        ...messages,
                        { role: "assistant", content: rawText },
                        { role: "user", content: `Validation error: ${result.error}\n\nYour previous answer was rejected for this reason. Return only corrected JSON matching the schema.` }
                    ]
                });

                repairOutput = repairResponse.choices[0].message.content;
                result = parseAndValidate(repairOutput);
            }
            
            if (!result.ok) {
                await quarantineFailure({
                    input: validationResult.data,
                    rawText,
                    repairOutput,
                    error: result.error,
                    promptVersion: "enrich-v1"
                });

                return res.status(422).json({
                    error: "Model output could not be validated against the schema after repair retry.",
                    details: result.error
                });
            }

            return res.status(200).json(result.data);
        }
        
    } catch (error) {
        console.error("Unexpected error in /enrich:", error);
        return res.status(500).json({ error: "Internal server error" });
    }
});

export default router;