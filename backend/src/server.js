/**
 * VYORA Stage 10 — Application Bootstrap
 * Includes strict CSP, CORS, rate-limiting, `X-Request-Id` context middleware,
 * modular domain routes, static frontend serving, and safe error handling.
 */
import './loadEnv.js'; // must run before any process.env reads
import express from 'express';
import cors from 'cors';
import helmet from 'helmet';
import rateLimit from 'express-rate-limit';
import path from 'node:path';
import fs from 'node:fs';
import { fileURLToPath } from 'node:url';
import { requestContext, errorHandler } from './middleware/requestContext.js';
import { registerApiRoutes } from './routes/api.js';
import { registerHealthRoutes } from './routes/health.js';

const __dirname = path.dirname(fileURLToPath(import.meta.url));
const root = path.resolve(__dirname, '../../');
export const app = express();
const PORT = Number(process.env.PORT || 3000);

if (process.env.NODE_ENV === 'production') {
  app.set('trust proxy', 1);
}

app.disable('x-powered-by');
app.use(requestContext);
app.use(helmet({
  contentSecurityPolicy: {
    useDefaults: true,
    directives: {
      'default-src': ["'self'"],
      'script-src': ["'self'", 'https://accounts.google.com'],
      'frame-src': ["'self'", 'https://accounts.google.com'],
      'style-src': ["'self'", "'unsafe-inline'"],
      'img-src': ["'self'", 'data:', 'https:'],
      'media-src': ["'self'"],
      'connect-src': ["'self'", 'https://accounts.google.com', 'https://oauth2.googleapis.com'],
      'font-src': ["'self'"],
      'object-src': ["'none'"],
      'base-uri': ["'self'"],
      'form-action': ["'self'"],
      'frame-ancestors': ["'none'"]
    }
  },
  crossOriginEmbedderPolicy: false
}));

// Dev defaults include Vite (:5173) and Express (:3000)
const origins = (process.env.CORS_ORIGIN || 'http://localhost:5173,http://localhost:3000')
  .split(',')
  .map((x) => x.trim())
  .filter(Boolean);
app.use(cors({
  origin: (origin, cb) => {
    // Allow same-origin / non-browser / listed origins — never throw (throws became opaque 500s)
    if (!origin || origins.includes('*') || origins.includes(origin)) return cb(null, true);
    return cb(null, false);
  },
  credentials: true
}));
app.use(express.json({ limit: '1mb' }));
app.use('/api/', rateLimit({ windowMs: 60_000, limit: 120, standardHeaders: true, legacyHeaders: false }));

// Domain routes
registerHealthRoutes(app);
registerApiRoutes(app);

// Static frontend: prefer Vite production build only when it includes assets (icons/orb/loader).
// Incomplete dist (CSS-only) falls back to frontend/public so avatars, loader SVG, and orb work.
const distDir = path.join(root, 'dist');
const publicDir = path.join(root, 'frontend/public');
const distReady = fs.existsSync(path.join(distDir, 'index.html'))
  && fs.existsSync(path.join(distDir, 'assets', 'vyora-icon.png'));
const staticDir = distReady ? distDir : publicDir;
app.use(express.static(staticDir));
// Always expose source assets as fallback (covers partial builds / missing media)
if (staticDir !== publicDir) {
  app.use(express.static(publicDir));
}
app.get('*', (req, res, next) => {
  if (req.path.startsWith('/api')) return next();
  res.sendFile(path.join(staticDir, 'index.html'));
});

// Safe error handler (never leaks stack traces)
app.use(errorHandler);

if (process.env.VYORA_NO_LISTEN !== '1') {
  app.listen(PORT, () => {
    const geminiReady = Boolean((process.env.GEMINI_API_KEY || '').trim());
    console.log(`VYORA listening on http://localhost:${PORT}`);
    console.log(`Gemini: ${geminiReady ? 'configured' : 'NOT configured (set GEMINI_API_KEY in project root .env)'}`);
  });
}
