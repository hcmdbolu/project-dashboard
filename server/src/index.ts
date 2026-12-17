// Load .env variables into process.env before importing routes/clients
import 'dotenv/config';
import { gzip } from 'node:zlib';
import cors from 'cors';
import express, { NextFunction, Request, Response } from 'express';
import helmet from 'helmet';
// Daily 01:00 WAT cron scheduler (overdue actions + health score snapshots)
import { startOverdueActionsCron } from './jobs/overdueActions.js';
// Modular API route handlers
import adminRouter from './routes/admin.js';
import budgetsRouter from './routes/budgets.js';
import departmentsRouter from './routes/departments.js';
import executiveRouter from './routes/executive.js';
import healthRouter from './routes/health.js';
import portfolioRouter from './routes/portfolio.js';

// Initialize Express application and resolve listening port (Render injects PORT)
const app = express();
const port = Number(process.env.PORT || 4000);

// Trust Render's reverse TLS proxy for accurate protocol/client IP headers
app.set('trust proxy', 1);

// Parse comma-separated CORS origins and strip trailing slashes so browser Origin matches exactly
const allowedOrigins = (process.env.CORS_ORIGIN || 'http://localhost:5173')
  .split(',')
  .map((origin) => origin.trim().replace(/\/+$/, ''))
  .filter(Boolean);

// Apply standard security HTTP headers
app.use(helmet());
// Allow credentialed cross-origin requests from Vercel frontend and local dev server
app.use(
  cors({
    origin: allowedOrigins,
    credentials: true,
  })
);
// Parse JSON request bodies up to 2 MB (supports bulk Excel project imports)
app.use(express.json({ limit: '2mb' }));

// Lightweight native gzip response compression for JSON/CSV payloads > 1 KB (cuts bandwidth by ~80%)
app.use((req: Request, res: Response, next: NextFunction) => {
  const acceptEncoding = req.headers['accept-encoding'] || '';
  if (!acceptEncoding.includes('gzip')) {
    next();
    return;
  }

  const originalSend = res.send.bind(res);
  res.send = ((body?: unknown): Response => {
    if (res.headersSent || res.getHeader('Content-Encoding')) {
      return originalSend(body);
    }

    let buf: Buffer | null = null;
    if (typeof body === 'string') {
      buf = Buffer.from(body, 'utf8');
    } else if (Buffer.isBuffer(body)) {
      buf = body;
    }

    // Only compress text/JSON/CSV responses larger than 1 KB
    if (!buf || buf.length < 1024) {
      return originalSend(body);
    }

    gzip(buf, (err, compressed) => {
      if (err || res.headersSent) {
        originalSend(body);
        return;
      }
      res.setHeader('Content-Encoding', 'gzip');
      res.setHeader('Vary', 'Accept-Encoding');
      res.setHeader('Content-Length', String(compressed.length));
      originalSend(compressed);
    });
    return res;
  }) as Response['send'];

  next();
});

// Lightweight root endpoint so platform root probes return 200 OK instead of 404
app.get('/', (_req: Request, res: Response) => {
  res.json({
    status: 'ok',
    service: 'gsl-enterprise-portfolio-api',
    health: '/api/health',
  });
});

// Mount domain API routers
app.use('/api/health', healthRouter);
app.use('/api/portfolio', portfolioRouter);
app.use('/api/admin', adminRouter);
app.use('/api/departments', departmentsRouter);
app.use('/api/budgets', budgetsRouter);
app.use('/api/executive', executiveRouter);

// Global error-handling middleware (hides internal stack traces in production)
app.use((err: Error, _req: Request, res: Response, _next: NextFunction) => {
  console.error('[server error]', err);
  res.status(500).json({
    error: process.env.NODE_ENV === 'production' ? 'Internal server error' : err.message,
  });
});

// Bind to 0.0.0.0 so Render's port detector sees the server immediately, then start scheduled jobs
app.listen(port, '0.0.0.0', () => {
  console.log(`GSL Enterprise Portfolio API listening on 0.0.0.0:${port}`);
  startOverdueActionsCron();
});
