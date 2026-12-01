import 'dotenv/config';
import { enrichInputSchema, enrichOutputSchema } from "../llm/schemas.js";
import { Router } from 'express';

const router = Router();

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
            return res.status(503).json({
                error: "LLM enrichment service is not yet activated"
            });
        }
        
    } catch (error) {
        console.error("Unexpected error in /enrich:", error);
        return res.status(500).json({ error: "Internal server error" });
    }
});

export default router;