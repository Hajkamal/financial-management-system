import { test } from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs/promises';

const auth = await fs.readFile('security/auth.ts', 'utf8');
const authScreen = await fs.readFile('src/components/AuthScreen.tsx', 'utf8');
const app = await fs.readFile('src/App.tsx', 'utf8');
const envExample = await fs.readFile('.env.example', 'utf8');
const vercelEntry = await fs.readFile('api/index.ts', 'utf8');

test('super_admin sessions must reach AAL2 once a TOTP factor is verified', () => {
  // Enforcement reads the factor list returned by the verified token, not client input.
  assert.match(auth, /\(verified!\.data\.user as any\)\?\.factors/);
  assert.match(auth, /hasVerifiedFactor&&claims\.aal!=='aal2'/);
  assert.match(auth, /actor\.role==='super_admin'/);
});

test('the AAL2 requirement cannot lock out an account that never enrolled', () => {
  // The factor check sits in the same condition: no verified factor => no rejection.
  const guard = auth.slice(auth.indexOf('hasVerifiedFactor&&claims.aal'));
  assert.ok(guard.length > 0, 'MFA guard is missing');
  assert.ok(
    /hasVerifiedFactor&&claims\.aal!=='aal2'/.test(guard.slice(0, 40)),
    'the factor check must gate the AAL2 rejection',
  );
  assert.match(auth, /REQUIRE_MFA_FOR_SUPER_ADMIN!=='false'/);
  assert.match(envExample, /REQUIRE_MFA_FOR_SUPER_ADMIN="true"/);
});

test('login asks for the TOTP code before handing control to the app', () => {
  assert.match(authScreen, /import \{ MfaChallengeScreen \} from '\.\/MfaChallengeScreen'/);
  const stepUp = authScreen.indexOf('stepUpRequired(assurance)');
  const handOff = authScreen.indexOf('onAuthSuccess?.();');
  assert.ok(stepUp > -1, 'login must check the assurance level');
  assert.ok(handOff > -1, 'login must call onAuthSuccess');
  assert.ok(stepUp < handOff, 'the assurance check must run before the app is opened');
  assert.match(authScreen, /setMfaFactorId\(factors\[0\]\.id\)/);
});

test('a restored password-only session is gated by the challenge screen', () => {
  assert.match(app, /import \{ MfaChallengeScreen \} from '\.\/components\/MfaChallengeScreen'/);
  assert.match(app, /stepUpRequired\(assurance\)/);
  assert.match(app, /mfaGateFactorId/);
});

test('the deployed Vercel entry is regenerated with the guard', () => {
  // api/index.ts is a generated bundle; a stale copy would deploy without the guard.
  assert.match(vercelEntry, /hasVerifiedFactor/);
});
