import express from 'express';
import cors from 'cors';
import { authRouter } from './routes/auth.js';
import { eventsRouter } from './routes/events.js';
import { protect } from './utils/protect.js';
import { bookingsRouter } from './routes/bookings.js';
import { streamRouter } from './routes/stream.js';


const app = express();

// Middlewares
app.use(cors());
app.use(express.json())

// Routes 
app.use("/api/events", streamRouter);
app.use("/api/auth",authRouter)
app.use("/api/events",protect,eventsRouter)
app.use("/api/bookings",protect,bookingsRouter)


export default app;