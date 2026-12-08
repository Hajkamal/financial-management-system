import { createClient } from '@supabase/supabase-js';
import { supabase, SUPABASE_URL, SUPABASE_ANON_KEY } from './supabase';
import { getSessionGeneration } from './request';
import { normalizePassword } from '../utils/formatters';
export interface BackupAuthProof { token:string; userId:string; generation:number; }
/** Raised when the account has a verified TOTP factor and the isolated login stopped at AAL1. */
export class BackupMfaRequiredError extends Error {
  constructor(){super('این حساب ورود دو مرحله‌ای دارد؛ کد ۶ رقمی برنامه Authenticator را هم وارد کنید.');this.name='BackupMfaRequiredError';}
}
export const isBackupMfaRequired=(error:unknown)=>error instanceof BackupMfaRequiredError;
const totpDigits=(value?:string)=>String(value||'')
  .replace(/[۰-۹]/g,(d)=>String('۰۱۲۳۴۵۶۷۸۹'.indexOf(d)))
  .replace(/[٠-٩]/g,(d)=>String('٠١٢٣٤٥٦٧٨٩'.indexOf(d)))
  .replace(/[^0-9]/g,'')
  .slice(0,6);
// Isolated non-persistent login: no logout, main-session replacement or password logging.
// A super_admin session must reach AAL2 before the API accepts it, so when the account has a
// verified factor the password alone is not enough: the same isolated client also verifies the
// TOTP code and returns that fresh AAL2 token instead of the password-only one.
export async function verifyBackupPassword(password:string,totpCode?:string):Promise<BackupAuthProof>{
 const generation=getSessionGeneration(),current=await supabase?.auth.getSession(),user=current?.data.session?.user;
 if(current?.error||!user?.id||!user.email)throw new Error('نشست معتبر برای تأیید رمز لازم است.');
 if(!password||password.length>1024)throw new Error('رمز عبور را وارد کنید.');
 const isolated=createClient(SUPABASE_URL,SUPABASE_ANON_KEY,{auth:{persistSession:false,autoRefreshToken:false,detectSessionInUrl:false,storageKey:'financial-backup-reauth-isolated'}});
 let result;
 try{result=await isolated.auth.signInWithPassword({email:user.email,password:normalizePassword(password)});}
 catch{throw new Error('تأیید رمز موقتاً در دسترس نیست؛ دوباره تلاش کنید.');}
 if(result.error||!result.data.session){const status=result.error?.status;throw new Error(status===429?'تعداد تلاش‌ها زیاد است؛ کمی بعد دوباره تلاش کنید.':status&&status>=500?'تأیید رمز موقتاً در دسترس نیست؛ دوباره تلاش کنید.':'رمز تأیید نشد؛ دوباره تلاش کنید.');}
 if(result.data.session.user.id!==user.id)throw new Error('هویت تأییدشده با حساب فعلی یکسان نیست.');
 let token=result.data.session.access_token;
 const mfaApi=(isolated.auth as any).mfa;
 // Older SDKs expose no MFA API; the server guard still rejects an AAL1 admin token, so skipping
 // the client step-up can never turn into an unauthorized read, only a clear server-side 403.
 if(typeof mfaApi?.getAuthenticatorAssuranceLevel==='function'){
  let assurance;
  try{assurance=await mfaApi.getAuthenticatorAssuranceLevel();}
  catch{throw new Error('بررسی احراز دو مرحله‌ای ممکن نشد؛ دوباره تلاش کنید.');}
  if(assurance?.data?.nextLevel==='aal2'&&assurance?.data?.currentLevel!=='aal2'){
   const code=totpDigits(totpCode);
   if(code.length!==6)throw new BackupMfaRequiredError();
   let factors;
   try{factors=await mfaApi.listFactors();}
   catch{throw new Error('فهرست دستگاه‌های احراز دو مرحله‌ای دریافت نشد؛ دوباره تلاش کنید.');}
   const factor=(factors?.data?.totp||[]).find((entry:any)=>entry.status==='verified');
   if(!factor)throw new Error('عامل احراز دو مرحله‌ای یافت نشد؛ ثبت دستگاه را در تنظیمات MFA دوباره انجام دهید.');
   let stepped;
   try{stepped=await mfaApi.challengeAndVerify({factorId:factor.id,code});}
   catch{throw new Error('تأیید کد موقتاً در دسترس نیست؛ دوباره تلاش کنید.');}
   if(stepped?.error||!stepped?.data?.access_token){
     const status=stepped?.error?.status;
     throw new Error(status===429?'تعداد تلاش‌ها زیاد است؛ کمی بعد دوباره تلاش کنید.':'کد تأیید نادرست یا منقضی شده است؛ کد جدید برنامه Authenticator را وارد کنید.');
   }
   token=stepped.data.access_token;
  }
 }
 const latest=await supabase?.auth.getSession();
 if(generation!==getSessionGeneration()||latest?.error||latest?.data.session?.user.id!==user.id)throw new Error('نشست تغییر کرده است؛ درخواست لغو شد.');
 return {token,userId:user.id,generation};
}
