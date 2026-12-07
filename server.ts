import 'dotenv/config';
import express from 'express';
import fs from 'node:fs';
import path from 'node:path';
import { createServer as createViteServer } from 'vite';
import { loadEnvironment } from './infrastructure/env/env.schema.ts';
import { createApiRouter } from './apps/api/src/app.module.ts';

async function bootstrap() {
  const env = loadEnvironment();
  const app = express();

  app.set('trust proxy', 1);
  app.use(createApiRouter());

  if (env.NODE_ENV !== 'production') {
    const vite = await createViteServer({
      server: { middlewareMode: true },
      appType: 'spa',
    });
    app.use(vite.middlewares);
  } else {
    const distDir = path.resolve(process.cwd(), 'dist');
    if (fs.existsSync(distDir)) {
      app.use(express.static(distDir));
      app.get('*', (_req, res) => {
        res.sendFile(path.join(distDir, 'index.html'));
      });
    }
  }

  app.listen(env.PORT, '0.0.0.0', () => {
    console.log(
      JSON.stringify({
        level: 'info',
        message: `MAS Q TRADING unified server listening on port ${env.PORT}`,
        environment: env.NODE_ENV,
        docs: `http://localhost:${env.PORT}/api/docs`,
      }),
    );
  });
}

bootstrap().catch((err) => {
  console.error('Failed to start MAS Q TRADING server:', err);
  process.exit(1);
});
