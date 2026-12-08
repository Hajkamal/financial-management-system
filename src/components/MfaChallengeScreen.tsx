import React, { useState } from 'react';
import {
  ShieldCheck,
  KeyRound,
  AlertCircle,
  Loader2,
  LogOut,
  Smartphone,
} from 'lucide-react';
import { supabase } from '../lib/supabase';
import { confirmTotpCode, mfaPersianError, normalizeTotpCode } from '../lib/mfa';

interface MfaChallengeScreenProps {
  factorId: string;
  email?: string;
  onVerified: () => void;
  onCancel: () => void;
}

/**
 * Second factor of the login flow. The password step already produced an AAL1
 * session; this screen upgrades it to AAL2 and only then hands control back.
 */
export const MfaChallengeScreen: React.FC<MfaChallengeScreenProps> = ({
  factorId,
  email,
  onVerified,
  onCancel,
}) => {
  const [code, setCode] = useState('');
  const [error, setError] = useState<string | null>(null);
  const [isVerifying, setIsVerifying] = useState(false);

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    if (isVerifying) return;
    setError(null);
    setIsVerifying(true);
    try {
      await confirmTotpCode(factorId, code);
      setCode('');
      onVerified();
    } catch (err) {
      setError(mfaPersianError(err));
      setCode('');
    } finally {
      setIsVerifying(false);
    }
  };

  const handleCancel = async () => {
    setError(null);
    // Abandon the password-only session so the next attempt starts from scratch.
    try {
      await supabase?.auth.signOut({ scope: 'local' });
    } catch {
      /* local sign-out is best effort */
    }
    onCancel();
  };

  return (
    <div
      className="min-h-screen bg-slate-900 text-slate-100 flex flex-col justify-center items-center p-4 sm:p-6"
      dir="rtl"
      id="mfa-challenge-page"
    >
      <div className="w-full max-w-md">
        <div className="bg-slate-800/90 backdrop-blur-xl border border-slate-700/80 rounded-3xl p-6 sm:p-8 shadow-2xl">
          <div className="flex items-center gap-3 border-b border-slate-700/60 pb-4 mb-5">
            <div className="w-11 h-11 rounded-2xl bg-blue-500/15 border border-blue-400/30 text-blue-300 flex items-center justify-center shrink-0">
              <ShieldCheck className="w-5 h-5" />
            </div>
            <div>
              <h2 className="text-sm font-bold text-white">تأیید دو مرحله‌ای ورود</h2>
              <p className="text-[11px] text-slate-400 mt-0.5">
                {email ? `حساب ${email}` : 'رمز عبور تأیید شد؛ کد گوشی را وارد کنید.'}
              </p>
            </div>
          </div>

          <div className="mb-4 p-3 rounded-xl bg-blue-500/10 border border-blue-400/25 text-blue-100 text-[11px] leading-relaxed flex items-start gap-2">
            <Smartphone className="w-4 h-4 text-blue-300 shrink-0 mt-0.5" />
            <span>
              برنامه Authenticator روی گوشی خود را باز کنید و کد ۶ رقمی فعلی را وارد
              نمایید. هر کد ۳۰ ثانیه تغییر می‌کند.
            </span>
          </div>

          {error && (
            <div className="mb-4 p-3 rounded-xl bg-rose-500/10 border border-rose-500/30 text-rose-200 text-[11px] flex items-start gap-2">
              <AlertCircle className="w-4 h-4 text-rose-400 shrink-0 mt-0.5" />
              <span className="leading-relaxed">{error}</span>
            </div>
          )}

          <form onSubmit={handleSubmit} className="space-y-4">
            <div>
              <label className="block text-slate-300 font-semibold mb-1.5 text-xs" htmlFor="mfa-code">
                کد تأیید *
              </label>
              <div className="relative">
                <div className="absolute inset-y-0 right-0 pr-3 flex items-center pointer-events-none text-slate-400">
                  <KeyRound className="w-4 h-4" />
                </div>
                <input
                  id="mfa-code"
                  type="text"
                  inputMode="numeric"
                  autoComplete="one-time-code"
                  autoFocus
                  dir="ltr"
                  placeholder="000000"
                  value={code}
                  maxLength={6}
                  onChange={(e) => setCode(normalizeTotpCode(e.target.value))}
                  disabled={isVerifying}
                  className="w-full pr-10 pl-3 py-2.5 bg-slate-900/80 border border-slate-700 rounded-xl text-white text-center tracking-[0.5em] font-mono text-lg placeholder-slate-600 focus:outline-none focus:ring-2 focus:ring-blue-500"
                />
              </div>
            </div>

            <button
              type="submit"
              id="mfa-submit-btn"
              disabled={isVerifying || code.length !== 6}
              className="w-full py-3 px-4 bg-blue-600 hover:bg-blue-500 active:bg-blue-700 text-white rounded-xl font-bold text-xs flex items-center justify-center gap-2 shadow-lg shadow-blue-600/30 transition-all disabled:opacity-60 cursor-pointer"
            >
              {isVerifying ? (
                <>
                  <Loader2 className="w-4 h-4 animate-spin" />
                  <span>در حال بررسی کد...</span>
                </>
              ) : (
                <>
                  <ShieldCheck className="w-4 h-4" />
                  <span>تأیید و ورود به سامانه</span>
                </>
              )}
            </button>

            <button
              type="button"
              onClick={handleCancel}
              className="w-full py-2.5 px-4 bg-slate-800 hover:bg-slate-700 text-slate-300 rounded-xl font-semibold text-xs flex items-center justify-center gap-2 transition-colors cursor-pointer"
            >
              <LogOut className="w-4 h-4" />
              <span>بازگشت به صفحه ورود</span>
            </button>
          </form>

          <p className="mt-5 text-[10px] text-slate-500 leading-relaxed">
            اگر گوشی خود را در دسترس ندارید، بدون کد نمی‌توان وارد شد؛ برای
            بازنشانی با مدیر سامانه هماهنگ کنید.
          </p>
        </div>
      </div>
    </div>
  );
};
