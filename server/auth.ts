import crypto from 'crypto';
import fs from 'fs';
import path from 'path';
import type { Request, Response, NextFunction } from 'express';

interface FirebaseConfigFile {
  projectId: string;
}

const configPath = path.resolve(process.cwd(), 'firebase-applet-config.json');
let firebaseProjectId = '';
try {
  const raw = fs.readFileSync(configPath, 'utf-8');
  const parsed = JSON.parse(raw) as FirebaseConfigFile;
  firebaseProjectId = parsed.projectId || '';
} catch {
  firebaseProjectId = process.env.FIREBASE_PROJECT_ID || '';
}

const GOOGLE_CERTS_URL =
  'https://www.googleapis.com/robot/v1/metadata/x509/securetoken@system.gserviceaccount.com';

let cachedCerts: Record<string, string> = {};
let certsExpiresAt = 0;

async function getGooglePublicCerts(): Promise<Record<string, string>> {
  const now = Date.now();
  if (now < certsExpiresAt && Object.keys(cachedCerts).length > 0) {
    return cachedCerts;
  }

  const res = await fetch(GOOGLE_CERTS_URL);
  if (!res.ok) {
    throw new Error(`Unable to fetch Google public certificates (${res.status})`);
  }
  const cacheControl = res.headers.get('cache-control') || '';
  const maxAgeMatch = cacheControl.match(/max-age=(\d+)/);
  const maxAgeSec = maxAgeMatch ? Number(maxAgeMatch[1]) : 3600;
  cachedCerts = (await res.json()) as Record<string, string>;
  certsExpiresAt = now + Math.max(60, maxAgeSec - 30) * 1000;
  return cachedCerts;
}

function base64UrlDecode(segment: string): Buffer {
  const normalized = segment.replace(/-/g, '+').replace(/_/g, '/');
  const padLen = (4 - (normalized.length % 4)) % 4;
  return Buffer.from(normalized + '='.repeat(padLen), 'base64');
}

export interface VerifiedUser {
  uid: string;
  email: string;
  emailVerified: boolean;
  authMethod: 'firebase_jwt' | 'api_key';
}

export interface AuthenticatedRequest extends Request {
  user?: VerifiedUser;
}

export async function verifyFirebaseIdToken(token: string): Promise<VerifiedUser> {
  const parts = token.split('.');
  if (parts.length !== 3) {
    throw new Error('Malformed JWT token');
  }

  const [headerB64, payloadB64, signatureB64] = parts;
  const header = JSON.parse(base64UrlDecode(headerB64).toString('utf-8')) as {
    alg?: string;
    kid?: string;
  };
  const payload = JSON.parse(base64UrlDecode(payloadB64).toString('utf-8')) as {
    aud?: string;
    iss?: string;
    sub?: string;
    exp?: number;
    iat?: number;
    email?: string;
    email_verified?: boolean;
  };

  if (header.alg !== 'RS256' || !header.kid) {
    throw new Error('Invalid token algorithm or missing key ID');
  }

  const certs = await getGooglePublicCerts();
  const cert = certs[header.kid];
  if (!cert) {
    throw new Error('Unknown signing certificate');
  }

  const verifier = crypto.createVerify('RSA-SHA256');
  verifier.update(`${headerB64}.${payloadB64}`);
  verifier.end();

  const signature = base64UrlDecode(signatureB64);
  if (!verifier.verify(cert, signature)) {
    throw new Error('Invalid JWT signature');
  }

  const nowSec = Math.floor(Date.now() / 1000);
  if (!payload.exp || payload.exp <= nowSec) {
    throw new Error('Token expired');
  }
  if (!payload.iat || payload.iat > nowSec + 300) {
    throw new Error('Token issued in the future');
  }
  if (!firebaseProjectId || payload.aud !== firebaseProjectId) {
    throw new Error('Invalid token audience');
  }
  if (payload.iss !== `https://securetoken.google.com/${firebaseProjectId}`) {
    throw new Error('Invalid token issuer');
  }
  if (!payload.sub || typeof payload.sub !== 'string' || payload.sub.length > 128) {
    throw new Error('Invalid token subject');
  }
  if (!payload.email || payload.email_verified !== true) {
    throw new Error('Verified email required');
  }

  return {
    uid: payload.sub,
    email: payload.email,
    emailVerified: true,
    authMethod: 'firebase_jwt',
  };
}

function safeCompareSecret(provided: string, expected: string): boolean {
  const a = Buffer.from(provided, 'utf-8');
  const b = Buffer.from(expected, 'utf-8');
  if (a.length !== b.length) return false;
  return crypto.timingSafeEqual(a, b);
}

export function verifyHmacSignatureIfConfigured(req: Request, rawBody: string): boolean {
  const secret = process.env.WEBHOOK_SIGNING_SECRET;
  if (!secret) return true;
  const sigHeader = req.header('x-signature-256');
  if (!sigHeader) return true; // Optional header when using bearer auth; enforced when header present
  const expected = 'sha256=' + crypto.createHmac('sha256', secret).update(rawBody).digest('hex');
  return safeCompareSecret(sigHeader, expected);
}

export function requireAuth(allowApiKey = false) {
  return async (req: AuthenticatedRequest, res: Response, next: NextFunction): Promise<void> => {
    try {
      const apiKey = req.header('x-api-key');
      const configuredApiKey = process.env.FRAUD_INGEST_API_KEY;
      if (allowApiKey && apiKey && configuredApiKey && configuredApiKey.length >= 16) {
        if (safeCompareSecret(apiKey, configuredApiKey)) {
          req.user = {
            uid: 'gateway_service_account',
            email: 'gateway@veridian-risk.internal',
            emailVerified: true,
            authMethod: 'api_key',
          };
          next();
          return;
        }
        res.status(401).json({ error: 'Invalid API key' });
        return;
      }

      const authHeader = req.header('authorization') || '';
      if (!authHeader.startsWith('Bearer ')) {
        res.status(401).json({ error: 'Authentication required' });
        return;
      }

      const token = authHeader.slice(7).trim();
      if (!token) {
        res.status(401).json({ error: 'Missing bearer token' });
        return;
      }

      const verified = await verifyFirebaseIdToken(token);
      req.user = verified;
      next();
    } catch (error) {
      const message = error instanceof Error ? error.message : 'Unauthorized';
      res.status(401).json({ error: message });
    }
  };
}

// In-memory sliding window rate limiter per client key
const rateBuckets = new Map<string, { count: number; resetAt: number }>();

export function rateLimit(maxPerMinute: number) {
  return (req: AuthenticatedRequest, res: Response, next: NextFunction): void => {
    const key = req.user?.uid || req.ip || 'anonymous';
    const now = Date.now();
    const bucket = rateBuckets.get(key);
    if (!bucket || now > bucket.resetAt) {
      rateBuckets.set(key, { count: 1, resetAt: now + 60_000 });
      next();
      return;
    }
    if (bucket.count >= maxPerMinute) {
      res.status(429).json({ error: 'Rate limit exceeded. Retry shortly.' });
      return;
    }
    bucket.count += 1;
    next();
  };
}
