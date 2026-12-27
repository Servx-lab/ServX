import path from 'path';
import fs from 'fs';
import express, { type Express, type Request, type Response, type NextFunction } from 'express';
import cors from 'cors';

import { isAppError } from '@servx/errors';
import errorHandler from './core/middleware/errorHandler';
import requireAuth from './core/middleware/requireAuth';

import { PUBLIC_SITE } from '@servx/config';
import authRouter from './domains/auth/router';
import githubRouter from './domains/github/router';
import databasesRouter from './domains/databases/router';
import connectionsRouter from './domains/connections/router';
import hostingRouter from './domains/hosting/router';
import gmailRouter from './domains/gmail/router';
import operationsRouter from './domains/operations/router';
import adminRouter from './domains/admin/router';
import usersRouter from './domains/users/router';
import profileRouter from './domains/profile/router';
import securityRouter from './domains/security/router';
import webhooksRouter from './domains/webhooks/router';
import feedRouter from './domains/feed/router';
import repositoriesRouter from './domains/repositories/router';
import verifyRouter from './domains/verify/router';
import devicesRouter from './domains/devices/router';
import exposureRouter from './domains/exposure/router';
import automedicRouter from './domains/automedic/router';
import alertsRouter from './domains/alerts/router';
import backupsRouter from './domains/backups/router';
import packagesRouter from './domains/packages/router';
import uptimeRouter from './domains/uptime/router';
import { defconMiddleware } from './domains/operations/defconMiddleware';
import attackPathsRouter from './domains/attack-paths/router';
import attackPathsInternalRouter from './domains/attack-paths/internal/router';
import internalRouter from './domains/internal/router';

export function createApp(): Express {
  const app = express();

  // Customer sites poll this from their own domains, so it must accept any origin.
  const publicCors = cors({ origin: '*' });
  const consoleCors = cors({
    origin(origin, callback) {
      // Parse FRONTEND_URL as a comma-separated list
      const envOrigins = process.env.FRONTEND_URL 
        ? process.env.FRONTEND_URL.split(',').map(o => o.trim()) 
        : [];

      const allowedOrigins = [
        ...envOrigins,
        PUBLIC_SITE,
        'http://localhost:8080',
        'http://localhost:8083',
        'http://localhost:5173',
      ].filter(Boolean);

      if (!origin) {
        callback(null, true);
        return;
      }

      // Check if origin is explicitly allowed or matches a Vercel preview domain
      const isAllowed = allowedOrigins.includes(origin) || 
                       (origin.endsWith('.vercel.app') && process.env.NODE_ENV !== 'production');

      if (!isAllowed && process.env.NODE_ENV === 'production') {
        console.warn(`[CORS] Blocked request from unauthorized origin: ${origin}`);
        callback(Object.assign(new Error('This site may not use the ServX API.'), { status: 403, expose: true }));
        return;
      }

      callback(null, true);
    },
    credentials: true,
  });

  app.use((req, res, next) =>
    (req.path.startsWith('/api/repositories/sdk/') ? publicCors : consoleCors)(req, res, next)
  );

  app.use(express.json({
    limit: '1mb',
    verify: (req, _res, buffer) => {
      (req as Request & { rawBody?: string }).rawBody = buffer.toString('utf8');
    },
  }));

  app.use((req, _res, next) => {
    // req.path, not req.url: event streams carry the session token in the query.
    // Not what the apps of the users ask every few seconds: it would bury everything else.
    if (!req.path.startsWith('/api/repositories/sdk/')) console.log(`[${new Date().toISOString()}] ${req.method} ${req.path}`);
    next();
  });

  // The website calls this as soon as it opens, so a sleeping server is awake by the time someone signs in
  app.get('/api/health', (_req, res) => {
    res.json({ ok: true });
  });

  registerApiRoutes(app);

  const isProduction = process.env.NODE_ENV?.toLowerCase().trim() === 'production';
  const serveFrontend = isProduction || process.env.SERVE_FRONTEND === 'true';

  if (serveFrontend) {
    const distPath = path.resolve(__dirname, '../../web/dist');
    
    console.log(`[Frontend] Initializing static file server...`);
    console.log(`[Frontend] Target directory: ${distPath}`);

    if (fs.existsSync(distPath)) {
      console.log(`[Frontend] Found 'web/dist' directory. Serving static files.`);
      app.use(express.static(distPath));
      
      // Catch-all route for SPA (React Router)
      // We use a regex that matches anything NOT starting with /api
      app.get(/^(?!\/api).*/, (_req, res) => {
        res.sendFile(path.join(distPath, 'index.html'));
      });
    } else {
      console.warn(`[Frontend] WARNING: 'web/dist' directory NOT FOUND at ${distPath}`);
      console.warn(`[Frontend] Fallback: Root route will return API status.`);
      app.get('/', (_req, res) => {
        res.send('API is running (Frontend build missing)...');
      });
    }
  } else {
    // Development mode fallback
    app.get('/', (_req, res) => {
      res.send('API is running (Development Mode)...');
    });
  }

  registerErrorHandler(app);

  return app;
}

export function registerApiRoutes(app: Express): void {
  app.use('/api', defconMiddleware);
  app.use('/api/auth', authRouter);
  app.use('/api/github', githubRouter);
  app.use('/api/db', databasesRouter);
  app.use('/api/connections', connectionsRouter);
  app.use('/api/hosting', hostingRouter);
  app.use('/api', gmailRouter);
  app.use('/api/admin', adminRouter);
  app.use('/api/users', usersRouter);
  app.use('/api/operations', operationsRouter);
  app.use('/api/tasks', operationsRouter);
  app.use('/api/profile', profileRouter);
  app.use('/api/security', securityRouter);
  app.use('/api/webhooks', webhooksRouter);
  app.use('/api/feed', feedRouter);
  app.use('/api/repositories', repositoriesRouter);
  app.use('/api/verify', verifyRouter);
  app.use('/api/devices', devicesRouter);
  app.use('/api/exposure', exposureRouter);
  app.use('/api/automedic', automedicRouter);
  app.use('/api/alerts', alertsRouter);
  app.use('/api/uptime', uptimeRouter);
  app.use('/api/packages', packagesRouter);
  app.use('/api/backups', backupsRouter);
  app.use('/api/attack-paths', attackPathsRouter);
  app.use('/api/internal/attack-paths', attackPathsInternalRouter);
  app.use('/api/internal', internalRouter);
}


export function registerErrorHandler(app: Express): void {
  app.use(errorHandler);
}
