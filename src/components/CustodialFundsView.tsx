import React, { useMemo } from 'react';
import {
  ArrowDownLeft,
  ArrowUpRight,
  Wallet,
  Users2,
  Info,
  Plus,
  Pencil,
  HandCoins,
  BadgeDollarSign,
  ReceiptText,
} from 'lucide-react';
import {
  CurrencyMode,
  FinancialTransaction,
  CustomCategoryDefinition,
  TransactionType,
} from '../types';
import {
  PERSIAN_MONTHS,
  formatCurrency,
  toPersianDigits,
  getCategoryDefinition,
  getSubCategoryLabel,
} from '../utils/formatters';
import { isPassThroughTransaction } from '../utils/financialMetrics';

interface CustodialFundsViewProps {
  transactions: FinancialTransaction[];
  selectedYear: number;
  currencyMode: CurrencyMode;
  customCategories?: CustomCategoryDefinition[];
  canCreate?: boolean;
  canEdit?: boolean;
  onOpenNewTransaction?: (defaults?: { type: TransactionType; category?: string }) => void;
  onEditTransaction?: (tx: FinancialTransaction) => void;
}

interface PartyBalance {
  name: string;
  received: number;
  paid: number;
  balance: number;
  count: number;
}

const NO_PARTY = 'بدون طرف حساب';

