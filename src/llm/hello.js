import 'dotenv/config';
console.log({
    baseURL: process.env.LLM_BASE_URL,
    hasApiKey: Boolean(process.env.LLM_API_KEY),
    model: process.env.LLM_MODEL,
});
import OpenAI from "openai";

const client = new OpenAI ({
    baseURL: process.env.LLM_BASE_URL,   
    apiKey:  process.env.LLM_API_KEY,    
});

const res = await client.chat.completions.create({
    model: process.env.LLM_MODEL,        
    messages: [{ role: "user", content: "Reply with exactly the word: ready" }],
});
console.log(res.choices[0].message.content);
