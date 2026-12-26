/// <reference path="./types/express.d.ts" />
import express, { type ErrorRequestHandler } from 'express';
import cors from 'cors';
import helmet from 'helmet';
import rateLimit from 'express-rate-limit';
import { randomUUID } from 'node:crypto';
import { currentFirm, firms, invitations, members } from './routes/firmRoutes';
import captureRoutes from './routes/captureRoutes';
import clientRoutes from './routes/clientRoutes';
import matterRoutes from './routes/matterRoutes';
import workItemRoutes from './routes/workItemRoutes';
import taskRoutes from './routes/taskRoutes';
import diaryRoutes from './routes/diaryRoutes';
import { missingEnv } from './config/env';
import { HttpError } from './lib/http';

export const createApp = () => {
  const app = express();
  // One proxy hop (Vercel) sets X-Forwarded-For.
  app.set('trust proxy', 1);
  app.use(helmet());

  app.use((req, res, next) => {
    const started = Date.now();
    const requestId = randomUUID();
    res.setHeader('X-Request-Id', requestId);
    res.setHeader('Cache-Control', 'no-store');
    res.on('finish', () => {
      if (process.env.NODE_ENV === 'test') return;
      // Path only: query strings can contain client names.
      console.log(JSON.stringify({ level: 'info', requestId, method: req.method, path: req.path, status: res.statusCode, ms: Date.now() - started }));
    });
    next();
  });

  app.get('/api/health', (_req, res) => {
    const ok = missingEnv().length === 0;
    res.status(ok ? 200 : 503).json({ status: ok ? 'ok' : 'misconfigured' });
  });

  const allowedOrigins = (process.env.CORS_ALLOWED_ORIGINS || 'http://localhost:3000')
    .split(',').map((origin) => origin.trim()).filter(Boolean);

  app.use((req, res, next) => {
    const origin = req.get('origin');
    // Same-origin requests (the production routing model) do not need CORS.
    if (!origin || origin === `${req.protocol}://${req.host}`) return next();
    if (!allowedOrigins.includes(origin)) return next(new HttpError(403, 'Origin is not allowed by this API'));
    return cors({
      origin,
      methods: ['GET', 'POST', 'PUT', 'PATCH', 'DELETE', 'OPTIONS'],
      allowedHeaders: ['Content-Type', 'Authorization', 'X-Firm-Id', 'X-Google-Token'],
    })(req, res, next);
  });

  // Generous because a whole office usually shares one IP address.
  app.use(rateLimit({ windowMs: 15 * 60 * 1000, limit: 1500, standardHeaders: 'draft-8', legacyHeaders: false }));
  // Before the global parser: photos need a larger limit.
  app.use('/api/capture', captureRoutes);
  app.use(express.json({ limit: '100kb' }));

  app.use('/api/firms', firms);
  app.use('/api/firm', currentFirm);
  app.use('/api/members', members);
  app.use('/api/invitations', invitations);
  app.use('/api/clients', clientRoutes);
  app.use('/api/matters', matterRoutes);
  app.use('/api/work-items', workItemRoutes);
  app.use('/api/tasks', taskRoutes);
  app.use('/api/diary', diaryRoutes);

  app.use((_req, res) => {
    res.status(404).json({ error: 'Not found' });
  });

  const onError: ErrorRequestHandler = (error, req, res, _next) => {
    if (error?.confirm === true) return void res.status(409).json({ error: error.message, confirm: true });
    const status = error instanceof HttpError ? error.status
      : typeof error?.status === 'number' && error.status < 500 ? error.status : 500;
    if (status >= 500) {
      console.error(JSON.stringify({ level: 'error', path: req.path, message: String(error?.message ?? error) }));
    }
    const message = error instanceof HttpError ? error.message
      : status === 413 ? 'The request is too large.'
      : status < 500 ? 'The request could not be read.'
      : 'Something went wrong. Please try again.';
    res.status(status).json({ error: message });
  };
  app.use(onError);

  return app;
};
