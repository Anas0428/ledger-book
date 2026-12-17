import path from 'node:path';
import fs from 'node:fs';
import express from 'express';
import cookieParser from 'cookie-parser';
import { WEB_DIST, IS_TEST } from './config.js';
import { ensureSchema } from './db/database.js';
import { loadUser, requireAuth, csrfGuard } from './middleware/auth.js';
import { errorHandler, notFoundHandler } from './middleware/error.js';

import authRouter from './routes/auth.js';
import healthRouter from './routes/health.js';
import metaRouter from './routes/meta.js';
import dashboardRouter from './routes/dashboard.js';
import resourcesRouter from './routes/resources.js';
import usersRouter from './routes/users.js';
import settingsRouter from './routes/settings.js';
import companyRouter from './routes/company.js';
import auditRouter from './routes/audit.js';
import backupRouter from './routes/backup.js';
import stockAuditsRouter from './routes/stockAudits.js';
import uploadsRouter from './routes/uploads.js';
import salesRouter from './routes/sales.js';
import purchasesRouter from './routes/purchases.js';
import ledgerRouter from './routes/ledger.js';
import vouchersRouter from './routes/vouchers.js';
import expenseMappingsRouter from './routes/expenseMappings.js';

export function createApp() {
  const app = express();
  app.disable('x-powered-by');
  app.use(express.json({ limit: '2mb' }));
  app.use(cookieParser());

  app.use((req, res, next) => {
    res.setHeader('X-Content-Type-Options', 'nosniff');
    res.setHeader('X-Frame-Options', 'DENY');
    res.setHeader('Referrer-Policy', 'same-origin');
    res.setHeader('Permissions-Policy', 'geolocation=(), camera=(), microphone=()');
    if (!IS_TEST) {
      res.setHeader(
        'Content-Security-Policy',
        "default-src 'self'; img-src 'self' data: blob:; style-src 'self' 'unsafe-inline'; script-src 'self'; connect-src 'self'; font-src 'self'; object-src 'none'; frame-ancestors 'none'",
      );
    }
    next();
  });

  // Keep the schema up to date on serverless cold starts and local restarts.
  app.use('/api', async (req, res, next) => {
    try {
      await ensureSchema();
      next();
    } catch (error) {
      next(error);
    }
  });

  // Public endpoints.
  app.use('/api', csrfGuard);
  app.use('/api/health', healthRouter);
  app.use('/api/auth', loadUser, authRouter);

  // Everything below requires an authenticated session.
  app.use('/api', loadUser, requireAuth);
  app.use('/api', metaRouter);
  app.use('/api/dashboard', dashboardRouter);
  app.use('/api/users', usersRouter);
  app.use('/api/settings', settingsRouter);
  app.use('/api/company', companyRouter);
  app.use('/api/audit', auditRouter);
  app.use('/api/backup', backupRouter);
  app.use('/api/stock-audits', stockAuditsRouter);
  app.use('/api/sales', salesRouter);
  app.use('/api/purchases', purchasesRouter);
  app.use('/api/ledger', ledgerRouter);
  app.use('/api/vouchers', vouchersRouter);
  app.use('/api/expense-mappings', expenseMappingsRouter);
  app.use('/api', uploadsRouter);
  app.use('/api', resourcesRouter);

  app.use('/api', notFoundHandler);

  if (fs.existsSync(WEB_DIST)) {
    app.use(express.static(WEB_DIST, { index: false, maxAge: '1h' }));
    app.use((req, res, next) => {
      if (req.method !== 'GET' || req.path.startsWith('/api')) return next();
      res.sendFile(path.join(WEB_DIST, 'index.html'));
    });
  } else {
    app.get('/', (req, res) => {
      res.json({
        application: 'Ledger Book API',
        note: 'The web interface is not built. Run npm run dev for development or npm run build for production.',
      });
    });
  }

  app.use(errorHandler);
  return app;
}
