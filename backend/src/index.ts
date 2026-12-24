/// <reference path="./types/express.d.ts" />
import express, { type Request, type Response, type NextFunction } from 'express';
import cors from 'cors';
import helmet from 'helmet';
import { rateLimit } from 'express-rate-limit';
import dotenv from 'dotenv';
import clientRoutes from './routes/clientRoutes';
import firmRoutes from './routes/firmRoutes';
import matterRoutes from './routes/matterRoutes';
import workItemRoutes from './routes/workItemRoutes';
import taskRoutes from './routes/taskRoutes';
import diaryRoutes from './routes/diaryRoutes';
import { getSupabaseConfig } from './config/userSupabase';
import { logger } from './lib/logger';

dotenv.config();

const app = express();
const port = Number(process.env.PORT) || 5000;

app.disable('x-powered-by');
app.set('trust proxy', 1);

app.use(
  helmet({
    crossOriginResourcePolicy: { policy: 'cross-origin' },
  }),
);

const allowedOrigins = (process.env.CORS_ALLOWED_ORIGINS || 'http://localhost:3000')
  .split(',')
  .map((origin) => origin.trim())
  .filter(Boolean);

class CorsOriginError extends Error {
  statusCode = 403;
  constructor(message: string) {
    super(message);
    this.name = 'CorsOriginError';
  }
}

app.use((req, res, next) => {
  const origin = req.get('origin');
  const host = req.get('host');
  const forwardedProtocol = req.get('x-forwarded-proto')?.split(',')[0]?.trim();
  const protocol = forwardedProtocol || req.protocol;
  const requestOrigin = host ? `${protocol}://${host}` : null;

  // Same-origin requests (the production Vercel Services routing model) do not need CORS.
  if (!origin || origin === requestOrigin) return next();

  return cors({
    origin(originValue, callback) {
      if (originValue && allowedOrigins.includes(originValue)) {
        return callback(null, true);
      }
      return callback(new CorsOriginError('Origin is not allowed by this API.'));
    },
    methods: ['GET', 'POST', 'PUT', 'PATCH', 'DELETE', 'OPTIONS'],
    allowedHeaders: ['Content-Type', 'Authorization', 'X-Firm-Id'],
    credentials: false,
  })(req, res, next);
});

app.use(express.json({ limit: '1mb' }));

if (process.env.RATE_LIMIT_ENABLED !== 'false') {
  const apiLimiter = rateLimit({
    windowMs: 15 * 60 * 1000,
    limit: 300,
    standardHeaders: 'draft-7',
    legacyHeaders: false,
    message: { error: 'Too many requests. Please slow down and try again shortly.' },
  });
  app.use('/api', apiLimiter);
}

// Health check (unauthenticated, no sensitive configuration leaked)
app.get('/api/health', (_req: Request, res: Response) => {
  res.json({
    status: 'ok',
    service: 'coram-api',
    timestamp: new Date().toISOString(),
  });
});

app.get('/', (_req: Request, res: Response) => {
  res.json({
    service: 'Coram API',
    status: 'running',
  });
});

// Core practice routes
app.use('/api/firms', firmRoutes);
app.use('/api/clients', clientRoutes);
app.use('/api/matters', matterRoutes);
app.use('/api/work-items', workItemRoutes);
app.use('/api/tasks', taskRoutes);
app.use('/api/diary', diaryRoutes);

// Deliberately disabled legacy endpoints
app.use(['/api/cases', '/api/chat', '/api/upload'], (_req, res) => {
  res.status(410).json({
    error: 'This legacy feature is disabled until firm-scoped access and private document storage are complete.',
  });
});

// JSON 404 catch-all for API routes
app.use('/api', (_req: Request, res: Response) => {
  res.status(404).json({ error: 'API route not found.' });
});

// Global error handler
app.use((err: unknown, _req: Request, res: Response, _next: NextFunction) => {
  if (err instanceof CorsOriginError) {
    res.status(err.statusCode).json({ error: err.message });
    return;
  }

  if (
    err instanceof SyntaxError &&
    'status' in err &&
    (err as unknown as { status?: unknown }).status === 400
  ) {
    res.status(400).json({ error: 'Malformed JSON request body.' });
    return;
  }

  if (
    err &&
    typeof err === 'object' &&
    (err as { type?: unknown }).type === 'entity.too.large'
  ) {
    res.status(413).json({ error: 'Request payload is too large.' });
    return;
  }

  logger.error('Unhandled API error', {
    error: err instanceof Error ? err.message : 'unknown',
  });
  res.status(500).json({ error: 'An unexpected server error occurred.' });
});

if (require.main === module) {
  if (!getSupabaseConfig()) {
    logger.warn('SUPABASE_URL or SUPABASE_ANON_KEY is not set; authenticated endpoints will return 503');
  }

  const server = app.listen(port, () => {
    logger.info('Coram API server started', { port });
  });

  const shutdown = (signal: string) => {
    logger.info('Shutting down Coram API server', { signal });
    server.close(() => {
      process.exit(0);
    });
    setTimeout(() => process.exit(1), 10_000).unref();
  };

  process.on('SIGTERM', () => shutdown('SIGTERM'));
  process.on('SIGINT', () => shutdown('SIGINT'));
}

export default app;
