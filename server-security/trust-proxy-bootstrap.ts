import dotenv from 'dotenv';
import type { Express } from 'express';

dotenv.config();

export function parseTrustProxyValue(
  raw: string | undefined,
): boolean | number | string | undefined {
  if (raw == null) return undefined;
  const trimmed = raw.trim();
  if (!trimmed) return undefined;
  const lower = trimmed.toLowerCase();
  if (lower === 'true') return true;
  if (lower === 'false') return false;
  if (/^\d+$/.test(trimmed)) return Number(trimmed);
  return trimmed;
}

const hadTrustProxyEnv = Object.prototype.hasOwnProperty.call(process.env, 'TRUST_PROXY');
const originalTrustProxyEnv = process.env.TRUST_PROXY;
const parsedTrustProxy = parseTrustProxyValue(originalTrustProxyEnv);

// Express's app.set("trust proxy", ...) treats strings like "true", "false", or "1"
// as IP/CIDR literals via proxy-addr, throwing TypeError("invalid IP address: true").
// Clearing TRUST_PROXY to an empty string before serverApp.ts loads prevents both
// serverApp.ts's string pass-through and dotenv re-injection from .env, allowing us
// to apply the properly typed value immediately after serverApp initializes.
if (originalTrustProxyEnv !== undefined && originalTrustProxyEnv !== '') {
  process.env.TRUST_PROXY = '';
}

export function applyNormalizedTrustProxy(app: Express): void {
  if (hadTrustProxyEnv) {
    process.env.TRUST_PROXY = originalTrustProxyEnv;
  } else {
    delete process.env.TRUST_PROXY;
  }

  if (parsedTrustProxy !== undefined) {
    try {
      app.set('trust proxy', parsedTrustProxy);
    } catch {
      app.set('trust proxy', false);
      console.warn('Invalid TRUST_PROXY setting ignored; using default trust proxy configuration.');
    }
  }
}
