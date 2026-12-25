import 'dotenv/config';
import { createApp } from './createApp';
import { missingEnv } from './config/env';

const app = createApp();

// Vercel's Express preset imports this default export (src/index.ts); everywhere else we listen ourselves.
// Keep no src/app.ts or src/server.ts: Vercel would pick it as the entrypoint instead.
if (!process.env.VERCEL) {
  const missing = missingEnv();
  if (missing.length) {
    console.error(`Missing environment variables: ${missing.join(', ')}`);
    process.exit(1);
  }
  const port = process.env.PORT || 5000;
  const server = app.listen(port, () => console.log(`Coram API listening on ${port}`));
  for (const signal of ['SIGINT', 'SIGTERM'] as const) {
    process.on(signal, () => server.close(() => process.exit(0)));
  }
}

export default app;
