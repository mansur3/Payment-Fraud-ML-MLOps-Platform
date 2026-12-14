import express from 'express';
import path from 'path';
import { fileURLToPath } from 'url';
import dotenv from 'dotenv';
import { z } from 'zod';
import { createServer as createViteServer } from 'vite';
import {
  requireAuth,
  rateLimit,
  verifyHmacSignatureIfConfigured,
  type AuthenticatedRequest,
} from './server/auth';
import { fraudEngine } from './server/mlEngine';

dotenv.config();

const __filename = fileURLToPath(import.meta.url);
const __dirname = path.dirname(__filename);

const transactionInputSchema = z.object({
  transactionId: z
    .string()
    .min(1)
    .max(128)
    .regex(/^[a-zA-Z0-9_-]+$/)
    .optional(),
  amount: z.number().min(0.01).max(10_000_000),
  currency: z
    .string()
    .length(3)
    .regex(/^[A-Z]{3}$/),
  merchantName: z.string().min(1).max(120),
  merchantCategory: z.string().min(1).max(64),
  cardToken: z
    .string()
    .min(4)
    .max(64)
    .regex(/^[a-zA-Z0-9_-]+$/, 'Raw PANs are forbidden; pass tokenized cardToken only'),
  cardBin: z.string().regex(/^\d{6}$/, 'cardBin must be 6 digits'),
  country: z.string().min(2).max(3),
  billingCountry: z.string().min(2).max(3),
  geoDistanceKm: z.number().min(0).max(25_000),
  txCount1h: z.number().int().min(0).max(500),
  spend24hRatio: z.number().min(0).max(100),
  deviceTrustScore: z.number().min(0).max(1),
  ipRiskScore: z.number().min(0).max(1),
  cardPresent: z.boolean(),
  avsCvvMatch: z.boolean(),
  localHour: z.number().int().min(0).max(23),
  accountAgeDays: z.number().int().min(0).max(36_500),
});

const policyUpdateSchema = z.object({
  reviewThreshold: z.number().min(0.05).max(0.95).optional(),
  blockThreshold: z.number().min(0.1).max(0.99).optional(),
  psiRetrainThreshold: z.number().min(0.05).max(1.0).optional(),
  canaryTrafficPercent: z.number().int().min(0).max(50).optional(),
  minPrAucGate: z.number().min(0.5).max(0.99).optional(),
  maxFprGate: z.number().min(0.001).max(0.25).optional(),
  autoRetrainEnabled: z.boolean().optional(),
  autoPromoteEnabled: z.boolean().optional(),
});

const streamConfigSchema = z.object({
  running: z.boolean().optional(),
  ratePerSecond: z.number().min(1).max(6).optional(),
  scenario: z
    .enum([
      'normal_production',
      'card_testing_wave',
      'account_takeover_ring',
      'concept_drift_shift',
    ])
    .optional(),
});

const retrainSchema = z.object({
  triggerType: z.enum(['DRIFT_THRESHOLD', 'SCHEDULED', 'MANUAL', 'FEEDBACK_VOLUME']).default('MANUAL'),
  triggerReason: z.string().min(3).max(200).default('Manual retraining initiated from MLOps console'),
});

const triageSchema = z.object({
  transactionId: z
    .string()
    .min(1)
    .max(128)
    .regex(/^[a-zA-Z0-9_-]+$/),
  triageStatus: z.enum(['OPEN', 'ESCALATED', 'CONFIRMED_FRAUD', 'FALSE_POSITIVE']),
  analystNotes: z.string().max(500).default(''),
});

