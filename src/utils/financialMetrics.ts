import type { FinancialTransaction } from '../types';
import { isPassThroughCategoryId } from './passThroughCategories';
export { isPassThroughCategoryId };
/** وجوه امانی/غیرمالکی: ثبت می‌شوند و مانده بانک را تغییر می‌دهند، ولی درآمد/هزینه واقعی نیستند. */
export function isPassThroughTransaction(t: FinancialTransaction): boolean {
  return isPassThroughCategoryId(t.category);
}
// Cash direction is not accounting recognition. No title/keyword heuristics.
export function isOperatingTransaction(t:FinancialTransaction):boolean{
 if(isPassThroughTransaction(t))return false;
 if(['guarantee_deposit','guarantee_refund','capital_raise','shareholder_deposit','loan_installment'].includes(t.category))return false;
 if(t.category==='shareholder_payout')return t.memberPayoutType==='salary';
 return true;
}
export function financialSummary(rows:FinancialTransaction[]){
 // Pass-through money is not ours: it never enters income, expense, net or operating totals.
 const counted=rows.filter(t=>!isPassThroughTransaction(t));
 const sum=(type:'income'|'expense',operating=false)=>counted.filter(t=>t.type===type&&(!operating||isOperatingTransaction(t))).reduce((n,t)=>n+t.amount,0);
 const cashIncome=sum('income'),cashExpense=sum('expense'),operatingIncome=sum('income',true),operatingExpense=sum('expense',true);
 const passThroughIncome=rows.filter(t=>t.type==='income'&&isPassThroughTransaction(t)).reduce((n,t)=>n+t.amount,0);
 const passThroughExpense=rows.filter(t=>t.type==='expense'&&isPassThroughTransaction(t)).reduce((n,t)=>n+t.amount,0);
 return {cashIncome,cashExpense,cashNet:cashIncome-cashExpense,operatingIncome,operatingExpense,operatingResult:operatingIncome-operatingExpense,passThroughIncome,passThroughExpense,passThroughNet:passThroughIncome-passThroughExpense};
}
export const OPERATING_RESULT_NOTE='نتیجه عملیاتی بر پایه ثبت‌های موجود است، نه سود خالص تعهدی یا مبنای اظهارنامه. سپرده قابل‌استرداد، سرمایه، برداشت سود یا پرداخت با ماهیت نامشخص به شرکا، اقساط تفکیک‌نشده و وجوه امانی (بیعانه/مشاوره بیماران، تسویه پزشکان، ارزش افزوده فصلی، وام پرسنل) از آن خارج‌اند؛ بهره و اصل وام باید جدا ثبت شوند. عنوان تراکنش مبنای تشخیص ماهیت نیست.';
