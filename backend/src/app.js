import express from 'express';
import cors from 'cors';
import { authRouter } from './routes/auth';

const app = express();

// Middlewares
app.use(cors());
app.use(express.json());

// Routes will go here
app.use("/api/auth",authRouter)
export default app;