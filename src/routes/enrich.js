import { enrichInputSchema, enrichOutputSchema } from "../llm/schemas.js";
import { Router } from 'express';
import OpenAI from 'openai';
import { readFile } from 'node:fs/promises';

const router = Router();

const client = new OpenAI({
    baseURL: process.env.LLM_BASE_URL,
    apiKey: process.env.LLM_API_KEY
});

const systemPrompt = await readFile(
    new URL("../../prompts/enrich-v1.md", import.meta.url),
    "utf-8"
);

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
            const response = await client.chat.completions.create({
                model: process.env.LLM_MODEL,
                temperature: 0.2,
                messages: [
                    { role: "system", content: systemPrompt },
                    { role: "user", content: userMessage }
                ]
            });
            const rawOutput = response.choices[0].message.content;

            return res.status(200).type("text/plain").send(rawOutput);
        }
        
    } catch (error) {
        console.error("Unexpected error in /enrich:", error);
        return res.status(500).json({ error: "Internal server error" });
    }
});

export default router;