-- =====================================================
-- مسیر سریع نوشتن (Fast write path)
--
-- هر ذخیرهٔ تراکنش قبلاً کل اسنپ‌شات را می‌خواند (شامل تا ۱۰۰۰ لاگ ممیزی)
-- و برای هر ذخیره یک بکاپ رمزشدهٔ کامل هم آپلود می‌کرد. این فایل دو تابع
-- کمکی اضافه می‌کند تا نوشتن سبک‌تر شود:
--
--   ۱) get_server_write_snapshot(): همان اسنپ‌شات، بدون لاگ‌های ممیزی،
--      به‌همراه این نکته که «الان وقت بکاپ دوره‌ای هست یا نه».
--   ۲) commit_financial_snapshot_lean(): همان منطق ذخیرهٔ قبلی، ولی
--      بدون نگه‌داشتن بکاپ. بکاپ فقط برای عملیات مخرب (حذف/بازیابی/بازنشانی)
--      و حداکثر هر ۱۰ دقیقه یک‌بار گرفته می‌شود.
--
-- امنیت تغییر نمی‌کند: بررسی نسخه (revision)، وضعیت حساب، مجوزها،
-- اعتبارسنجی روابط و ثبت لاگ ممیزی همه سر جای خود هستند. تنها حجم
-- رفت‌وبرگشت و تعداد ردیف‌های بکاپ کم می‌شود.
--
-- این مهاجرت idempotent است و می‌توان آن را چند بار اجرا کرد.
-- =====================================================

-- ۱) اسنپ‌شات سبک برای مسیر نوشتن
CREATE OR REPLACE FUNCTION public.get_server_write_snapshot() RETURNS jsonb
LANGUAGE sql STABLE SECURITY DEFINER SET search_path = '' AS $$
  SELECT (public.get_server_snapshot() - 'sync_logs')
    || jsonb_build_object(
         'backupDue',
         NOT EXISTS (
           SELECT 1 FROM app_private.financial_backups
           WHERE created_at > now() - interval '10 minutes'
         )
       );
$$;

REVOKE ALL ON FUNCTION public.get_server_write_snapshot() FROM PUBLIC, anon, authenticated;
GRANT EXECUTE ON FUNCTION public.get_server_write_snapshot() TO service_role;

-- ۲) ذخیرهٔ بدون بکاپ
-- تابع اصلی را با یک بکاپ موقت صدا می‌زنیم تا منطق نوشتن دوباره‌نویسی نشود،
-- و همان ردیف بکاپ را در همان تراکنش حذف می‌کنیم. چون revision در
-- financial_backups یکتاست و هر ذخیره revision را جلو می‌برد، حذف دقیقاً
-- همان ردیف موقت را می‌گیرد و به بکاپ‌های واقعی قبلی کاری ندارد.
CREATE OR REPLACE FUNCTION public.commit_financial_snapshot_lean(
  p_data jsonb,
  p_expected_revision bigint,
  p_actor_auth_id uuid,
  p_actor_stamp timestamptz,
  p_audit jsonb
) RETURNS bigint
LANGUAGE plpgsql SECURITY DEFINER SET search_path = '' AS $$
DECLARE revision_after bigint;
BEGIN
  revision_after := public.commit_financial_snapshot(
    p_data,
    p_expected_revision,
    p_actor_auth_id,
    p_actor_stamp,
    repeat('0', 64),
    p_audit
  );
  DELETE FROM app_private.financial_backups WHERE revision = p_expected_revision;
  RETURN revision_after;
END;
$$;

REVOKE ALL ON FUNCTION public.commit_financial_snapshot_lean(jsonb, bigint, uuid, timestamptz, jsonb)
  FROM PUBLIC, anon, authenticated;
GRANT EXECUTE ON FUNCTION public.commit_financial_snapshot_lean(jsonb, bigint, uuid, timestamptz, jsonb)
  TO service_role;
