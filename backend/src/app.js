import express from 'express';
import cors from 'cors';
import { authRouter } from './routes/auth';
import { eventsRouter } from './routes/events';
import { protect } from './utils/protect';
import { bookingsRouter } from './routes/bookings';

const app = express();

// Middlewares
app.use(cors());
app.use(express.json())

// Routes 
app.use("/api/auth",authRouter)
app.use("/api/events",protect,eventsRouter)
app.use("/api/bookings",protect,bookingsRouter)


export default app;