async function startServer() {
  const app = express();
  app.set('trust proxy', 1);

  // Capture raw body for optional HMAC signature verification on payment gateway webhooks
  app.use(
    express.json({
      limit: '64kb',
      verify: (req, _res, buf) => {
        (req as express.Request & { rawBody?: string }).rawBody = buf.toString('utf-8');
      },
    })
  );

  // Baseline security headers (preserve iframe embedding in preview)
  app.use((_req, res, next) => {
    res.setHeader('X-Content-Type-Options', 'nosniff');
    res.setHeader('Referrer-Policy', 'strict-origin-when-cross-origin');
    res.setHeader('Permissions-Policy', 'camera=(), microphone=(), geolocation=()');
    next();
  });

  // Public health probe (no sensitive internals)
  app.get('/api/health', (_req, res) => {
    res.json({ status: 'ok', service: 'veridian-risk-engine' });
  });

  // Authenticated MLOps Engine Snapshot
  app.get('/api/v1/state', requireAuth(false), rateLimit(240), (_req, res) => {
    res.json(fraudEngine.getSnapshot());
  });

  // Real-Time Payment Scoring Endpoint (supports verified Firebase JWT or server-side X-API-Key)
  app.post(
    '/api/v1/score',
    requireAuth(true),
    rateLimit(240),
    (req: AuthenticatedRequest, res) => {
      const rawBody = (req as express.Request & { rawBody?: string }).rawBody || '';
      if (!verifyHmacSignatureIfConfigured(req, rawBody)) {
        res.status(401).json({ error: 'Invalid HMAC webhook signature' });
        return;
      }

      const parsed = transactionInputSchema.safeParse(req.body);
      if (!parsed.success) {
        res.status(400).json({
          error: 'Invalid payment payload',
          details: parsed.error.issues.map((i) => `${i.path.join('.')}: ${i.message}`),
        });
        return;
      }

      const scored = fraudEngine.scoreTransaction(parsed.data);
      res.status(200).json(scored);
    }
  );

  // Analyst Triage Feedback -> feeds labeled ground truth directly into retraining corpus
  app.post(
    '/api/v1/triage',
    requireAuth(false),
    rateLimit(120),
    (req: AuthenticatedRequest, res) => {
      const parsed = triageSchema.safeParse(req.body);
      if (!parsed.success) {
        res.status(400).json({ error: 'Invalid triage payload' });
        return;
      }
      const updated = fraudEngine.recordTriageFeedback(
        parsed.data.transactionId,
        parsed.data.triageStatus,
        parsed.data.analystNotes,
        req.user?.email || 'analyst'
      );
      if (!updated) {
        res.status(404).json({ error: 'Transaction not found in active engine window' });
        return;
      }
      res.json(updated);
    }
  );

  // Trigger Automated/Manual Retraining Pipeline
  app.post(
    '/api/v1/retrain',
    requireAuth(false),
    rateLimit(30),
    (req: AuthenticatedRequest, res) => {
      const parsed = retrainSchema.safeParse(req.body || {});
      if (!parsed.success) {
        res.status(400).json({ error: 'Invalid retraining request' });
        return;
      }
      const result = fraudEngine.triggerRetraining(
        parsed.data.triggerType,
        parsed.data.triggerReason
      );
      res.json(result);
    }
  );

  // Promote Model to Champion
  app.post(
    '/api/v1/models/:versionId/promote',
    requireAuth(false),
    rateLimit(30),
    (req: AuthenticatedRequest, res) => {
      const versionId = req.params.versionId;
      if (!/^[a-zA-Z0-9_-]{1,64}$/.test(versionId)) {
        res.status(400).json({ error: 'Invalid model version ID' });
        return;
      }
      const promoted = fraudEngine.promoteModel(versionId);
      if (!promoted) {
        res.status(404).json({ error: 'Model version not found' });
        return;
      }
      res.json(promoted);
    }
  );

  // Assign Challenger Canary Model
  app.post(
    '/api/v1/models/:versionId/challenger',
    requireAuth(false),
    rateLimit(30),
    (req: AuthenticatedRequest, res) => {
      const versionId = req.params.versionId;
      if (!/^[a-zA-Z0-9_-]{1,64}$/.test(versionId)) {
        res.status(400).json({ error: 'Invalid model version ID' });
        return;
      }
      const updated = fraudEngine.setChallenger(versionId);
      if (!updated) {
        res.status(400).json({ error: 'Model not found or already active Champion' });
        return;
      }
      res.json(updated);
    }
  );

  // Update MLOps Policy & Decision Thresholds
  app.patch(
    '/api/v1/policy',
    requireAuth(false),
    rateLimit(60),
    (req: AuthenticatedRequest, res) => {
      const parsed = policyUpdateSchema.safeParse(req.body);
      if (!parsed.success) {
        res.status(400).json({ error: 'Invalid policy parameters' });
        return;
      }
      const updated = fraudEngine.updatePolicy(parsed.data);
      res.json(updated);
    }
  );

  // Update Live Transaction Stream & Drift Simulation Scenario
  app.patch(
    '/api/v1/stream/config',
    requireAuth(false),
    rateLimit(60),
    (req: AuthenticatedRequest, res) => {
      const parsed = streamConfigSchema.safeParse(req.body);
      if (!parsed.success) {
        res.status(400).json({ error: 'Invalid stream configuration' });
        return;
      }
      const updated = fraudEngine.updateStreamConfig(parsed.data);
      res.json(updated);
    }
  );

  // Mount Vite middleware in dev or serve dist in production
  if (process.env.NODE_ENV !== 'production') {
    const vite = await createViteServer({
      server: { middlewareMode: true },
      appType: 'spa',
    });
    app.use(vite.middlewares);
  } else {
    const distPath = path.resolve(__dirname, 'dist');
    app.use(express.static(distPath));
    app.get('*', (_req, res) => {
      res.sendFile(path.join(distPath, 'index.html'));
    });
  }

  const PORT = 3000;
  app.listen(PORT, '0.0.0.0', () => {
    console.log(`Veridian Risk Engine listening on http://0.0.0.0:${PORT}`);
  });
}

startServer().catch((err) => {
  console.error('Failed to start server:', err);
  process.exit(1);
});
