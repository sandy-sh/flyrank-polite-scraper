import { z } from 'zod';

const enrichInputSchema = z.object ({
    title: z.string().min(1).max(300),
    description: z.string().max(3000).optional()
});

const enrichOutputSchema = z.object ({
    category: z.enum(["fiction", "non_fiction", "poetry", "other"]),
    summary: z.string(),
    quality_flags: z.array(
        z.enum([
            "insufficient_information", 
            "ambiguous_category", 
            "uncertain_summary"]))
});

export {
    enrichInputSchema,
    enrichOutputSchema
};