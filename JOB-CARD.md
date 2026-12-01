# Job card
What it does (one sentence):  Enriches scraped book records by assigning a category, generating a one-sentence summary, and identifying potential data quality issues.
Input                      :    {
                                    "title": "string, required, maximum of 300 characters",
                                    "description": "string, optional, maximum of 3000 characters"
                                }
Output                     :    {
                                    "category": "one of [fiction|non_fiction|poetry|other]",
                                    "summary": "one short sentence",
                                    "quality_flags": []
                                }
It must never               :   - Invent information that is not supported by the input.
                                - Return a category outside the predefined list.
                                - Add fields that are not included in the output schema.
                                - Return free text outside the JSON object.
                                - Treat missing information as confirmed facts.
When unsure it should       :   - Return category "other" when the book cannot be confidently classified.
                                - Return an empty summary if there is insufficient information to generate a reliable summary.
                                - Add the appropriate quality flag when information is insufficient or ambiguous.
                                - Never guess or fabricate book details.
Allowed quality_flags       :   - insufficient_information
                                - ambiguous_category
                                - uncertain_summary