import React, { useState, useEffect, useRef, Suspense } from 'react';
import { 
  Sidebar,
  TopHeader,
  MobileBottomNav,
  TAB_META
} from './components/Navbar';
import { AuthScreen } from './components/AuthScreen';
import { MfaChallengeScreen } from './components/MfaChallengeScreen';
import { getAssuranceState, listTotpFactors, stepUpRequired } from './lib/mfa';
import { lazyWithRetry } from './lib/lazyWithRetry';

// Split the tabs and modals into their own chunks: the entry bundle stays small and
// only the screen the user opens is downloaded. lazyWithRetry covers the stale-chunk
// case after a deployment (see src/lib/lazyWithRetry.ts).
const DashboardView = lazyWithRetry(() => import('./components/DashboardView').then(module => ({ default: module.DashboardView })));
const TransactionsView = lazyWithRetry(() => import('./components/TransactionsView').then(module => ({ default: module.TransactionsView })));
const CustodialFundsView = lazyWithRetry(() => import('./components/CustodialFundsView').then(module => ({ default: module.CustodialFundsView })));
const SalaryMatrixView = lazyWithRetry(() => import('./components/SalaryMatrixView').then(module => ({ default: module.SalaryMatrixView })));
const EmployeesView = lazyWithRetry(() => import('./components/EmployeesView').then(module => ({ default: module.EmployeesView })));
const MembersView = lazyWithRetry(() => import('./components/MembersView').then(module => ({ default: module.MembersView })));
const LoansView = lazyWithRetry(() => import('./components/LoansView').then(module => ({ default: module.LoansView })));
const FiscalYearsView = lazyWithRetry(() => import('./components/FiscalYearsView').then(module => ({ default: module.FiscalYearsView })));
const UsersView = lazyWithRetry(() => import('./components/UsersView').then(module => ({ default: module.UsersView })));
const UserAccessManagement = lazyWithRetry(() => import('./components/UserAccessManagement').then(module => ({ default: module.UserAccessManagement })));
const BankAccountsView = lazyWithRetry(() => import('./components/BankAccountsView').then(module => ({ default: module.BankAccountsView })));
const AiAssistantView = lazyWithRetry(() => import('./components/AiAssistantView').then(module => ({ default: module.AiAssistantView })));
const VatReportsView = lazyWithRetry(() => import('./components/VatReportsView').then(module => ({ default: module.VatReportsView })));
const JournalView = lazyWithRetry(() => import('./components/JournalView').then(module => ({ default: module.JournalView })));
const GeneralLedgerView = lazyWithRetry(() => import('./components/GeneralLedgerView').then(module => ({ default: module.GeneralLedgerView })));
const ExportExcelModal = lazyWithRetry(() => import('./components/ExportExcelModal').then(module => ({ default: module.ExportExcelModal })));
const TransactionModal = lazyWithRetry(() => import('./components/TransactionModal').then(module => ({ default: module.TransactionModal })));
const BackupModal = lazyWithRetry(() => import('./components/BackupModal').then(module => ({ default: module.BackupModal })));
const ChangePasswordModal = lazyWithRetry(() => import('./components/ChangePasswordModal').then(module => ({ default: module.ChangePasswordModal })));
const MfaSettingsModal = lazyWithRetry(() => import('./components/MfaSettingsModal').then(module => ({ default: module.MfaSettingsModal })));

import { 
  ActiveTab, 
  CurrencyMode, 
  FinancialTransaction,
  TransactionType
} from './types';
import { INITIAL_COMPANY_NAME } from './data/initialData';
import { generateBackupFilename } from './utils/formatters';

import { useAuthManager } from './hooks/useAuthManager';
import { useFinancialData } from './hooks/useFinancialData';
import { SupabaseDataService } from './lib/supabaseDataService';
import { setCurrentUserContext } from './lib/serverApi';
import { updateDocumentFavicon } from './components/CompanyLogo';

import { Building2, Loader2, DatabaseBackup, Download, AlertCircle, X, CloudUpload, Cloud, CloudOff, History } from 'lucide-react';


const VALID_TABS: ActiveTab[] = [
  'dashboard',
  'transactions',
  'custodial',
  'journal',
  'general-ledger',
  'vat-reports',
  'salary-matrix',
  'bank-accounts',
  'ai-assistant',
  'employees',
  'loans',
  'members',
  'fiscal-years',
  'users',
];

/**
 * صفحهٔ ورودی: بازکردن تازهٔ سایت (تب جدید، بوکمارک، ورود به دامنه) همیشه داشبورد است،
 * ولی رفرش (F5) در همان صفحه می‌ماند؛ برای تشخیص این دو از Navigation Type مرورگر استفاده می‌شود.
 * استثنا در هر دو حالت: دیپ‌لینک صریح ?tab=... که عمداً باز شده است.
 */