export const CustodialFundsView: React.FC<CustodialFundsViewProps> = ({
  transactions,
  selectedYear,
  currencyMode,
  customCategories = [],
  canCreate = true,
  canEdit = true,
  onOpenNewTransaction,
  onEditTransaction,
}) => {
  const rows = useMemo(
    () =>
      transactions
        .filter((t) => t.year === selectedYear && isPassThroughTransaction(t))
        .sort((a, b) =>
          b.month === a.month ? b.day - a.day : b.month - a.month,
        ),
    [transactions, selectedYear],
  );

  const totals = useMemo(() => {
    let received = 0;
    let paid = 0;
    for (const t of rows) {
      if (t.type === 'income') received += t.amount;
      else paid += t.amount;
    }
    return { received, paid, held: received - paid };
  }, [rows]);

  const parties = useMemo<PartyBalance[]>(() => {
    const map = new Map<string, PartyBalance>();
    for (const t of rows) {
      const name = (t.recipientOrPayer || '').trim() || NO_PARTY;
      const current =
        map.get(name) || { name, received: 0, paid: 0, balance: 0, count: 0 };
      if (t.type === 'income') current.received += t.amount;
      else current.paid += t.amount;
      current.count += 1;
      current.balance = current.received - current.paid;
      map.set(name, current);
    }
    return Array.from(map.values()).sort(
      (a, b) => Math.abs(b.balance) - Math.abs(a.balance),
    );
  }, [rows]);

  const quickActions: Array<{
    label: string;
    type: TransactionType;
    category: string;
    icon: React.ReactNode;
    className: string;
  }> = [
    {
      label: 'ثبت دریافت امانی',
      type: 'income',
      category: 'custodial_receipt',
      icon: <ArrowDownLeft className="w-4 h-4" />,
      className: 'bg-emerald-600 hover:bg-emerald-700 text-white',
    },
    {
      label: 'ثبت تسویه امانی',
      type: 'expense',
      category: 'custodial_settlement',
      icon: <ArrowUpRight className="w-4 h-4" />,
      className: 'bg-teal-600 hover:bg-teal-700 text-white',
    },
    {
      label: 'وام به پرسنل',
      type: 'expense',
      category: 'staff_loan_grant',
      icon: <HandCoins className="w-4 h-4" />,
      className: 'bg-cyan-600 hover:bg-cyan-700 text-white',
    },
    {
      label: 'بازپرداخت وام',
      type: 'income',
      category: 'staff_loan_repayment',
      icon: <BadgeDollarSign className="w-4 h-4" />,
      className: 'bg-cyan-50 hover:bg-cyan-100 text-cyan-800 border border-cyan-200',
    },
  ];

  return (
    <div className="space-y-5" id="custodial-funds-view">
      {/* Intro */}
      <div className="bg-gradient-to-l from-teal-50 via-white to-white border border-teal-200 rounded-2xl p-5 flex flex-col gap-3">
        <div className="flex items-start gap-3">
          <div className="p-2.5 bg-teal-100 text-teal-700 rounded-xl shrink-0">
            <Wallet className="w-5 h-5" />
          </div>
          <div>
            <h2 className="font-bold text-slate-900 text-base">
              وجوه امانی و تسویه‌ها
            </h2>
            <p className="text-xs text-slate-600 mt-1 leading-relaxed">
              پولی که به حساب شرکت وارد یا از آن خارج می‌شود ولی مال ما نیست:
              بیعانه و مشاوره بیماران، تسویه پزشکان، ارزش افزوده فصلی و وام پرسنل.
              این اسناد در مانده بانک و گردش نقدی ثبت می‌شوند، ولی در سرجمع درآمد،
              هزینه و سود محاسبه نمی‌شوند.
            </p>
          </div>
        </div>
        {canCreate && onOpenNewTransaction && (
          <div className="grid grid-cols-2 lg:grid-cols-4 gap-2">
            {quickActions.map((action) => (
              <button
                key={action.category}
                type="button"
                onClick={() =>
                  onOpenNewTransaction({
                    type: action.type,
                    category: action.category,
                  })
                }
                className={`flex items-center justify-center gap-1.5 px-3 py-2 rounded-xl text-xs font-bold shadow-2xs transition-colors cursor-pointer ${action.className}`}
              >
                {action.icon}
                <span>{action.label}</span>
              </button>
            ))}
          </div>
        )}
      </div>

      {/* KPI cards */}
      <div className="grid grid-cols-1 sm:grid-cols-2 xl:grid-cols-4 gap-3">
        <div className="bg-white border border-slate-200 rounded-2xl p-4 shadow-xs">
          <div className="flex items-center justify-between text-[11px] font-bold text-slate-500">
            <span>دریافت امانی</span>
            <ArrowDownLeft className="w-4 h-4 text-emerald-600" />
          </div>
          <div className="mt-2 font-black text-lg text-emerald-700">
            {formatCurrency(totals.received, currencyMode)}
          </div>
          <div className="text-[10px] text-slate-400 mt-1">
            پولی که برای دیگران واریز شده است
          </div>
        </div>
        <div className="bg-white border border-slate-200 rounded-2xl p-4 shadow-xs">
          <div className="flex items-center justify-between text-[11px] font-bold text-slate-500">
            <span>تسویه / پرداخت امانی</span>
            <ArrowUpRight className="w-4 h-4 text-rose-600" />
          </div>
          <div className="mt-2 font-black text-lg text-rose-700">
            {formatCurrency(totals.paid, currencyMode)}
          </div>
          <div className="text-[10px] text-slate-400 mt-1">
            تسویه پزشک، ارزش افزوده، عودت و وام
          </div>
        </div>
        <div
          className={`rounded-2xl p-4 shadow-xs border ${
            totals.held >= 0
              ? 'bg-teal-50 border-teal-200'
              : 'bg-amber-50 border-amber-200'
          }`}
        >
          <div className="flex items-center justify-between text-[11px] font-bold text-slate-600">
            <span>مانده امانی</span>
            <Wallet
              className={`w-4 h-4 ${
                totals.held >= 0 ? 'text-teal-700' : 'text-amber-700'
              }`}
            />
          </div>
          <div
            className={`mt-2 font-black text-lg ${
              totals.held >= 0 ? 'text-teal-800' : 'text-amber-800'
            }`}
          >
            {formatCurrency(Math.abs(totals.held), currencyMode)}
          </div>
          <div className="text-[10px] text-slate-500 mt-1">
            {totals.held >= 0
              ? 'پول دیگران که هنوز نزد ماست'
              : 'بیشتر از دریافت‌ها تسویه کرده‌ایم'}
          </div>
        </div>
        <div className="bg-white border border-slate-200 rounded-2xl p-4 shadow-xs">
          <div className="flex items-center justify-between text-[11px] font-bold text-slate-500">
            <span>طرف‌حساب‌ها</span>
            <Users2 className="w-4 h-4 text-indigo-600" />
          </div>
          <div className="mt-2 font-black text-lg text-slate-800">
            {toPersianDigits(parties.length)}
          </div>
          <div className="text-[10px] text-slate-400 mt-1">
            پزشک، کارمند، مشتری یا سازمان
          </div>
        </div>
      </div>

      {rows.length === 0 ? (
        <div className="bg-white border border-dashed border-slate-300 rounded-2xl py-14 px-6 text-center">
          <div className="w-14 h-14 mx-auto rounded-2xl bg-teal-50 text-teal-600 flex items-center justify-center mb-3">
            <Wallet className="w-7 h-7" />
          </div>
          <h3 className="font-bold text-slate-800 text-sm">
            هنوز سند امانی برای سال {toPersianDigits(selectedYear)} ثبت نشده است
          </h3>
          <p className="text-xs text-slate-500 mt-2 max-w-md mx-auto leading-relaxed">
            برای شروع، دریافت بیعانه یا مشاوره بیمار را ثبت کنید و بعد تسویه پزشک
            یا پرداخت ارزش افزوده را در همان بخش ثبت کنید. مانده هر طرف‌حساب
            به‌صورت خودکار محاسبه می‌شود.
          </p>
        </div>
      ) : (
        <>
          {/* Per-party balances */}
          <div className="bg-white border border-slate-200 rounded-2xl shadow-xs overflow-hidden">
            <div className="px-5 py-3.5 border-b border-slate-100 flex items-center justify-between gap-3">
              <h3 className="font-bold text-slate-800 text-sm flex items-center gap-2">
                <Users2 className="w-4 h-4 text-teal-600" />
                مانده به تفکیک طرف‌حساب
              </h3>
              <span className="text-[10px] text-slate-400 flex items-center gap-1">
                <Info className="w-3 h-3" />
                مثبت: پول آن‌ها نزد ماست
              </span>
            </div>
            <div className="overflow-x-auto">
              <table className="w-full text-xs">
                <thead className="bg-slate-50 text-slate-500">
                  <tr>
                    <th className="text-right font-bold px-4 py-2.5">طرف‌حساب</th>
                    <th className="text-left font-bold px-4 py-2.5">دریافت</th>
                    <th className="text-left font-bold px-4 py-2.5">پرداخت</th>
                    <th className="text-left font-bold px-4 py-2.5">مانده</th>
                    <th className="text-center font-bold px-4 py-2.5">وضعیت</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-slate-100">
                  {parties.map((party) => (
                    <tr key={party.name} className="hover:bg-slate-50/60">
                      <td className="px-4 py-2.5 font-bold text-slate-800">
                        {party.name}
                        <span className="text-[10px] text-slate-400 font-normal mr-1">
                          ({toPersianDigits(party.count)} سند)
                        </span>
                      </td>
                      <td className="px-4 py-2.5 text-left text-emerald-700 font-semibold">
                        {party.received ? formatCurrency(party.received, currencyMode) : '—'}
                      </td>
                      <td className="px-4 py-2.5 text-left text-rose-700 font-semibold">
                        {party.paid ? formatCurrency(party.paid, currencyMode) : '—'}
                      </td>
                      <td
                        className={`px-4 py-2.5 text-left font-black ${
                          party.balance > 0
                            ? 'text-teal-800'
                            : party.balance < 0
                              ? 'text-amber-800'
                              : 'text-slate-500'
                        }`}
                      >
                        {formatCurrency(Math.abs(party.balance), currencyMode)}
                      </td>
                      <td className="px-4 py-2.5 text-center">
                        {party.balance > 0 ? (
                          <span className="inline-block text-[10px] font-bold px-2 py-0.5 rounded-full bg-teal-100 text-teal-800 border border-teal-200">
                            نزد ما (بدهی ما)
                          </span>
                        ) : party.balance < 0 ? (
                          <span className="inline-block text-[10px] font-bold px-2 py-0.5 rounded-full bg-amber-100 text-amber-800 border border-amber-200">
                            طلب ما
                          </span>
                        ) : (
                          <span className="inline-block text-[10px] font-bold px-2 py-0.5 rounded-full bg-slate-100 text-slate-600 border border-slate-200">
                            تسویه‌شده
                          </span>
                        )}
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          </div>

          {/* Documents */}
          <div className="bg-white border border-slate-200 rounded-2xl shadow-xs overflow-hidden">
            <div className="px-5 py-3.5 border-b border-slate-100 flex items-center justify-between gap-3">
              <h3 className="font-bold text-slate-800 text-sm flex items-center gap-2">
                <ReceiptText className="w-4 h-4 text-teal-600" />
                اسناد امانی سال {toPersianDigits(selectedYear)}
              </h3>
              <span className="text-[10px] text-slate-400">
                {toPersianDigits(rows.length)} سند
              </span>
            </div>
            <div className="divide-y divide-slate-100">
              {rows.map((t) => {
                const isIncome = t.type === 'income';
                const cat = getCategoryDefinition(t.type, t.category, customCategories);
                const sub = t.subCategory
                  ? getSubCategoryLabel(t.category, t.subCategory, customCategories)
                  : '';
                const monthName =
                  PERSIAN_MONTHS.find((m) => m.num === t.month)?.name || t.month;
                return (
                  <div
                    key={t.id}
                    className="px-4 py-3 flex flex-col sm:flex-row sm:items-center gap-2 sm:gap-3 hover:bg-slate-50/60"
                  >
                    <div
                      className={`w-8 h-8 rounded-xl flex items-center justify-center shrink-0 ${
                        isIncome
                          ? 'bg-emerald-100 text-emerald-700'
                          : 'bg-rose-100 text-rose-700'
                      }`}
                    >
                      {isIncome ? (
                        <ArrowDownLeft className="w-4 h-4" />
                      ) : (
                        <ArrowUpRight className="w-4 h-4" />
                      )}
                    </div>
                    <div className="flex-1 min-w-0">
                      <div className="flex items-center gap-2 flex-wrap">
                        <span className="font-bold text-slate-900 text-xs truncate">
                          {t.title}
                        </span>
                        <span
                          className={`text-[10px] px-2 py-0.5 rounded-full border font-medium ${cat.badgeBg}`}
                        >
                          {cat.label}
                          {sub ? `: ${sub}` : ''}
                        </span>
                      </div>
                      <div className="text-[10px] text-slate-500 mt-0.5 flex items-center gap-2 flex-wrap">
                        <span>
                          {t.dateString} • {monthName}
                        </span>
                        <span>•</span>
                        <span>
                          طرف‌حساب: {(t.recipientOrPayer || '').trim() || NO_PARTY}
                        </span>
                        {t.description && (
                          <>
                            <span>•</span>
                            <span className="truncate max-w-[16rem]">{t.description}</span>
                          </>
                        )}
                      </div>
                    </div>
                    <div className="flex items-center gap-2 shrink-0">
                      <span
                        className={`font-black text-sm ${
                          isIncome ? 'text-emerald-700' : 'text-rose-700'
                        }`}
                      >
                        {isIncome ? '+' : '−'}
                        {formatCurrency(t.amount, currencyMode)}
                      </span>
                      {canEdit && onEditTransaction && (
                        <button
                          type="button"
                          onClick={() => onEditTransaction(t)}
                          className="p-1.5 text-slate-400 hover:text-teal-700 hover:bg-teal-50 rounded-lg transition-colors cursor-pointer"
                          title="ویرایش سند"
                        >
                          <Pencil className="w-3.5 h-3.5" />
                        </button>
                      )}
                    </div>
                  </div>
                );
              })}
            </div>
          </div>
        </>
      )}

      {canCreate && onOpenNewTransaction && rows.length > 0 && (
        <div className="flex justify-center">
          <button
            type="button"
            onClick={() => onOpenNewTransaction({ type: 'expense', category: 'custodial_settlement' })}
            className="flex items-center gap-1.5 px-4 py-2 bg-white hover:bg-slate-50 text-slate-700 border border-slate-300 rounded-xl text-xs font-bold shadow-2xs transition-colors cursor-pointer"
          >
            <Plus className="w-4 h-4" />
            <span>ثبت سند امانی جدید</span>
          </button>
        </div>
      )}
    </div>
  );
};
