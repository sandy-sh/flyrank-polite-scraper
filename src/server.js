import express from 'express';
import enrichRouter  from './routes/enrich.js';
import 'dotenv/config';

const app = express();

app.use(express.json());
app.use(enrichRouter);

app.listen(3000, () => {
    console.log('Server is running on port 3000');
});