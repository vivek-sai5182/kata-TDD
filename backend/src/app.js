import express from 'express';
import cors from 'cors';
import { authRouter } from './routes/auth';
import { eventsRouter } from './routes/events';
import { protect } from './utils/protect';

const app = express();

// Middlewares
app.use(cors());
app.use(express.json());
app.use(protect)
// Routes 
app.use("/api/auth",authRouter)
app.use("/api/events",eventsRouter)
export default app;