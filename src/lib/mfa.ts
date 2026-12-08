import { supabase } from './supabase';
import { toEnglishDigits } from '../utils/formatters';

export type AssuranceLevel = 'aal1' | 'aal2' | null;

export interface AssuranceState {
  currentLevel: AssuranceLevel;
  nextLevel: AssuranceLevel;
  methods: string[];
}

export interface TotpFactor {
  id: string;
  friendlyName: string;
  createdAt: string;
}

export interface TotpEnrollment {
  factorId: string;
  qrCode: string;
  secret: string;
}

function client() {
  if (!supabase) throw new Error('اتصال امن Supabase تنظیم نشده است.');
  return supabase;
}

/** Keep only ASCII digits (Persian/Arabic digits are converted by the shared formatter). */
export function normalizeTotpCode(value: string): string {
  return toEnglishDigits(value || '').replace(/[^0-9]/g, '').slice(0, 6);
}

export const isTotpCodeComplete = (code: string) => normalizeTotpCode(code).length === 6;

export function mfaPersianError(error: unknown): string {
  const raw = typeof error === 'string' ? error : ((error as any)?.message ?? '');
  const lower = raw.toLowerCase();
  if (lower.includes('invalid') || lower.includes('code')) {
    return 'کد تأیید نادرست یا منقضی شده است؛ کد جدید برنامه Authenticator را وارد کنید.';
  }
  if (lower.includes('rate') || lower.includes('too many')) {
    return 'تعداد تلاش‌ها بیش از حد مجاز است؛ چند دقیقه بعد دوباره تلاش کنید.';
  }
  if (lower.includes('factor') || lower.includes('not found')) {
    return 'عامل احراز دو مرحله‌ای یافت نشد؛ ثبت گوشی را دوباره انجام دهید.';
  }
  if (lower.includes('already')) {
    return 'این حساب قبلاً احراز دو مرحله‌ای را فعال کرده است.';
  }
  return raw || 'خطا در عملیات احراز دو مرحله‌ای.';
}

export async function getAssuranceState(): Promise<AssuranceState> {
  if (!supabase) return { currentLevel: null, nextLevel: null, methods: [] };
  const { data, error } = await supabase.auth.mfa.getAuthenticatorAssuranceLevel();
  if (error) throw new Error(mfaPersianError(error));
  const methods = ((data?.currentAuthenticationMethods as any[]) || [])
    .map((entry) => String(entry?.method || ''))
    .filter(Boolean);
  return {
    currentLevel: (data?.currentLevel ?? null) as AssuranceLevel,
    nextLevel: (data?.nextLevel ?? null) as AssuranceLevel,
    methods,
  };
}

/**
 * A step-up is needed when the account has a verified factor but the session is
 * still password-only. Users without any factor get nextLevel "aal1" and never see
 * the challenge, so enrolment can be rolled out one account at a time.
 */
export function stepUpRequired(state: AssuranceState): boolean {
  return state.nextLevel === 'aal2' && state.currentLevel !== 'aal2';
}

export async function listTotpFactors(): Promise<TotpFactor[]> {
  const { data, error } = await client().auth.mfa.listFactors();
  if (error) throw new Error(mfaPersianError(error));
  return (data?.totp || [])
    .filter((factor) => factor.status === 'verified')
    .map((factor) => ({
      id: factor.id,
      friendlyName: factor.friendly_name || 'Authenticator',
      createdAt: factor.created_at,
    }));
}

export async function startTotpEnrollment(friendlyName = 'سامانه مالی'): Promise<TotpEnrollment> {
  const sdk = client();
  const { data: existing, error: listError } = await sdk.auth.mfa.listFactors();
  if (listError) throw new Error(mfaPersianError(listError));
  // Drop half-finished attempts so repeated clicks never hit the factor limit.
  for (const factor of existing?.all || []) {
    if (factor.status === 'unverified') {
      try {
        await sdk.auth.mfa.unenroll({ factorId: factor.id });
      } catch {
        /* a stale unverified factor is harmless; keep going */
      }
    }
  }
  const { data, error } = await sdk.auth.mfa.enroll({ factorType: 'totp', friendlyName });
  if (error) throw new Error(mfaPersianError(error));
  if (!data?.totp) throw new Error('اطلاعات ثبت احراز دو مرحله‌ای دریافت نشد؛ دوباره تلاش کنید.');
  return { factorId: data.id, qrCode: data.totp.qr_code, secret: data.totp.secret };
}

/** Verifies a 6-digit code against a factor; on success the session is upgraded to AAL2. */
export async function confirmTotpCode(factorId: string, code: string): Promise<void> {
  const clean = normalizeTotpCode(code);
  if (clean.length !== 6) throw new Error('کد تأیید باید ۶ رقم باشد.');
  const sdk = client();
  const challenge = await sdk.auth.mfa.challenge({ factorId });
  if (challenge.error) throw new Error(mfaPersianError(challenge.error));
  const verified = await sdk.auth.mfa.verify({
    factorId,
    challengeId: challenge.data.id,
    code: clean,
  });
  if (verified.error) throw new Error(mfaPersianError(verified.error));
}

export async function removeTotpFactor(factorId: string): Promise<void> {
  const { error } = await client().auth.mfa.unenroll({ factorId });
  if (error) throw new Error(mfaPersianError(error));
}
