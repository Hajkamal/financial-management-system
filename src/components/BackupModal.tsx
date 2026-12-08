import { saveBackupFile, canChooseBackupLocation } from '../lib/saveBackupFile';
import { getSessionGeneration } from '../lib/request';
import { verifyBackupPassword, isBackupMfaRequired, type BackupAuthProof } from '../lib/backupReauth';
import { getAssuranceState } from '../lib/mfa';
import React, { useState, useEffect, useRef } from "react";
import { serverApi } from "../lib/serverApi";
import { formatNumber } from "../utils/formatters";
import {
  DatabaseBackup,
  Download,
  History,
  UploadCloud,
  Trash2,
  Loader2,
  AlertCircle,
  CheckCircle2,
  RefreshCw,
  FolderOpen,
  FileJson,
  ShieldAlert,
  Clock3,
} from "lucide-react";
import {
  FinancialTransaction,
  Employee,
  SalaryMatrixItem,
  CompanyMember,
  Loan,
  FiscalYear,
  AppUser,
  BankAccount,
  VatInvoice,
  ServiceTariff,
  CustomCategoryDefinition,
} from "../types";

interface BackupModalProps {
  isOpen: boolean;
  onClose: () => void;
  transactions: FinancialTransaction[];
  employees: Employee[];
  salaryMatrix: SalaryMatrixItem[];
  members: CompanyMember[];
  loans: Loan[];
  companyName: string;
  selectedYear: number;
  fiscalYears?: FiscalYear[];
  users?: AppUser[];
  bankAccounts?: BankAccount[];
  vatInvoices?: VatInvoice[];
  serviceTariffs?: ServiceTariff[];
  customCategories?: CustomCategoryDefinition[];
  onRestoreData: (data: any) => void | Promise<void>;
  onResetToDefaults: () => void | Promise<boolean>;
  onReconcileCategories?: () => void;
  onPurge1404?: () => void;
  onClearDemoTransactions?: () => void;
  onShowToast?: (s: string) => void;
}

type Tab = 'download' | 'history' | 'restore' | 'reset';
type AuthRequest = { kind: 'download'; id?: string } | { kind: 'history' } | { kind: 'restore'; id: string };

const COUNT_LABELS: Record<string, string> = {
  transactions: 'تراکنش',
  employees: 'کارمند',
  salaryMatrix: 'سطر حقوق',
  members: 'عضو',
  loans: 'وام',
  bankAccounts: 'حساب بانکی',
  vatInvoices: 'صورتحساب ارزش افزوده',
  serviceTariffs: 'تعرفهٔ خدمت',
  fiscalYears: 'سال مالی',
  customCategories: 'دسته‌بندی',
};

const formatBytes = (bytes: number) => {
  if (!Number.isFinite(bytes) || bytes <= 0) return '۰ کیلوبایت';
  if (bytes < 1024) return `${formatNumber(bytes)} بایت`;
  if (bytes < 1024 * 1024) return `${formatNumber(Math.round(bytes / 1024))} کیلوبایت`;
  return `${formatNumber(Math.round((bytes / (1024 * 1024)) * 10) / 10)} مگابایت`;
};

const formatMoment = (iso?: string | null) => {
  if (!iso) return '—';
  const date = new Date(iso);
  if (Number.isNaN(date.getTime())) return '—';
  return date.toLocaleString('fa-IR', { dateStyle: 'short', timeStyle: 'short' });
};

const formatRelative = (iso?: string | null) => {
  if (!iso) return '';
  const date = new Date(iso).getTime();
  if (!Number.isFinite(date)) return '';
  const diff = Date.now() - date;
  if (diff < 0) return '';
  const minutes = Math.floor(diff / 60000);
  if (minutes < 1) return 'همین حالا';
  if (minutes < 60) return `${formatNumber(minutes)} دقیقه پیش`;
  const hours = Math.floor(minutes / 60);
  if (hours < 24) return `${formatNumber(hours)} ساعت پیش`;
  return `${formatNumber(Math.floor(hours / 24))} روز پیش`;
};

const CountsGrid: React.FC<{ counts: Record<string, number> | null; compact?: boolean }> = ({ counts, compact }) => {
  const entries = Object.entries(counts || {}).filter(([key]) => COUNT_LABELS[key]);
  if (!entries.length) return null;
  return (
    <div className={compact ? 'flex flex-wrap gap-1.5' : 'grid grid-cols-2 sm:grid-cols-3 gap-2'}>
      {entries.map(([key, value]) => (
        compact ? (
          <span key={key} className="px-2 py-1 rounded-lg bg-white border border-slate-200 text-[10px] text-slate-600">
            {COUNT_LABELS[key]}: <b className="text-slate-800">{formatNumber(value)}</b>
          </span>
        ) : (
          <div key={key} className="p-2 rounded-xl bg-white border border-slate-200">
            <div className="text-[10px] text-slate-500">{COUNT_LABELS[key]}</div>
            <div className="font-bold text-slate-800 mt-0.5">{formatNumber(value)}</div>
          </div>
        )
      ))}
    </div>
  );
};

