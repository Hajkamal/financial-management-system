import React, { useEffect, useState } from 'react';
import {
  ShieldCheck,
  QrCode,
  CheckCircle2,
  AlertCircle,
  Loader2,
  Smartphone,
  Trash2,
  RefreshCw,
} from 'lucide-react';
import {
  confirmTotpCode,
  getAssuranceState,
  listTotpFactors,
  mfaPersianError,
  normalizeTotpCode,
  removeTotpFactor,
  startTotpEnrollment,
  type AssuranceState,
  type TotpEnrollment,
  type TotpFactor,
} from '../lib/mfa';

interface MfaSettingsModalProps {
  isOpen: boolean;
  onClose: () => void;
  onShowToast?: (message: string) => void;
}

export const MfaSettingsModal: React.FC<MfaSettingsModalProps> = ({
  isOpen,
  onClose,
  onShowToast,
}) => {
  const [factors, setFactors] = useState<TotpFactor[]>([]);
  const [assurance, setAssurance] = useState<AssuranceState | null>(null);
  const [enrollment, setEnrollment] = useState<TotpEnrollment | null>(null);
  const [code, setCode] = useState('');
  const [error, setError] = useState<string | null>(null);
  const [isBusy, setIsBusy] = useState(false);
  const [isConfirmingDisable, setIsConfirmingDisable] = useState(false);

  const refresh = async () => {
    setIsBusy(true);
    setError(null);
    try {
      const [list, level] = await Promise.all([listTotpFactors(), getAssuranceState()]);
      setFactors(list);
      setAssurance(level);
    } catch (err) {
      setError(mfaPersianError(err));
    } finally {
      setIsBusy(false);
    }
  };

  useEffect(() => {
    if (!isOpen) return;
    setEnrollment(null);
    setCode('');
    setIsConfirmingDisable(false);
    void refresh();
  }, [isOpen]);

  const handleStart = async () => {
    setIsBusy(true);
    setError(null);
    try {
      setEnrollment(await startTotpEnrollment('سامانه مالی آینده نگاران'));
    } catch (err) {
      setError(mfaPersianError(err));
    } finally {
      setIsBusy(false);
    }
  };

  const handleConfirm = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!enrollment) return;
    setIsBusy(true);
    setError(null);
    try {
      await confirmTotpCode(enrollment.factorId, code);
      setEnrollment(null);
      setCode('');
      await refresh();
      onShowToast?.('ورود دو مرحله‌ای فعال شد؛ از این پس هنگام ورود کد گوشی لازم است.');
    } catch (err) {
      setError(mfaPersianError(err));
      setCode('');
    } finally {
      setIsBusy(false);
    }
  };

  const handleDisable = async (factorId: string) => {
    setIsBusy(true);
    setError(null);
    try {
      await removeTotpFactor(factorId);
      setIsConfirmingDisable(false);
      await refresh();
      onShowToast?.('ورود دو مرحله‌ای غیرفعال شد.');
    } catch (err) {
      setError(mfaPersianError(err));
    } finally {
      setIsBusy(false);
    }
  };

  if (!isOpen) return null;

  const activeFactor = factors[0] || null;
  const isAal2 = assurance?.currentLevel === 'aal2';

  return (
    <div className="fixed inset-0 z-50 flex items-center justify-center p-4 bg-black/60 backdrop-blur-xs">
      <div
        className="bg-white rounded-3xl max-w-lg w-full shadow-2xl border border-slate-200 overflow-hidden max-h-[92vh] overflow-y-auto"
        dir="rtl"
        id="mfa-settings-modal"
      >
        <div className="p-5 border-b border-slate-100 flex items-center justify-between bg-slate-50/80">
          <div className="flex items-center gap-2.5">
            <div className="w-10 h-10 rounded-xl bg-blue-500/15 text-blue-700 flex items-center justify-center border border-blue-200">
              <ShieldCheck className="w-5 h-5" />
            </div>
            <div>
              <h3 className="text-sm font-bold text-slate-800">ورود دو مرحله‌ای (MFA)</h3>
              <p className="text-[11px] text-slate-500 mt-0.5">
                قفل دوم ورود با کد ۶ رقمی گوشی
              </p>
            </div>
          </div>
          <button
            type="button"
            onClick={onClose}
            className="w-8 h-8 rounded-full bg-slate-200/60 hover:bg-slate-200 text-slate-600 flex items-center justify-center transition-colors cursor-pointer text-xs"
          >
            ✕
          </button>
        </div>

        <div className="p-5 space-y-4 text-xs">
          {error && (
            <div className="p-3 rounded-xl bg-rose-50 border border-rose-200 text-rose-700 flex items-start gap-2 text-[11px]">
              <AlertCircle className="w-4 h-4 shrink-0 mt-0.5" />
              <span>{error}</span>
            </div>
          )}

          {activeFactor ? (
            <div className="space-y-3">
              <div className="p-3 rounded-xl bg-emerald-50 border border-emerald-200 text-emerald-900 flex items-start gap-2 text-[11px]">
                <CheckCircle2 className="w-4 h-4 text-emerald-600 shrink-0 mt-0.5" />
                <div className="space-y-0.5">
                  <span className="font-bold block">ورود دو مرحله‌ای فعال است</span>
                  <span className="text-emerald-700 block">
                    دستگاه ثبت‌شده: {activeFactor.friendlyName}
                    {isAal2 ? ' • نشست فعلی تأییدشده است' : ' • نشست فعلی فقط با رمز باز است'}
                  </span>
                </div>
              </div>

              {isConfirmingDisable ? (
                <div className="p-3 rounded-xl bg-amber-50 border border-amber-200 space-y-2">
                  <p className="text-[11px] text-amber-900 leading-relaxed">
                    با غیرفعال‌سازی، ورود شما فقط با رمز عبور خواهد بود. حساب مدیر ارشد
                    بدون این مرحله در برابر لو رفتن رمز آسیب‌پذیر است. مطمئن هستید؟
                  </p>
                  <div className="flex items-center gap-2">
                    <button
                      type="button"
                      disabled={isBusy}
                      onClick={() => handleDisable(activeFactor.id)}
                      className="px-3 py-2 rounded-xl bg-rose-600 hover:bg-rose-700 text-white font-bold text-[11px] disabled:opacity-60 cursor-pointer"
                    >
                      بله، غیرفعال کن
                    </button>
                    <button
                      type="button"
                      onClick={() => setIsConfirmingDisable(false)}
                      className="px-3 py-2 rounded-xl bg-white border border-slate-200 text-slate-600 font-semibold text-[11px] cursor-pointer"
                    >
                      انصراف
                    </button>
                  </div>
                </div>
              ) : (
                <button
                  type="button"
                  onClick={() => setIsConfirmingDisable(true)}
                  className="w-full py-2.5 rounded-xl border border-slate-200 text-slate-600 hover:bg-slate-50 font-semibold flex items-center justify-center gap-2 cursor-pointer"
                >
                  <Trash2 className="w-4 h-4 text-rose-500" />
                  <span>غیرفعال‌کردن ورود دو مرحله‌ای</span>
                </button>
              )}
            </div>
          ) : enrollment ? (
            <form onSubmit={handleConfirm} className="space-y-4">
              <div className="p-3 rounded-xl bg-blue-50 border border-blue-100 text-blue-900 text-[11px] leading-relaxed flex items-start gap-2">
                <Smartphone className="w-4 h-4 text-blue-600 shrink-0 mt-0.5" />
                <span>
                  برنامه Google Authenticator (یا هر برنامه TOTP) را باز کنید، این کد را
                  اسکن کنید و سپس کد ۶ رقمی نمایش‌داده‌شده را وارد نمایید.
                </span>
              </div>

              <div className="flex flex-col items-center gap-2 p-3 bg-white border border-slate-200 rounded-2xl">
                <img
                  src={enrollment.qrCode}
                  alt="کد QR ثبت ورود دو مرحله‌ای"
                  className="w-44 h-44 object-contain"
                />
                <div className="text-[10px] text-slate-500 text-center space-y-1">
                  <span className="block">اگر اسکن ممکن نیست، این کلید را دستی وارد کنید:</span>
                  <code className="block font-mono text-[11px] text-slate-800 bg-slate-100 rounded px-2 py-1 break-all" dir="ltr">
                    {enrollment.secret}
                  </code>
                </div>
              </div>

              <div>
                <label className="block text-slate-700 font-semibold mb-1" htmlFor="mfa-enroll-code">
                  کد ۶ رقمی برنامه Authenticator *
                </label>
                <input
                  id="mfa-enroll-code"
                  type="text"
                  inputMode="numeric"
                  autoComplete="one-time-code"
                  dir="ltr"
                  placeholder="000000"
                  maxLength={6}
                  value={code}
                  onChange={(e) => setCode(normalizeTotpCode(e.target.value))}
                  className="w-full px-3 py-2 text-center tracking-[0.4em] font-mono text-base border border-slate-200 rounded-xl focus:ring-2 focus:ring-blue-500 focus:outline-none"
                />
              </div>

              <div className="flex items-center justify-end gap-2 pt-2 border-t border-slate-100">
                <button
                  type="button"
                  onClick={() => { setEnrollment(null); setCode(''); }}
                  className="px-4 py-2 text-slate-600 hover:bg-slate-100 rounded-xl font-medium cursor-pointer"
                >
                  انصراف
                </button>
                <button
                  type="submit"
                  disabled={isBusy || code.length !== 6}
                  className="px-5 py-2 bg-blue-600 hover:bg-blue-700 text-white rounded-xl font-bold flex items-center gap-1.5 shadow-xs disabled:opacity-60 cursor-pointer"
                >
                  {isBusy ? <Loader2 className="w-4 h-4 animate-spin" /> : <CheckCircle2 className="w-4 h-4" />}
                  <span>{isBusy ? 'در حال تأیید...' : 'فعال‌سازی'}</span>
                </button>
              </div>
            </form>
          ) : (
            <div className="space-y-3">
              <div className="p-3 rounded-xl bg-slate-50 border border-slate-200 text-slate-700 text-[11px] leading-relaxed flex items-start gap-2">
                <QrCode className="w-4 h-4 text-slate-500 shrink-0 mt-0.5" />
                <span>
                  با فعال‌سازی، علاوه بر رمز عبور یک کد ۶ رقمی از گوشی شما لازم می‌شود.
                  اگر رمز لو برود، بدون گوشی ورود ممکن نیست. برای حساب مدیر ارشد این
                  مرحله پس از ثبت، اجباری می‌شود.
                </span>
              </div>
              <button
                type="button"
                onClick={handleStart}
                disabled={isBusy}
                className="w-full py-2.5 rounded-xl bg-blue-600 hover:bg-blue-700 text-white font-bold flex items-center justify-center gap-2 disabled:opacity-60 cursor-pointer"
              >
                {isBusy ? <Loader2 className="w-4 h-4 animate-spin" /> : <ShieldCheck className="w-4 h-4" />}
                <span>{isBusy ? 'در حال آماده‌سازی...' : 'فعال‌سازی ورود دو مرحله‌ای'}</span>
              </button>
              <button
                type="button"
                onClick={() => void refresh()}
                className="w-full py-2 rounded-xl border border-slate-200 text-slate-600 hover:bg-slate-50 font-semibold flex items-center justify-center gap-2 cursor-pointer"
              >
                <RefreshCw className="w-3.5 h-3.5" />
                <span>بررسی مجدد وضعیت</span>
              </button>
            </div>
          )}
        </div>
      </div>
    </div>
  );
};
