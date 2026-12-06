/**
 * وجوه امانی و غیرمالکی: پولی که وارد یا خارج حساب می‌شود ولی درآمد/هزینه واقعی
 * شرکت نیست (بیعانه و مشاوره بیماران، تسویه پزشکان، ارزش افزوده فصلی، وام پرسنل).
 * این تراکنش‌ها در مانده بانک و گردش نقدی می‌مانند، ولی از سرجمع درآمد، هزینه و سود
 * خارج می‌شوند. فهرست شناسه‌ها ثابت است تا محاسبات به تنظیمات ذخیره‌شده وابسته نباشد.
 */
export const PASS_THROUGH_CATEGORY_IDS = [
  'custodial_receipt',
  'custodial_settlement',
  'staff_loan_grant',
  'staff_loan_repayment',
] as const;

const PASS_THROUGH_IDS = new Set<string>(PASS_THROUGH_CATEGORY_IDS);

export function isPassThroughCategoryId(id?: string | null): boolean {
  return !!id && PASS_THROUGH_IDS.has(id);
}