const getInitialActiveTab = (): ActiveTab => {
  if (typeof window !== 'undefined') {
    // ۱. دیپ‌لینک صریح
    try {
      const params = new URLSearchParams(window.location.search);
      const queryTab = params.get('tab') || params.get('view') || params.get('menu');
      if (queryTab && VALID_TABS.includes(queryTab as ActiveTab)) {
        return queryTab as ActiveTab;
      }
    } catch {}

    // ۲. رفرش: همان تبِ جاری حفظ شود (هش همیشه با تب همگام است؛ localStorage پشتیبان)
    try {
      const navEntry = performance.getEntriesByType('navigation')[0] as PerformanceNavigationTiming | undefined;
      if (navEntry?.type === 'reload') {
        const rawHash = window.location.hash.replace(/^#\/?/, '').trim();
        if (rawHash && VALID_TABS.includes(rawHash as ActiveTab)) {
          return rawHash as ActiveTab;
        }
        const saved = localStorage.getItem('ayandeh_active_tab') || localStorage.getItem('ayandeh_active_menu');
        if (saved && VALID_TABS.includes(saved as ActiveTab)) {
          return saved as ActiveTab;
        }
      }
    } catch {}
  }

  // ۳. ورود تازه به سایت: همیشه داشبورد
  return 'dashboard';
};

export default function App() {
  const [companyName] = useState<string>(INITIAL_COMPANY_NAME);
  const [currencyMode, setCurrencyMode] = useState<CurrencyMode>('rial');
  const [activeTab, setActiveTabState] = useState<ActiveTab>(getInitialActiveTab);

  // تابع ناوبری مستقل بین صفحات با ماندگاری کامل در URL Hash و LocalStorage
  const setActiveTab = (newTab: ActiveTab) => {
    setActiveTabState(newTab);
    try {
      localStorage.setItem('ayandeh_active_tab', newTab);
      localStorage.setItem('ayandeh_active_menu', newTab);
      if (typeof window !== 'undefined' && window.location.hash !== `#${newTab}`) {
        window.history.replaceState(null, '', `#${newTab}`);
      }
    } catch {}
  };

  // همگام‌سازی بلادرنگ با رویدادهای تغییر مسیر مرورگر (Back/Forward یا تغییر دستی URL)
  useEffect(() => {
    const handleHashChange = () => {
      const rawHash = window.location.hash.replace(/^#\/?/, '').trim();
      if (rawHash && VALID_TABS.includes(rawHash as ActiveTab)) {
        setActiveTabState(rawHash as ActiveTab);
        try {
          localStorage.setItem('ayandeh_active_tab', rawHash);
          localStorage.setItem('ayandeh_active_menu', rawHash);
        } catch {}
      }
    };

    window.addEventListener('hashchange', handleHashChange);
    window.addEventListener('popstate', handleHashChange);

    // تثبیت اولیه آدرس هش در نوار آدرس مرورگر (همیشه هم‌راستا با تب فعلی)
    const initial = getInitialActiveTab();
    if (initial && typeof window !== 'undefined') {
      try {
        localStorage.setItem('ayandeh_active_tab', initial);
        localStorage.setItem('ayandeh_active_menu', initial);
        if (window.location.hash !== `#${initial}`) {
          window.history.replaceState(null, '', `#${initial}`);
        }
      } catch {}
    }

    return () => {
      window.removeEventListener('hashchange', handleHashChange);
      window.removeEventListener('popstate', handleHashChange);
    };
  }, []);

  // به‌روزرسانی عنوان برگه مرورگر متناسب با هر منو
  useEffect(() => {
    const meta = TAB_META[activeTab];
    if (meta && typeof document !== 'undefined') {
      document.title = `${meta.title} | ${companyName}`;
    }
  }, [activeTab, companyName]);

  // اعلان‌های توست
  const [toastMessage, setToastMessage] = useState<string | null>(null);
  const showToast = (msg: string) => {
    setToastMessage(msg);
    setTimeout(() => {
      setToastMessage(null);
    }, 4000);
  };

  // ۲. مدیریت نشست کاربری و احراز هویت با Custom Hook
  const {
    user,
    isAuthLoading,
    sessionCheckError,
    retrySessionValidation,
    impersonatedUser,
    currentAppUser,
    handleLogout,
    handleSwitchUser,
    handleResetImpersonation,
  } = useAuthManager({
    onShowToast: showToast,
  });

  // هر ورود واقعی (بعد از خروج/انقضای نشست یا تغییر کاربر) از داشبورد شروع می‌شود؛
  // بازیابی نشست هنگام رفرش جزو «ورود» نیست تا F5 در همان صفحه بماند.
  const lastAuthUserId = useRef<string | null>(null);
  const authRestoredOnce = useRef(false);
  useEffect(() => {
    const uid = currentAppUser?.id ?? null;
    if (uid) {
      if (!authRestoredOnce.current) {
        authRestoredOnce.current = true; // اولین احراز هویت پس از بارگذاری = بازیابی نشست
      } else if (lastAuthUserId.current !== uid) {
        let deepLinked = false;
        try {
          const params = new URLSearchParams(window.location.search);
          const queryTab = params.get('tab') || params.get('view') || params.get('menu') || '';
          deepLinked = VALID_TABS.includes(queryTab as ActiveTab);
        } catch {}
        if (!deepLinked) setActiveTab('dashboard');
      }
    }
    lastAuthUserId.current = uid;
  }, [currentAppUser]);

  // A restored session can still be password-only (AAL1) after MFA enrolment in
  // another tab; block the app until a code upgrades it to AAL2.
  useEffect(() => {
    let alive = true;
    if (!currentAppUser) {
      setMfaGateFactorId(null);
      return () => { alive = false; };
    }
    void (async () => {
      try {
        const assurance = await getAssuranceState();
        if (!alive) return;
        if (!stepUpRequired(assurance)) {
          setMfaGateFactorId(null);
          return;
        }
        const factors = await listTotpFactors();
        if (alive && factors.length) setMfaGateFactorId(factors[0].id);
      } catch {
        /* the API guard still rejects AAL1 admin calls if this check fails */
      }
    })();
    return () => { alive = false; };
  }, [currentAppUser?.id]);


  // ۱. مدیریت داده‌های مالی با Custom Hook
  const {
    fiscalYears,
    selectedYear,
    setSelectedYear,
    transactions,
    employees,
    salaryMatrix,
    members,
    loans,
    users,
    bankAccounts,
    vatInvoices,
    serviceTariffs,
    customCategories,
    companyLogo,
    handleSaveCompanyLogo,
    handleSaveTransactions,
    handleSaveTransaction,
    handleDeleteTransaction,
    handleClearDemoTransactions,
    handleSaveEmployee,
    handleDeleteEmployee,
    handleUpdateSalaryCell,
    handleAddSalaryExpenseTransaction,
    handleAddMemberPayoutTransaction,
    handleSaveMember,
    handleDeleteMember,
    handleSaveLoan,
    handleDeleteLoan,
    handlePayLoanInstallment,
    handleAddBankAccount,
    handleUpdateBankAccount,
    handleDeleteBankAccount,
    handleAddFiscalYear,
    handleUpdateFiscalYear,
    handleDeleteFiscalYear,
    handleCloseFiscalYear,
    handleReopenFiscalYear,
    handleAddUser,
    handleUpdateUser,
    handleDeleteUser,
    handleChangePassword,
    handleSaveVatInvoice,
    handleDeleteVatInvoice,
    handleSyncVatInvoiceToTransactions,
    handleSaveServiceTariff,
    handleAddCustomCategory,
    handleUpdateCustomCategory,
    handleDeleteCustomCategory,
    handleAddSubCategory,
    handleUpdateSubCategory,
    handleDeleteSubCategory,
    handleResetCategoriesToDefaults,
    handleReconcileCategoriesWithSystemDefaults,
    handleRestoreData,
    handleResetToDefaults,
    handlePurge1404,
    handleMigrateToCloud,
    handlePushAllDataToServer,
    handlePullAllDataFromServer,
    isCloudLoading,
    isCloudConnected,
    cloudError,
    syncLogs,
    isLoadingSyncLogs,
    fetchSyncLogs,
    handleClearSyncLogs,
    handleLogSyncEvent,
  } = useFinancialData({
    currencyMode,
    onShowToast: showToast,
    currentUser: currentAppUser,
  });

  // ارسال هویت کاربر فعال به سرور برای ثبت در لاگ تاریخچه تغییرات
  useEffect(() => {
    setCurrentUserContext(currentAppUser);
  }, [currentAppUser]);

  // پیش‌بارگذاری مودال پرکاربرد تراکنش در اوقات بیکاری: باز شدن گفتگو لحظه‌ای می‌شود.
  useEffect(() => {
    const warm = () => { void import('./components/TransactionModal'); };
    const ric = window.requestIdleCallback || ((cb: () => void) => window.setTimeout(cb, 1500));
    const cic = window.cancelIdleCallback || ((id: number) => window.clearTimeout(id));
    const id = ric(() => warm());
    return () => cic(id);
  }, []);


  // مدیریت وضعیت مودال‌ها
  const [isTxModalOpen, setIsTxModalOpen] = useState(false);
  const [editingTx, setEditingTx] = useState<FinancialTransaction | null>(null);
  const [newTxDefaults, setNewTxDefaults] = useState<{ type: TransactionType; category?: string } | null>(null);
  const openNewTransaction = (defaults: { type: TransactionType; category?: string } | null = null) => {
    setEditingTx(null);
    setNewTxDefaults(defaults);
    setIsTxModalOpen(true);
  };
  const [isBackupModalOpen, setIsBackupModalOpen] = useState(false);
  const [isExportModalOpen, setIsExportModalOpen] = useState(false);
  const [isChangePasswordOpen, setIsChangePasswordOpen] = useState(false);
  const [isMfaSettingsOpen, setIsMfaSettingsOpen] = useState(false);
  const [mfaGateFactorId, setMfaGateFactorId] = useState<string | null>(null);

  // یادآور دوره‌ای بک‌آپ
  useEffect(()=>{updateDocumentFavicon(currentAppUser ? companyLogo : null);},[currentAppUser,companyLogo]);
  const [showBackupReminder, setShowBackupReminder] = useState<boolean>(() => {
    try {
      const dismissedUntil = localStorage.getItem('ayandeh_backup_reminder_dismissed');
      if (dismissedUntil && Date.now() < parseInt(dismissedUntil, 10)) {
        return false;
      }
      const lastBackup = localStorage.getItem('ayandeh_last_backup_date');
      if (!lastBackup) return true;
      const days = (Date.now() - new Date(lastBackup).getTime()) / (1000 * 60 * 60 * 24);
      return days >= 3;
    } catch {
      return false;
    }
  });

  const dismissBackupReminder = (hours = 48) => {
    setShowBackupReminder(false);
    try {
      localStorage.setItem('ayandeh_backup_reminder_dismissed', (Date.now() + hours * 60 * 60 * 1000).toString());
    } catch {}
  };

  const handleQuickBackupDownload = () => { setIsBackupModalOpen(true); };

  // بررسی وضعیت لودینگ نشست
  if (isAuthLoading) {
    return (
      <div className="min-h-screen bg-slate-900 flex flex-col items-center justify-center text-white" dir="rtl">
        <div className="flex flex-col items-center gap-4">
          <div className="w-14 h-14 rounded-2xl bg-blue-600 text-white flex items-center justify-center shadow-xl shadow-blue-500/20 border border-blue-400/30">
            <Building2 className="w-7 h-7 animate-pulse" />
          </div>
          <div className="flex items-center gap-2 text-slate-300 text-sm font-medium">
            <Loader2 className="w-4 h-4 animate-spin text-blue-400" />
            <span>در حال بررسی نشست کاربری...</span>
          </div>
        </div>
      </div>
    );
  }

  // احراز هویت اولیه
  if (!user || !currentAppUser) {
    return (
      <>
      {sessionCheckError && <div className="bg-amber-100 text-amber-900 p-4 text-sm" dir="rtl" role="alert">
        {sessionCheckError} <button type="button" onClick={retrySessionValidation} className="underline font-bold">تلاش مجدد بررسی نشست</button>
      </div>}
      <AuthScreen 
        users={users}
        onRegisterUser={handleAddUser}
        onAuthSuccess={() => {
          showToast('ورود با موفقیت انجام شد.');
        }} 
      />
      </>
    );
  }

  if (mfaGateFactorId) {
    return (
      <MfaChallengeScreen
        factorId={mfaGateFactorId}
        email={user?.email}
        onVerified={() => window.location.reload()}
        onCancel={() => {
          setMfaGateFactorId(null);
          void handleLogout();
        }}
      />
    );
  }

  return (
    <>
    {sessionCheckError && <div className="bg-amber-100 text-amber-900 px-4 py-3 text-sm" dir="rtl" role="alert">
      {sessionCheckError}
      <button type="button" onClick={retrySessionValidation} className="underline font-bold mx-3">تلاش مجدد بررسی نشست</button>
      <button type="button" onClick={handleLogout} className="underline">خروج از این دستگاه</button>
    </div>}
    <div inert={Boolean(sessionCheckError)} className="min-h-screen bg-slate-50 text-slate-900 flex flex-col md:flex-row overflow-x-clip selection:bg-blue-100 selection:text-blue-900 font-sans" dir="rtl" id="main-app">
      
      {/* منوی کناری (Sidebar) */}
      <Sidebar
        companyName={companyName}
        activeTab={activeTab}
        setActiveTab={setActiveTab}
        selectedYear={selectedYear}
        setSelectedYear={setSelectedYear}
        currencyMode={currencyMode}
        setCurrencyMode={setCurrencyMode}
        onOpenNewTransaction={() => openNewTransaction()}
        onExportExcel={() => setIsExportModalOpen(true)}
        onOpenBackupModal={() => setIsBackupModalOpen(true)}
        userEmail={user.email}
        onLogout={handleLogout}
        onOpenChangePassword={() => setIsChangePasswordOpen(true)}
        onOpenMfaSettings={() => setIsMfaSettingsOpen(true)}
        fiscalYears={fiscalYears}
        currentUser={currentAppUser}
        companyLogo={companyLogo}
        onSaveCompanyLogo={handleSaveCompanyLogo}
      />

      {/* ستون اصلی محتوا */}
      <div className="flex-1 flex flex-col min-w-0 min-h-screen">

        
        {/* یادآوری پشتیبان‌گیری به نوار همگام‌سازی منتقل شد تا بالای صفحه فقط یک نوار وضعیت باشد */}

        {/* نوار بنر تست هویت کاربر آزمایشی (Impersonation) */}
        {impersonatedUser && (
          <div className="bg-amber-500 text-slate-900 px-4 py-2 text-xs font-bold flex items-center justify-between shadow-xs z-30">
            <div className="flex items-center gap-2">
              <span className="w-2 h-2 rounded-full bg-slate-900 animate-ping"></span>
              <span>در حال مشاهده سامانه با هویت آزمایشی: <strong>{impersonatedUser.fullName}</strong> ({impersonatedUser.roleTitle})</span>
            </div>
            <button
              onClick={handleResetImpersonation}
              className="px-2.5 py-1 bg-slate-900 text-white hover:bg-black rounded-lg text-[11px] font-medium transition-colors cursor-pointer"
            >
              بازگشت به حساب کاربری اصلی
            </button>
          </div>
        )}

        {/* نوار وضعیت اتصال ابری و مهاجرت داده */}
        {isCloudLoading && (
          <div className="bg-gradient-to-r from-blue-900 via-sky-900 to-blue-900 text-white px-4 py-2.5 text-xs flex items-center justify-center gap-2.5 shadow-md border-b border-sky-700/50 z-20">
            <Cloud className="w-4 h-4 text-sky-300 animate-pulse" />
            <span className="font-medium">در حال بارگذاری داده‌ها از دیتابیس ابری...</span>
            <Loader2 className="w-3.5 h-3.5 animate-spin text-sky-300" />
          </div>
        )}

        {/* نوار وضعیت خطا در صورت عدم دسترسی به API */}
        {!isCloudConnected && !isCloudLoading && (
          <div className="bg-rose-950/90 border-b border-rose-800 text-rose-200 px-3 sm:px-4 py-2.5 text-xs flex flex-col sm:flex-row sm:items-center justify-between gap-2 z-20" role="alert">
            <div className="flex items-center gap-2">
              <CloudOff className="w-4 h-4 text-rose-400 shrink-0" />
              <div>
                <span className="font-bold text-white">خطا در برقراری ارتباط با API مالی: </span>
                <span>{cloudError || 'دسترسی به سرور داده‌های مالی برقرار نیست. مقادیر موجودی جهت جلوگیری از خطای محاسباتی صفر نشان داده نمی‌شوند.'}</span>
              </div>
            </div>
            <button
              onClick={() => handlePullAllDataFromServer()}
              className="px-2.5 py-1 bg-rose-600 hover:bg-rose-500 text-white rounded-lg text-xs font-bold transition shrink-0 cursor-pointer self-start sm:self-auto"
            >
              تلاش مجدد اتصال
            </button>
          </div>
        )}

        {/* نوار وضعیت و ابزار همگام‌سازی (تنها نوار بالای صفحه) */}
        <div className="bg-slate-900 border-b border-slate-800 text-white px-3 sm:px-4 py-2 text-xs flex flex-col sm:flex-row sm:items-center justify-between gap-2 z-20">
          <div className="flex items-center gap-2 flex-wrap">
            <span className={`w-2.5 h-2.5 rounded-full shrink-0 ${isCloudConnected ? 'bg-emerald-400 animate-pulse' : 'bg-rose-500'}`}></span>
            <span className="font-bold text-slate-200 text-xs">
              {isCloudConnected ? 'همگام‌سازی متمرکز فعال است' : 'ارتباط با سرور متمرکز قطع است'}
            </span>
            <span className="text-[11px] text-slate-400 hidden lg:inline">
              {isCloudConnected ? '(تغییرات شما به صورت خودکار با دیتابیس همگام می‌شود)' : '(امکان بارگذاری اطلاعات از API وجود ندارد)'}
            </span>
            <span className="text-[11px] text-amber-300/80 hidden 2xl:inline">
              • داده‌های مالی روی سرور ذخیره می‌شوند؛ پشتیبان مستقل را خارج از سامانه نگه دارید.
            </span>
          </div>

          <div className="flex items-center gap-1.5 sm:gap-2 w-full sm:w-auto justify-end">
            <button
              onClick={async () => {
                const res = await handlePushAllDataToServer();
                if (res.success) {
                  showToast('✅ اطلاعات این مرورگر به سرور فرستاده شد. در گوشی دکمه «دریافت از سرور» یا رفرش را بزنید.');
                }
              }}
              className="flex-1 sm:flex-initial inline-flex items-center justify-center gap-1.5 px-2.5 sm:px-3 py-1.5 bg-blue-600 hover:bg-blue-500 text-white rounded-lg text-xs font-bold transition shadow-xs cursor-pointer active:scale-95"
              title="ارسال کلیه اطلاعات این دستگاه به سرور برای دریافت در گوشی"
            >
              <CloudUpload className="w-3.5 h-3.5 shrink-0" />
              <span>ارسال به سرور</span>
            </button>

            <button
              onClick={async () => {
                await handlePullAllDataFromServer();
              }}
              className="flex-1 sm:flex-initial inline-flex items-center justify-center gap-1.5 px-2.5 sm:px-3 py-1.5 bg-slate-800 hover:bg-slate-700 text-slate-200 border border-slate-700 rounded-lg text-xs font-medium transition cursor-pointer active:scale-95"
              title="دریافت آخرین اطلاعات از سرور متمرکز (همگام‌سازی با لپ‌تاپ)"
            >
              <Cloud className="w-3.5 h-3.5 text-sky-400 shrink-0" />
              <span>دریافت از سرور</span>
            </button>

            <button
              onClick={() => {
                setActiveTab('users');
                fetchSyncLogs();
              }}
              className="flex-1 sm:flex-initial inline-flex items-center justify-center gap-1.5 px-2.5 sm:px-3 py-1.5 bg-slate-800 hover:bg-slate-700 text-slate-200 border border-slate-700 rounded-lg text-xs font-medium transition cursor-pointer active:scale-95"
              title="مشاهده تاریخچه ارسال/دریافت‌ها و وضعیت همگام‌سازی سرور"
            >
              <History className="w-3.5 h-3.5 text-amber-400 shrink-0" />
              <span>تاریخچه تغییرات</span>
            </button>
          </div>
        </div>


        {/* هدر بالای صفحه */}
        <TopHeader
          companyName={companyName}
          activeTab={activeTab}
          selectedYear={selectedYear}
          currencyMode={currencyMode}
          setCurrencyMode={setCurrencyMode}
          setSelectedYear={setSelectedYear}
          onOpenNewTransaction={() => openNewTransaction()}
          onExportExcel={() => setIsExportModalOpen(true)}
          onOpenBackupModal={() => setIsBackupModalOpen(true)}
          onOpenMenuReorder={() => window.dispatchEvent(new Event('ayandeh_open_menu_reorder'))}
          userEmail={user.email}
          onLogout={handleLogout}
          onOpenChangePassword={() => setIsChangePasswordOpen(true)}
        onOpenMfaSettings={() => setIsMfaSettingsOpen(true)}
          fiscalYears={fiscalYears}
          currentUser={currentAppUser}
        />

        {/* نوار یادآوری دانلود پشتیبان دوره‌ای */}
        {showBackupReminder && (
          <div className="bg-gradient-to-r from-slate-900 via-indigo-950 to-slate-900 text-white px-4 py-3 text-xs flex flex-col sm:flex-row items-center justify-between gap-3 shadow-md border-b border-indigo-800/60 z-20">
            <div className="flex items-center gap-2.5">
              <div className="w-8 h-8 rounded-xl bg-indigo-600/90 flex items-center justify-center shrink-0 shadow-xs">
                <DatabaseBackup className="w-4 h-4 text-white" />
              </div>
              <div>
                <p className="font-bold text-white text-xs flex items-center gap-1.5">
                  <span>یادآوری تهیه نسخه پشتیبان دوره‌ای (سال ۱۴۰۵)</span>
                  <span className="text-[10px] bg-indigo-500/30 text-indigo-300 px-2 py-0.5 rounded-full border border-indigo-400/20">توصیه امنیتی</span>
                </p>
                <p className="text-[11px] text-slate-300 mt-0.5">
                  تغییر دستگاه یا پاک‌کردن کش، داده‌های سرور را حذف نمی‌کند؛ برای بازیابی در حوادث، پشتیبان مستقل دانلود و امن نگهداری کنید.
                </p>
              </div>
            </div>
            <div className="flex items-center gap-2 shrink-0 w-full sm:w-auto justify-end">
              <button
                onClick={handleQuickBackupDownload}
                className="px-3 py-1.5 bg-emerald-600 hover:bg-emerald-500 text-white font-bold rounded-lg text-xs flex items-center gap-1.5 transition-colors shadow-xs cursor-pointer"
                title="دانلود فایل پشتیبان با نام و تاریخ روز"
              >
                <Download className="w-3.5 h-3.5" />
                <span>دانلود سریع پشتیبان</span>
              </button>
              <button
                onClick={() => {
                  setShowBackupReminder(false);
                  setIsBackupModalOpen(true);
                }}
                className="px-2.5 py-1.5 bg-white/10 hover:bg-white/20 text-indigo-100 rounded-lg text-xs font-medium transition-colors cursor-pointer"
              >
                مرکز پشتیبان
              </button>
              <button
                onClick={() => dismissBackupReminder(48)}
                className="p-1.5 text-slate-400 hover:text-white rounded-lg transition-colors cursor-pointer"
                title="بستن یادآوری برای دو روز"
                aria-label="بستن یادآوری"
              >
                <X className="w-4 h-4" />
              </button>
            </div>
          </div>
        )}

        {/* ناحیه محتوای تب‌ها */}
        <main className="flex-1 p-3 sm:p-6 lg:p-8 pb-28 md:pb-8 flex flex-col gap-5 sm:gap-6 overflow-y-auto">
          <Suspense fallback={<div className="flex items-center justify-center p-12 text-slate-400"><Loader2 className="w-8 h-8 animate-spin" /></div>}>

          {activeTab === 'dashboard' && (
            <DashboardView
              employees={employees}
              salaryMatrix={salaryMatrix}
              transactions={transactions}
              selectedYear={selectedYear}
              currencyMode={currencyMode}
              loans={loans}
              onOpenNewTransaction={() => openNewTransaction()}
              onNavigateToSalaryMatrix={() => setActiveTab('salary-matrix')}
              companyName={companyName}
              onShowToast={showToast}
              isCloudConnected={isCloudConnected}
              cloudError={cloudError}
            />
          )}

          {activeTab === 'transactions' && (
            <TransactionsView
              transactions={transactions}
              selectedYear={selectedYear}
              currencyMode={currencyMode}
              onOpenNewTransaction={() => openNewTransaction()}
              onEditTransaction={(tx) => {
                setEditingTx(tx);
                setIsTxModalOpen(true);
              }}
              onDeleteTransaction={handleDeleteTransaction}
              companyName={companyName}
              onShowToast={showToast}
              currentUser={currentAppUser}
              users={users}
              customCategories={customCategories}
            />
          )}

          {activeTab === 'custodial' && (
            <CustodialFundsView
              transactions={transactions}
              selectedYear={selectedYear}
              currencyMode={currencyMode}
              customCategories={customCategories}
              canCreate={currentAppUser?.permissions.canCreateTransactions ?? true}
              canEdit={currentAppUser?.permissions.canEditTransactions ?? true}
              onOpenNewTransaction={(defaults) => openNewTransaction(defaults ?? null)}
              onEditTransaction={(tx) => {
                setEditingTx(tx);
                setIsTxModalOpen(true);
              }}
            />
          )}

          {activeTab === 'salary-matrix' && (
            <SalaryMatrixView
              employees={employees}
              salaryMatrix={salaryMatrix}
              members={members}
              transactions={transactions}
              selectedYear={selectedYear}
              currencyMode={currencyMode}
              onSaveTransaction={handleSaveTransaction}
              onSaveTransactions={handleSaveTransactions}
              onEditTransaction={(tx) => {
                setEditingTx(tx);
                setIsTxModalOpen(true);
              }}
              onUpdateSalaryCell={handleUpdateSalaryCell}
              onAddSalaryExpenseTransaction={handleAddSalaryExpenseTransaction}
              onAddMemberPayoutTransaction={handleAddMemberPayoutTransaction}
              onDeleteTransaction={handleDeleteTransaction}
              onNavigateToEmployees={() => setActiveTab('employees')}
              onNavigateToMembers={() => setActiveTab('members')}
              companyName={companyName}
              onShowToast={showToast}
              canEdit={currentAppUser.permissions.canManageSalaryMatrix}
              canExport={currentAppUser.permissions.canExportExcel}
              currentUser={currentAppUser}
            />
          )}

          {activeTab === 'bank-accounts' && (
            <BankAccountsView
              bankAccounts={bankAccounts}
              onAddAccount={handleAddBankAccount}
              onUpdateAccount={handleUpdateBankAccount}
              onDeleteAccount={handleDeleteBankAccount}
              currencyMode={currencyMode}
              currentUser={currentAppUser}
              onShowToast={showToast}
              isCloudConnected={isCloudConnected}
              cloudError={cloudError}
            />
          )}

          {activeTab === 'vat-reports' && (
            <VatReportsView
              invoices={vatInvoices}
              serviceTariffs={serviceTariffs}
              selectedYear={selectedYear}
              currencyMode={currencyMode}
              companyName={companyName}
              onSaveInvoice={handleSaveVatInvoice}
              onDeleteInvoice={handleDeleteVatInvoice}
              onSyncInvoiceToTransactions={handleSyncVatInvoiceToTransactions}
              onSaveServiceTariff={handleSaveServiceTariff}
              onShowToast={showToast}
              currentUser={currentAppUser}
            />
          )}


          {activeTab === 'ai-assistant' && (
            <AiAssistantView
              transactions={transactions}
              employees={employees}
              salaryMatrix={salaryMatrix}
              members={members}
              loans={loans}
              bankAccounts={bankAccounts}
              fiscalYears={fiscalYears}
              selectedYear={selectedYear}
              currencyMode={currencyMode}
              companyName={companyName}
              vatInvoices={vatInvoices}
              serviceTariffs={serviceTariffs}
              currentUser={currentAppUser}
              onShowToast={showToast}
            />
          )}

          {activeTab === 'employees' && (
            <EmployeesView
              employees={employees}
              salaryMatrix={salaryMatrix}
              transactions={transactions}
              selectedYear={selectedYear}
              currencyMode={currencyMode}
              onSaveEmployee={handleSaveEmployee}
              onDeleteEmployee={handleDeleteEmployee}
              companyName={companyName}
              onShowToast={showToast}
              canEdit={currentAppUser.permissions.canManageEmployees}
              canExport={currentAppUser.permissions.canExportExcel}
            />
          )}

          {activeTab === 'members' && (
            <MembersView
              members={members}
              transactions={transactions}
              selectedYear={selectedYear}
              currencyMode={currencyMode}
              onSaveMember={handleSaveMember}
              onDeleteMember={handleDeleteMember}
              onAddMemberPayoutTransaction={handleAddMemberPayoutTransaction}
              companyName={companyName}
              onShowToast={showToast}
              canEdit={currentAppUser.permissions.canManageMembers}
              canExport={currentAppUser.permissions.canExportExcel}
            />
          )}

          {activeTab === 'loans' && (
            <LoansView
              loans={loans}
              transactions={transactions}
              selectedYear={selectedYear}
              currencyMode={currencyMode}
              onSaveLoan={handleSaveLoan}
              onDeleteLoan={handleDeleteLoan}
              onPayInstallment={handlePayLoanInstallment}
              companyName={companyName}
              onShowToast={showToast}
              canEdit={currentAppUser.permissions.canManageLoans}
              canExport={currentAppUser.permissions.canExportExcel}
            />
          )}

          {activeTab === 'fiscal-years' && (
            <FiscalYearsView
              fiscalYears={fiscalYears}
              selectedYear={selectedYear}
              setSelectedYear={setSelectedYear}
              onAddFiscalYear={handleAddFiscalYear}
              onUpdateFiscalYear={handleUpdateFiscalYear}
              onDeleteFiscalYear={handleDeleteFiscalYear}
              onCloseFiscalYear={handleCloseFiscalYear}
              onReopenFiscalYear={handleReopenFiscalYear}
              transactions={transactions}
              currencyMode={currencyMode}
              companyName={companyName}
              employees={employees}
              salaryMatrix={salaryMatrix}
              members={members}
              loans={loans}
              onShowToast={showToast}
              canManage={currentAppUser.permissions.canManageFiscalYears}
            />
          )}

          {activeTab === 'users' && (
            <>
              {currentAppUser.permissions.canManageUsers && (
                <UserAccessManagement
                  users={users}
                  currentAppUser={currentAppUser}
                  onShowToast={showToast}
                />
              )}
              <UsersView
                users={users}
                currentUser={currentAppUser}
                syncLogs={syncLogs}
                isLoadingSyncLogs={isLoadingSyncLogs}
                onRefreshSyncLogs={fetchSyncLogs}
                onClearSyncLogs={handleClearSyncLogs}
                onTriggerPush={handlePushAllDataToServer}
                onTriggerPull={handlePullAllDataFromServer}
                isCloudConnected={isCloudConnected}
                onAddUser={handleAddUser}
                onUpdateUser={handleUpdateUser}
                onDeleteUser={handleDeleteUser}
                onSwitchUser={handleSwitchUser}
                onShowToast={showToast}
              />
            </>
          )}


          {activeTab === 'journal' && (
            <JournalView
              transactions={transactions}
              selectedYear={selectedYear}
              currencyMode={currencyMode}
              onShowToast={showToast}
            />
          )}

          {activeTab === 'general-ledger' && (
            <GeneralLedgerView
              transactions={transactions}
              selectedYear={selectedYear}
              currencyMode={currencyMode}
              onShowToast={showToast}
              onNavigateToJournal={() => setActiveTab('journal')}
            />
          )}

          </Suspense>
        </main>
      </div>

      {/* ناوبری پایین صفحه برای موبایل */}
      <MobileBottomNav
        activeTab={activeTab}
        setActiveTab={setActiveTab}
        onOpenNewTransaction={() => openNewTransaction()}
        onOpenBackupModal={() => setIsBackupModalOpen(true)}
      />

      {/* مودال ثبت و ویرایش تراکنش */}
      {isTxModalOpen && (
        <Suspense fallback={null}>
          <TransactionModal
            key={editingTx ? editingTx.id : `new-tx-${newTxDefaults?.category || 'open'}`}
            isOpen={isTxModalOpen}
            onClose={() => {
              setIsTxModalOpen(false);
              setEditingTx(null);
              setNewTxDefaults(null);
            }}
            initialType={newTxDefaults?.type}
            initialCategory={newTxDefaults?.category}
            onSave={handleSaveTransaction}
            editingTransaction={editingTx}
            selectedYear={selectedYear}
            currencyMode={currencyMode}
            employees={employees}
            members={members}
            loans={loans}
            currentUser={currentAppUser}
            transactions={transactions}
            onEditTransaction={(tx) => {
              setEditingTx(tx);
              setIsTxModalOpen(true);
            }}
            customCategories={customCategories}
            onAddCategory={handleAddCustomCategory}
            onUpdateCategory={handleUpdateCustomCategory}
            onDeleteCategory={handleDeleteCustomCategory}
            onAddSubCategory={handleAddSubCategory}
            onUpdateSubCategory={handleUpdateSubCategory}
            onDeleteSubCategory={handleDeleteSubCategory}
            onResetCategoriesToDefaults={handleResetCategoriesToDefaults}
            onReconcileCategoriesWithSystemDefaults={handleReconcileCategoriesWithSystemDefaults}
          />
        </Suspense>
      )}

      {/* مودال پشتیبان‌گیری و بازیابی */}
      {isBackupModalOpen && (
        <Suspense fallback={null}>
          <BackupModal
            isOpen={isBackupModalOpen}
            onClose={() => setIsBackupModalOpen(false)}
            transactions={transactions}
            employees={employees}
            salaryMatrix={salaryMatrix}
            members={members}
            loans={loans}
            companyName={companyName}
            selectedYear={selectedYear}
            fiscalYears={fiscalYears}
            users={users}
            bankAccounts={bankAccounts}
            vatInvoices={vatInvoices}
            serviceTariffs={serviceTariffs}
            customCategories={customCategories}
            onRestoreData={handleRestoreData}
            onResetToDefaults={handleResetToDefaults}
            onReconcileCategories={handleReconcileCategoriesWithSystemDefaults}
            onPurge1404={handlePurge1404}
            onClearDemoTransactions={handleClearDemoTransactions}
            onShowToast={showToast}
          />
        </Suspense>
      )}

      {/* مودال خروجی اکسل */}
      {isExportModalOpen && (
        <Suspense fallback={null}>
          <ExportExcelModal
            isOpen={isExportModalOpen}
            onClose={() => setIsExportModalOpen(false)}
            companyName={companyName}
            selectedYear={selectedYear}
            fiscalYears={fiscalYears}
            transactions={transactions}
            employees={employees}
            salaryMatrix={salaryMatrix}
            members={members}
            loans={loans}
            onShowToast={showToast}
          />
        </Suspense>
      )}

      {/* مودال احراز دو مرحله‌ای */}
      {isMfaSettingsOpen && (
        <Suspense fallback={null}>
          <MfaSettingsModal
            isOpen={isMfaSettingsOpen}
            onClose={() => setIsMfaSettingsOpen(false)}
            onShowToast={showToast}
          />
        </Suspense>
      )}

      {/* مودال تغییر کلمه عبور */}
      {isChangePasswordOpen && (
        <Suspense fallback={null}>
          <ChangePasswordModal
            isOpen={isChangePasswordOpen}
            onClose={() => setIsChangePasswordOpen(false)}
            currentUser={currentAppUser}
            onSavePassword={async (newPwd, currentPwd) => {
              await handleChangePassword(currentAppUser.id, newPwd, currentPwd);
            }}
          />
        </Suspense>
      )}

      {/* اعلان‌های Toast */}
      {toastMessage && (
        <div className="fixed bottom-16 sm:bottom-6 left-6 z-50 animate-in fade-in slide-in-from-bottom-5">
          <div className="bg-slate-900 text-white px-4 py-3 rounded-2xl shadow-2xl flex items-center gap-2.5 text-xs font-medium border border-slate-700">
            <span className="w-2 h-2 rounded-full bg-emerald-400"></span>
            <span>{toastMessage}</span>
          </div>
        </div>
      )}

    </div>
    </>
  );
}
