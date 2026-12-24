/// <reference path="./types/express.d.ts" />
import express, { NextFunction } from 'express';
import cors from 'cors';
import dotenv from 'dotenv';
import uploadRoutes from './routes/uploadRoutes';
import chatRoutes from './routes/chatRoutes';
import clientRoutes from './routes/clientRoutes';
import caseRoutes from './routes/caseRoutes';
import firmRoutes from './routes/firmRoutes';
import matterRoutes from './routes/matterRoutes';
import workItemRoutes from './routes/workItemRoutes';
import taskRoutes from './routes/taskRoutes';
import diaryRoutes from './routes/diaryRoutes';
import { requireAuth } from './middleware/auth';

dotenv.config();

const app = express();
const port = process.env.PORT || 5000;

const allowedOrigins = (process.env.CORS_ALLOWED_ORIGINS || 'http://localhost:3000')
  .split(',')
  .map((origin) => origin.trim())
  .filter(Boolean);

app.use((req, res, next) => {
  const origin = req.get('origin');
  const host = req.get('host');
  const forwardedProtocol = req.get('x-forwarded-proto')?.split(',')[0]?.trim();
  const protocol = forwardedProtocol || req.protocol;
  const requestOrigin = host ? `${protocol}://${host}` : null;

  // Same-origin requests (the production Vercel routing model) do not need CORS.
  if (!origin || origin === requestOrigin) return next();

  return cors({
    origin(originValue, callback) {
      if (originValue && allowedOrigins.includes(originValue)) {
        return callback(null, true);
      }
      return callback(new Error('Origin is not allowed by this API'));
    },
    methods: ['GET', 'POST', 'PUT', 'PATCH', 'DELETE', 'OPTIONS'],
    allowedHeaders: ['Content-Type', 'Authorization', 'X-Firm-Id'],
    credentials: false,
  })(req, res, next);
});
app.use(express.json());

// import rateLimit from 'express-rate-limit';

/*
const limiter = rateLimit({
  windowMs: 15 * 60 * 1000, // 15 minutes
  max: 100, // limit each IP to 100 requests per windowMs
  // @ts-ignore
  keyGenerator: (req) => req.auth?.userId || req.ip || '127.0.0.1', // Fallback to localhost if IP is weird
  standardHeaders: true,
  legacyHeaders: false,
});
*/

// app.use(limiter);

import type { Request, Response } from 'express';

// Routes
app.use('/api/upload', uploadRoutes); 
app.use('/api/chat', chatRoutes); 
app.use('/api/clients', clientRoutes);
app.use('/api/cases', caseRoutes);
app.use('/api/firms', firmRoutes);
app.use('/api/matters', matterRoutes);
app.use('/api/work-items', workItemRoutes);
app.use('/api/tasks', taskRoutes);
app.use('/api/diary', diaryRoutes);

app.get('/', (req: Request, res: Response) => {
  res.send('Legal AI Assistant Backend is running');
});

// Example protected route
app.get('/api/protected', requireAuth, (req: Request, res: Response) => {
  // @ts-ignore
  res.json({ message: 'This is a protected route', auth: req.auth });
});

// Global Error Handler
app.use((err: any, req: Request, res: Response, next: NextFunction) => {
  console.error('[Global Error Handler]:', err);
  res.status(500).json({ error: err.message || 'Internal Server Error' });
});

app.listen(port, () => {
  console.log(`Server is running on port ${port}`);
});