export const BackupModal: React.FC<BackupModalProps> = ({
  isOpen,
  onClose,
  onRestoreData,
  onResetToDefaults,
  companyName,
  onShowToast,
}) => {
  const [tab, setTab] = useState<Tab>('download');
  const [pending, setPending] = useState<any>(null),
    [busy, setBusy] = useState(false),
    [error, setError] = useState(""),
    [notice, setNotice] = useState(""),
    [confirmation, setConfirmation] = useState("");
  const [history, setHistory] = useState<any[]>([]);
  const [historyLoaded, setHistoryLoaded] = useState(false);
  const [password, setPassword] = useState('');
  const [totpCode, setTotpCode] = useState('');
  const [mfaRequired, setMfaRequired] = useState(false);
  const [authAction, setAuthAction] = useState<AuthRequest | null>(null);
  const [saveReady, setSaveReady] = useState(false), [saveMessage, setSaveMessage] = useState('');
  const [downloadInfo, setDownloadInfo] = useState<{
    name: string; size: number; revision: number | null; createdAt: string | null; counts: Record<string, number> | null;
  } | null>(null);
  const [pendingRestore, setPendingRestore] = useState<{
    backup: any; source: 'file' | 'server'; revision: number | null; createdAt: string | null;
    counts: Record<string, number> | null; years: number[]; fileName?: string;
  } | null>(null);
  const [resetConfirm, setResetConfirm] = useState('');
  const [dragActive, setDragActive] = useState(false);
  const prepared = useRef<{ blob: Blob; name: string; generation: number; created: number } | null>(null);
  const proofRef = useRef<{ proof: BackupAuthProof; generation: number } | null>(null);
  const alive = useRef(true), epoch = useRef(0);

  useEffect(() => {
    alive.current = true;
    return () => { alive.current = false; epoch.current++; prepared.current=null; };
  }, []);

  useEffect(() => {
    if (!isOpen) {
      epoch.current++;
      setTab('download');
      setPassword(''); setTotpCode(''); setMfaRequired(false); setAuthAction(null); prepared.current=null; proofRef.current = null;
      setSaveReady(false); setSaveMessage(''); setDownloadInfo(null); setPendingRestore(null);
      setHistory([]); setHistoryLoaded(false); setConfirmation(''); setResetConfirm('');
      setNotice(''); setError('');
    }
  }, [isOpen]);

  useEffect(() => {
    if (!isOpen) return;
    const onKey = (event: KeyboardEvent) => {
      if (event.key === 'Escape' && !busy) { event.stopPropagation(); onClose(); }
    };
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  }, [isOpen, busy, onClose]);

  if (!isOpen) return null;

  const usableProof = () => {
    const cached = proofRef.current;
    return cached && cached.proof.generation === getSessionGeneration() ? cached.proof : null;
  };

  const withProof = (request: AuthRequest) => {
    setError(''); setNotice('');
    const proof = usableProof();
    if (proof) { void runAction(request, proof); return; }
    prepared.current=null; setSaveReady(false); setSaveMessage(''); setPassword(''); setTotpCode(''); setMfaRequired(false);
    setAuthAction(request);
    // Accounts with a verified TOTP factor must also send a code; the proof token has to be AAL2.
    void getAssuranceState().then((state) => { if (alive.current) setMfaRequired(state.nextLevel === 'aal2'); }).catch(() => {});
  };

  const runAction = async (request: AuthRequest, proof: BackupAuthProof, version = epoch.current) => {
    setBusy(true); setError('');
    try {
      if (request.kind === 'history') {
        setTab('history');
        const list = await serverApi.listBackups(proof);
        if (!alive.current || version!==epoch.current) return;
        const rows = Array.isArray(list) ? list : [];
        setHistory(rows); setHistoryLoaded(true);
        setNotice(rows.length ? '' : 'هنوز نسخه‌ای در سرور ذخیره نشده است؛ پیش از هر ذخیرهٔ بعدی یکی ساخته می‌شود.');
      } else if (request.kind === 'download') {
        setTab('download');
        await fetchBackup(proof, request.id, version);
      } else {
        const data = await serverApi.getHistoricalBackup(request.id, proof);
        if (!alive.current || version!==epoch.current) return;
        const payload = data?.data || data;
        setPendingRestore({
          backup: data, source: 'server',
          revision: data?.manifest?.revision ?? payload?.revision ?? null,
          createdAt: data?.manifest?.createdAt ?? payload?.lastUpdated ?? null,
          counts: data?.manifest?.counts ?? null,
          years: (payload?.fiscalYears || []).map((y: any) => y?.year).filter((y: any) => typeof y === 'number'),
        });
        setConfirmation(''); setTab('restore'); setNotice('');
      }
    } catch (err) {
      if (alive.current && version === epoch.current) setError(err instanceof Error ? err.message : 'عملیات ناموفق بود.');
    } finally {
      if (alive.current && version === epoch.current) setBusy(false);
    }
  };

  const confirmPassword = async (e: React.FormEvent) => {
    e.preventDefault();
    if (busy || !authAction) return;
    const request = authAction, version = epoch.current, secret = password, code = totpCode;
    setPassword('');setBusy(true);setTotpCode('');setError('');
    try {
      const proof = code ? await verifyBackupPassword(secret, code) : await verifyBackupPassword(secret);
      if (!alive.current || version!==epoch.current) return;
      proofRef.current = { proof, generation: getSessionGeneration() };
      setAuthAction(null);
      await runAction(request, proof, version);
        } catch (err) {
      if (alive.current && version===epoch.current) {
        if (isBackupMfaRequired(err)) { setMfaRequired(true); setError('کد ۶ رقمی برنامه Authenticator را هم وارد کنید.'); }
        else setError(err instanceof Error ? err.message : 'تأیید رمز ناموفق بود.');
      }
    } finally {
      if (alive.current && version === epoch.current) setBusy(false);
    }
  };

  const fetchBackup = async (proof: BackupAuthProof, id?: string, version = epoch.current) => {
    const data = id ? await serverApi.getHistoricalBackup(id, proof) : await serverApi.getBackup(proof);
    if (!alive.current || version!==epoch.current) return;
    const blob = new Blob([JSON.stringify(data, null, 2)], { type: 'application/json' });
    const stamp = new Date().toISOString().slice(0, 10);
    const revision = data?.manifest?.revision;
    const name = `financial-backup-${revision ? `r${revision}-` : ''}${stamp}.json`;
    setDownloadInfo({
      name, size: blob.size,
      revision: revision ?? null,
      createdAt: data?.manifest?.createdAt ?? null,
      counts: data?.manifest?.counts ?? null,
    });
    if (canChooseBackupLocation()) {
      prepared.current = { blob, name, generation: getSessionGeneration(), created: Date.now() };
      setSaveReady(true); setSaveMessage('پشتیبان دریافت شد؛ برای انتخاب پوشه و نام فایل، دکمه ذخیره را بزنید.');
    } else {
      await saveBackupFile(blob, name, () => { if (!alive.current || version!==epoch.current) throw new Error('درخواست لغو شد.'); }, false);
      setSaveMessage('دانلود به مرورگر سپرده شد. برای انتخاب پوشه، گزینه پرسیدن محل ذخیره هر فایل را در تنظیمات دانلود مرورگر فعال کنید.');
    }
    onShowToast?.('پشتیبان کامل از سرور دریافت شد.');
  };

  const savePrepared = async (chooseLocation = true) => {
    const file = prepared.current, version = epoch.current; if (!file || busy) return;
    const assertCurrent = () => {
      if (!alive.current || version!==epoch.current || file.generation!==getSessionGeneration() || Date.now()-file.created>2*60000)
        throw new Error('اعتبار فایل آماده پایان یافته است؛ دوباره پشتیبان را دریافت کنید.');
    };
    setBusy(true); setError('');
    try {
      const result = await saveBackupFile(file.blob, file.name, assertCurrent, chooseLocation);
      if (!alive.current || version!==epoch.current) return;
      if (result === 'cancelled') { setSaveMessage('ذخیره لغو شد؛ فایلی توسط برنامه نوشته نشد.'); return; }
      prepared.current=null; setSaveReady(false);
      setSaveMessage(result === 'saved' ? 'فایل پشتیبان در محل انتخاب‌شده ذخیره شد.' : 'دانلود به مرورگر سپرده شد.');
    } catch (err) {
      if (alive.current && version === epoch.current) setError(err instanceof Error ? err.message : 'ذخیره فایل ناموفق بود.');
    } finally {
      if (alive.current && version === epoch.current) setBusy(false);
    }
  };

  const upload = async (file?: File) => {
    if (!file) return;
    setError(''); setNotice('');
    try {
      if (file.size > 3 * 1024 * 1024) throw new Error('حجم بکاپ بیش از ۳ مگابایت است');
      const payload = JSON.parse(await file.text()), data = payload.data || payload;
      if (!Array.isArray(data.transactions) || !Array.isArray(data.fiscalYears))
        throw new Error('ساختار بکاپ نامعتبر است');
      setPendingRestore({
        backup: payload, source: 'file',
        revision: payload?.manifest?.revision ?? null,
        createdAt: payload?.manifest?.createdAt ?? data?.lastUpdated ?? null,
        counts: payload?.manifest?.counts ?? null,
        years: data.fiscalYears.map((y: any) => y?.year).filter((y: any) => typeof y === 'number'),
        fileName: file.name,
      });
      setConfirmation(''); setTab('restore');
    } catch (err) {
      setPendingRestore(null);
      setError(err instanceof Error ? err.message : 'فایل نامعتبر است');
    }
  };

  const restore = async () => {
    if (!pendingRestore || confirmation !== 'بازیابی') return;
    setBusy(true); setError('');
    try {
      await onRestoreData(pendingRestore.backup);
      if (!alive.current) return;
      setPendingRestore(null); setConfirmation('');
      onShowToast?.('دادهٔ مالی از نسخهٔ انتخاب‌شده بازیابی شد.');
      onClose();
    } catch (err) {
      setError(err instanceof Error ? err.message : 'بازیابی ناموفق بود');
    } finally {
      setBusy(false);
    }
  };

  const reset = async () => {
    setBusy(true); setError('');
    try {
      const ok = await onResetToDefaults();
      if (!alive.current) return;
      if (ok) { setResetConfirm(''); onClose(); }
      else setError('بازنشانی تأیید نشد');
    } catch (err) {
      setError(err instanceof Error ? err.message : 'بازنشانی ناموفق بود');
    } finally {
      setBusy(false);
    }
  };

  const tabs: { id: Tab; label: string; icon: React.ReactNode }[] = [
    { id: 'download', label: 'دریافت پشتیبان', icon: <Download className="w-3.5 h-3.5" /> },
    { id: 'history', label: 'تاریخچهٔ سرور', icon: <History className="w-3.5 h-3.5" /> },
    { id: 'restore', label: 'بازیابی', icon: <UploadCloud className="w-3.5 h-3.5" /> },
    { id: 'reset', label: 'بازنشانی', icon: <Trash2 className="w-3.5 h-3.5" /> },
  ];

  return (
    <div
      className="fixed inset-0 z-50 flex items-center justify-center bg-black/60 backdrop-blur-xs p-3 sm:p-4"
      onMouseDown={(e) => { if (e.target === e.currentTarget && !busy) onClose(); }}
    >
      <section
        dir="rtl"
        role="dialog"
        aria-modal="true"
        aria-label="پشتیبان‌گیری و بازیابی"
        className="bg-white rounded-3xl w-full max-w-3xl shadow-2xl border border-slate-200 overflow-hidden max-h-[92vh] flex flex-col relative"
      >
        <header className="p-4 sm:p-5 border-b border-slate-100 bg-slate-50/80 flex items-start justify-between gap-3">
          <div className="flex items-center gap-2.5">
            <div className="w-10 h-10 rounded-xl bg-emerald-500/15 text-emerald-700 border border-emerald-200 flex items-center justify-center">
              <DatabaseBackup className="w-5 h-5" />
            </div>
            <div>
              <h2 className="text-sm font-bold text-slate-800">پشتیبان‌گیری و بازیابی</h2>
              <p className="text-[11px] text-slate-500 mt-0.5">
                {companyName} • همهٔ سال‌ها، بدون رمز کاربران
              </p>
            </div>
          </div>
          <button
            type="button"
            onClick={onClose}
            disabled={busy}
            className="w-8 h-8 rounded-full bg-slate-200/60 hover:bg-slate-200 text-slate-600 flex items-center justify-center transition-colors text-xs disabled:opacity-50 cursor-pointer"
            aria-label="بستن"
          >
            ✕
          </button>
        </header>

        <nav className="px-3 sm:px-5 pt-3 flex gap-1.5 overflow-x-auto border-b border-slate-100" aria-label="بخش‌های پشتیبان‌گیری">
          {tabs.map((item) => {
            const active = tab === item.id;
            return (
              <button
                key={item.id}
                type="button"
                disabled={busy && !active}
                onClick={() => { setTab(item.id); setError(''); setNotice(''); }}
                aria-current={active ? 'page' : undefined}
                className={`shrink-0 flex items-center gap-1.5 px-3 py-2.5 rounded-t-xl text-[11px] font-bold border-b-2 transition-colors cursor-pointer disabled:opacity-50 ${
                  active
                    ? item.id === 'reset'
                      ? 'border-rose-500 text-rose-700 bg-rose-50/60'
                      : 'border-blue-600 text-blue-700 bg-blue-50/60'
                    : 'border-transparent text-slate-500 hover:text-slate-700 hover:bg-slate-50'
                }`}
              >
                {item.icon}
                {item.label}
              </button>
            );
          })}
        </nav>

        <div className="p-4 sm:p-5 space-y-4 overflow-y-auto text-xs">
          {error && (
            <div role="alert" className="p-3 rounded-xl bg-rose-50 border border-rose-200 text-rose-700 flex items-start gap-2 text-[11px]">
              <AlertCircle className="w-4 h-4 shrink-0 mt-0.5" />
              <span>{error}</span>
            </div>
          )}
          {notice && !error && (
            <div role="status" className="p-3 rounded-xl bg-slate-50 border border-slate-200 text-slate-700 flex items-start gap-2 text-[11px]">
              <CheckCircle2 className="w-4 h-4 shrink-0 mt-0.5 text-slate-400" />
              <span>{notice}</span>
            </div>
          )}

          {tab === 'download' && (
            <div className="space-y-4">
              <div className="rounded-2xl border border-slate-200 overflow-hidden">
                <div className="p-4 bg-gradient-to-l from-emerald-50 to-white space-y-2">
                  <h3 className="font-bold text-slate-800 text-[13px] flex items-center gap-1.5">
                    <FileJson className="w-4 h-4 text-emerald-600" />
                    پشتیبان کامل و تازه
                  </h3>
                  <p className="text-[11px] leading-relaxed text-slate-600">
                    مستقیم از سرور اصلی ساخته می‌شود و شامل تمام سال‌های مالی است. رمز یا هویت
                    کاربران در آن نیست؛ نسخهٔ حساب‌های Supabase Auth و فایل‌های Storage جدا هستند.
                    فایل دانلودی <b>رمزنگاری نشده</b> است، پس آن را در محل امن نگه دارید.
                  </p>
                  <p className="text-[10px] text-slate-500">
                    پیش از هر ذخیره یا حذف، سرور خودش یک نسخهٔ رمزنگاری‌شده هم نگه می‌دارد.
                  </p>
                </div>
                <div className="p-3 bg-white border-t border-slate-100 flex flex-wrap items-center gap-2">
                  <button
                    type="button"
                    disabled={busy}
                    onClick={() => withProof({ kind: 'download' })}
                    className="px-4 py-2.5 rounded-xl bg-emerald-600 hover:bg-emerald-700 text-white font-bold flex items-center gap-2 disabled:opacity-60 cursor-pointer"
                  >
                    {busy && tab === 'download' ? <Loader2 className="w-4 h-4 animate-spin" /> : <Download className="w-4 h-4" />}
                    <span>{busy && tab === 'download' ? 'در حال دریافت از سرور…' : 'دریافت پشتیبان کامل'}</span>
                  </button>
                  <span className="text-[10px] text-slate-500 flex items-center gap-1">
                    <ShieldAlert className="w-3.5 h-3.5 text-slate-400" />
                    برای این کار رمز عبور خود را دوباره تأیید می‌کنید.
                  </span>
                </div>
              </div>

              {downloadInfo && (
                <div className="rounded-2xl border border-slate-200 p-3 space-y-2.5">
                  <div className="flex flex-wrap items-center justify-between gap-2">
                    <div className="flex items-center gap-1.5 text-slate-700 font-bold text-[11px]">
                      <CheckCircle2 className="w-4 h-4 text-emerald-600" />
                      فایل آماده است
                      {downloadInfo.revision !== null && (
                        <span className="px-1.5 py-0.5 rounded-md bg-slate-100 text-slate-600 text-[10px]">
                          نسخهٔ {formatNumber(downloadInfo.revision)}
                        </span>
                      )}
                    </div>
                    <div className="text-[10px] text-slate-500 flex items-center gap-2">
                      <span dir="ltr" className="font-mono">{downloadInfo.name}</span>
                      <span>•</span>
                      <span>{formatBytes(downloadInfo.size)}</span>
                    </div>
                  </div>
                  <CountsGrid counts={downloadInfo.counts} />
                  <div className="text-[10px] text-slate-500 flex flex-wrap gap-x-4 gap-y-1">
                    <span>ساخته‌شده: {formatMoment(downloadInfo.createdAt)}</span>
                    {downloadInfo.createdAt && <span>{formatRelative(downloadInfo.createdAt)}</span>}
                  </div>
                  {saveReady && (
                    <div className="flex flex-wrap items-center gap-2 pt-1 border-t border-slate-100">
                      <button
                        type="button"
                        disabled={busy}
                        onClick={() => savePrepared()}
                        className="px-3 py-2 rounded-xl bg-blue-600 hover:bg-blue-700 text-white font-bold flex items-center gap-1.5 disabled:opacity-60 cursor-pointer"
                      >
                        <FolderOpen className="w-4 h-4" />
                        <span>انتخاب پوشه و ذخیره پشتیبان</span>
                      </button>
                      <button
                        type="button"
                        disabled={busy}
                        onClick={() => savePrepared(false)}
                        className="px-3 py-2 rounded-xl border border-slate-200 text-slate-600 hover:bg-slate-50 font-semibold cursor-pointer"
                      >
                        دانلود عادی با تنظیمات مرورگر
                      </button>
                      <span className="text-[10px] text-slate-400">فایل آماده تا ۲ دقیقه در حافظه می‌ماند.</span>
                    </div>
                  )}
                </div>
              )}

              {saveMessage && (
                <p role="status" className="text-[11px] text-slate-600 bg-slate-50 border border-slate-200 rounded-xl p-2.5">
                  {saveMessage}
                </p>
              )}
            </div>
          )}

          {tab === 'history' && (
            <div className="space-y-3">
              <div className="flex flex-wrap items-center justify-between gap-2">
                <div>
                  <h3 className="font-bold text-slate-800 text-[13px]">نسخه‌های ذخیره‌شده در سرور</h3>
                  <p className="text-[10px] text-slate-500 mt-0.5">۵۰ نسخهٔ رمزنگاری‌شدهٔ آخر؛ هر ردیف قابل دانلود یا بازیابی است.</p>
                </div>
                <button
                  type="button"
                  disabled={busy}
                  onClick={() => withProof({ kind: 'history' })}
                  className="px-3 py-2 rounded-xl border border-slate-200 text-slate-600 hover:bg-slate-50 font-semibold flex items-center gap-1.5 disabled:opacity-60 cursor-pointer"
                >
                  <RefreshCw className={`w-3.5 h-3.5 ${busy ? 'animate-spin' : ''}`} />
                  <span>{historyLoaded ? 'به‌روزرسانی فهرست' : 'نمایش فهرست نسخه‌ها'}</span>
                </button>
              </div>

              {!historyLoaded && (
                <div className="rounded-2xl border border-dashed border-slate-300 p-6 text-center space-y-2">
                  <History className="w-8 h-8 text-slate-300 mx-auto" />
                  <p className="text-[11px] text-slate-500">برای دیدن نسخه‌های قبلی، رمز عبور را تأیید کنید.</p>
                </div>
              )}

              {historyLoaded && history.length === 0 && (
                <div className="rounded-2xl border border-dashed border-slate-300 p-6 text-center space-y-2">
                  <Clock3 className="w-8 h-8 text-slate-300 mx-auto" />
                  <p className="text-[11px] text-slate-500">هنوز نسخه‌ای ذخیره نشده است. اولین تغییر بعدی یکی می‌سازد.</p>
                </div>
              )}

              {history.length > 0 && (
                <div className="rounded-2xl border border-slate-200 divide-y divide-slate-100 overflow-hidden">
                  <div className="hidden sm:grid grid-cols-[1fr_1.4fr_auto] gap-2 px-3 py-2 bg-slate-50 text-[10px] font-bold text-slate-500">
                    <span>نسخه</span>
                    <span>زمان</span>
                    <span>عملیات</span>
                  </div>
                  {history.map((row, index) => (
                    <div key={row.id} className="grid sm:grid-cols-[1fr_1.4fr_auto] gap-2 px-3 py-2.5 items-center hover:bg-slate-50/70">
                      <div className="flex items-center gap-1.5">
                        <span className="px-1.5 py-0.5 rounded-md bg-slate-100 text-slate-700 font-mono text-[10px]">
                          {formatNumber(row.revision)}
                        </span>
                        {index === 0 && (
                          <span className="px-1.5 py-0.5 rounded-md bg-emerald-50 border border-emerald-200 text-emerald-700 text-[9px] font-bold">جدیدترین</span>
                        )}
                      </div>
                      <div className="text-[10px] text-slate-600 leading-5">
                        <div>{formatMoment(row.created_at)}</div>
                        <div className="text-slate-400">{formatRelative(row.created_at)}</div>
                      </div>
                      <div className="flex items-center gap-1.5">
                        <button
                          type="button"
                          disabled={busy}
                          onClick={() => withProof({ kind: 'download', id: row.id })}
                          className="px-2 py-1.5 rounded-lg border border-slate-200 text-slate-600 hover:bg-white font-semibold flex items-center gap-1 disabled:opacity-60 cursor-pointer"
                        >
                          <Download className="w-3.5 h-3.5" />
                          دانلود
                        </button>
                        <button
                          type="button"
                          disabled={busy}
                          onClick={() => withProof({ kind: 'restore', id: row.id })}
                          className="px-2 py-1.5 rounded-lg bg-amber-50 border border-amber-200 text-amber-800 hover:bg-amber-100 font-semibold flex items-center gap-1 disabled:opacity-60 cursor-pointer"
                        >
                          <History className="w-3.5 h-3.5" />
                          بازیابی
                        </button>
                      </div>
                    </div>
                  ))}
                </div>
              )}
            </div>
          )}

          {tab === 'restore' && (
            <div className="space-y-3">
              <div className="p-3 rounded-xl bg-amber-50 border border-amber-200 text-amber-900 text-[11px] leading-relaxed flex items-start gap-2">
                <AlertCircle className="w-4 h-4 shrink-0 mt-0.5 text-amber-600" />
                <span>
                  بازیابی، جای دادهٔ مالی سرور را می‌گیرد؛ کاربران و تاریخچهٔ ممیزی دست‌نخورده می‌مانند و
                  نسخهٔ فعلی پیش از جایگزینی در سرور پشتیبان‌گیری می‌شود.
                </span>
              </div>

              <label
                onDragOver={(e) => { e.preventDefault(); setDragActive(true); }}
                onDragLeave={() => setDragActive(false)}
                onDrop={(e) => { e.preventDefault(); setDragActive(false); void upload(e.dataTransfer.files?.[0]); }}
                className={`flex flex-col items-center justify-center gap-2 rounded-2xl border-2 border-dashed p-6 cursor-pointer transition-colors ${
                  dragActive ? 'border-blue-400 bg-blue-50' : 'border-slate-300 hover:border-slate-400 hover:bg-slate-50'
                }`}
              >
                <UploadCloud className={`w-8 h-8 ${dragActive ? 'text-blue-500' : 'text-slate-400'}`} />
                <span className="text-[11px] font-bold text-slate-700">فایل پشتیبان را اینجا رها کنید یا انتخاب کنید</span>
                <span className="text-[10px] text-slate-500">JSON • حداکثر ۳ مگابایت</span>
                <input
                  disabled={busy}
                  type="file"
                  accept=".json,application/json"
                  onChange={(e) => { void upload(e.target.files?.[0]); e.currentTarget.value = ''; }}
                  className="sr-only"
                />
              </label>

              {pendingRestore && (
                <div className="rounded-2xl border border-slate-200 p-3 space-y-2.5">
                  <div className="flex flex-wrap items-center gap-2">
                    <span className={`px-1.5 py-0.5 rounded-md text-[10px] font-bold border ${
                      pendingRestore.source === 'file'
                        ? 'bg-blue-50 border-blue-200 text-blue-700'
                        : 'bg-slate-100 border-slate-200 text-slate-700'
                    }`}>
                      {pendingRestore.source === 'file' ? 'از فایل' : 'از نسخهٔ سرور'}
                    </span>
                    {pendingRestore.revision !== null && (
                      <span className="text-[10px] text-slate-600">نسخهٔ {formatNumber(pendingRestore.revision)}</span>
                    )}
                    <span className="text-[10px] text-slate-500">{formatMoment(pendingRestore.createdAt)}</span>
                    {pendingRestore.fileName && (
                      <span dir="ltr" className="text-[10px] text-slate-400 font-mono truncate max-w-[40%]">{pendingRestore.fileName}</span>
                    )}
                  </div>
                  <CountsGrid counts={pendingRestore.counts} compact />
                  <div className="text-[10px] text-slate-600">
                    سال‌های مالی: {pendingRestore.years.length ? pendingRestore.years.map((y) => formatNumber(y)).join('، ') : '—'}
                  </div>
                  {!pendingRestore.counts && (
                    <p className="text-[10px] text-amber-700 bg-amber-50 border border-amber-200 rounded-lg p-2">
                      این فایل «خلاصهٔ نسخه» (manifest) ندارد؛ صحت checksum پیش از بازیابی قابل بررسی نیست.
                    </p>
                  )}
                  <div className="pt-2 border-t border-slate-100 space-y-2">
                    <label className="block text-[11px] text-slate-700 font-semibold" htmlFor="backup-restore-confirm">
                      برای تأیید بنویسید «بازیابی»
                    </label>
                    <div className="flex flex-wrap items-center gap-2">
                      <input
                        id="backup-restore-confirm"
                        value={confirmation}
                        onChange={(e) => setConfirmation(e.target.value)}
                        disabled={busy}
                        className="border border-slate-200 rounded-xl px-3 py-2 w-40 focus:ring-2 focus:ring-amber-500 focus:outline-none"
                      />
                      <button
                        type="button"
                        disabled={busy || confirmation !== "بازیابی"}
                        onClick={restore}
                        className="px-4 py-2 rounded-xl bg-amber-600 hover:bg-amber-700 text-white font-bold flex items-center gap-1.5 disabled:opacity-60 cursor-pointer"
                      >
                        {busy ? <Loader2 className="w-4 h-4 animate-spin" /> : <UploadCloud className="w-4 h-4" />}
                        <span>تأیید بازیابی</span>
                      </button>
                      <button
                        type="button"
                        disabled={busy}
                        onClick={() => { setPendingRestore(null); setConfirmation(''); setError(''); }}
                        className="px-3 py-2 rounded-xl border border-slate-200 text-slate-600 hover:bg-slate-50 font-semibold cursor-pointer"
                      >
                        انصراف
                      </button>
                    </div>
                  </div>
                </div>
              )}
            </div>
          )}

          {tab === 'reset' && (
            <div className="space-y-3">
              <div className="rounded-2xl border border-rose-200 bg-rose-50/60 p-4 space-y-2">
                <h3 className="font-bold text-rose-800 text-[13px] flex items-center gap-1.5">
                  <Trash2 className="w-4 h-4" />
                  بازنشانی کامل دادهٔ مالی
                </h3>
                <p className="text-[11px] leading-relaxed text-rose-900">
                  تراکنش‌ها، کارمندان، حقوق، اعضا، وام‌ها، حساب‌ها، صورتحساب‌ها و تعرفه‌ها خالی می‌شوند.
                  حساب‌های کاربری و ممیزی حفظ می‌شوند و پیش از اجرا یک نسخهٔ رمزنگاری‌شده در سرور ساخته می‌شود.
                </p>
                <p className="text-[10px] text-rose-700">
                  فقط پس از دریافت و نگهداری پشتیبان انجام دهید.
                </p>
              </div>
              <div className="rounded-2xl border border-slate-200 p-3 space-y-2">
                <label className="block text-[11px] text-slate-700 font-semibold" htmlFor="backup-reset-confirm">
                  برای تأیید بنویسید «بازنشانی»
                </label>
                <div className="flex flex-wrap items-center gap-2">
                  <input
                    id="backup-reset-confirm"
                    className="border border-slate-200 rounded-xl px-3 py-2 w-40 focus:ring-2 focus:ring-rose-500 focus:outline-none"
                    value={resetConfirm}
                    disabled={busy}
                    onChange={(e) => setResetConfirm(e.target.value)}
                  />
                  <button
                    type="button"
                    disabled={busy || resetConfirm !== "بازنشانی"}
                    onClick={reset}
                    className="px-4 py-2 rounded-xl bg-rose-600 hover:bg-rose-700 text-white font-bold flex items-center gap-1.5 disabled:opacity-60 cursor-pointer"
                  >
                    {busy ? <Loader2 className="w-4 h-4 animate-spin" /> : <Trash2 className="w-4 h-4" />}
                    <span>تأیید بازنشانی</span>
                  </button>
                </div>
              </div>
            </div>
          )}
        </div>

        {authAction && (
          <div className="absolute inset-0 bg-white/95 backdrop-blur-xs flex items-center justify-center p-4">
            <form
              onSubmit={confirmPassword}
              aria-label="تأیید رمز برای پشتیبان"
              className="w-full max-w-sm rounded-2xl border border-slate-200 shadow-xl p-4 space-y-3"
            >
              <div className="flex items-center gap-2">
                <div className="w-9 h-9 rounded-xl bg-blue-500/15 text-blue-700 border border-blue-200 flex items-center justify-center">
                  <ShieldAlert className="w-4 h-4" />
                </div>
                <div>
                  <h3 className="font-bold text-slate-800 text-[13px]">تأیید مجدد رمز عبور</h3>
                  <p className="text-[10px] text-slate-500">برای پشتیبان‌گیری و بازیابی، ورود باید تازه باشد.</p>
                </div>
              </div>
              <p className="text-[11px] text-slate-600 leading-relaxed">
                رمز همین حساب{mfaRequired ? ' و کد ۶ رقمی Authenticator' : ''} را تأیید کنید. از حساب خارج
                نمی‌شوید؛ این اطلاعات فقط برای سرویس احراز هویت ارسال می‌شود و در حافظهٔ مرورگر ذخیره نمی‌گردد.
              </p>
              <label className="block text-[11px] font-semibold text-slate-700">
                رمز عبور فعلی
                <input
                  autoFocus
                  type="password"
                  autoComplete="current-password"
                  maxLength={1024}
                  value={password}
                  onChange={(e) => setPassword(e.target.value)}
                  disabled={busy}
                  className="mt-1 block border border-slate-200 rounded-xl p-2 w-full focus:ring-2 focus:ring-blue-500 focus:outline-none"
                  required
                />
              </label>
              {mfaRequired && (
                <label className="block text-[11px] font-semibold text-slate-700">
                  کد ۶ رقمی برنامه Authenticator
                  <input
                    type="text"
                    inputMode="numeric"
                    autoComplete="one-time-code"
                    dir="ltr"
                    placeholder="000000"
                    maxLength={6}
                    value={totpCode}
                    onChange={(e) => setTotpCode(e.target.value.replace(/[^0-9]/g, '').slice(0, 6))}
                    disabled={busy}
                    className="mt-1 block border border-slate-200 rounded-xl p-2 w-full text-center tracking-[0.4em] font-mono focus:ring-2 focus:ring-blue-500 focus:outline-none"
                  />
                  <span className="block mt-1 text-[10px] font-normal text-slate-500">
                    ورود دو مرحله‌ای این حساب فعال است؛ تأیید رمز به‌تنهایی برای عملیات پشتیبان کافی نیست.
                  </span>
                </label>
              )}
              <div className="flex items-center justify-end gap-2 pt-1">
                <button
                  type="button"
                  disabled={busy}
                  onClick={() => { epoch.current++; setPassword(''); setTotpCode(''); setMfaRequired(false); setAuthAction(null); setError(''); }}
                  className="px-3 py-2 rounded-xl text-slate-600 hover:bg-slate-100 font-semibold cursor-pointer"
                >
                  انصراف
                </button>
                <button
                  type="submit"
                  disabled={busy || !password || (mfaRequired && totpCode.length !== 6)}
                  className="px-4 py-2 rounded-xl bg-blue-600 hover:bg-blue-700 text-white font-bold flex items-center gap-1.5 disabled:opacity-60 cursor-pointer"
                >
                  {busy ? <Loader2 className="w-4 h-4 animate-spin" /> : <CheckCircle2 className="w-4 h-4" />}
                  <span>{busy ? 'در حال تأیید…' : 'تأیید و ادامه'}</span>
                </button>
              </div>
            </form>
          </div>
        )}
      </section>
    </div>
  );
};
