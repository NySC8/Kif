// src/support-config.js — support system settings
// After creating your Supabase project, paste the two values below (Project Settings > API):
//   url     = "Project URL"           (e.g. https://abcdefgh.supabase.co)
//   anonKey = "anon public" key       (it is PUBLIC by design; never paste the "service_role" key anywhere)
export const SUPPORT = {
  url: '',
  anonKey: '',
  phone: '09981842307',        // "call support" button
  chatLink: '',                // optional fallback chat link (WhatsApp/Telegram/Eitaa) used while the online chat is not configured
  demo: typeof __KIF_SUPPORT_DEMO__ !== 'undefined' ? __KIF_SUPPORT_DEMO__ : false                  // true = show a clearly-labelled DEMO chat with fake data (for previewing the design only)
};
export const SUPPORT_CATEGORIES = [['general', 'عمومی'], ['account', 'حساب کاربری'], ['report', 'گزارش‌ها و خروجی'], ['sms', 'پیامک'], ['update', 'بروزرسانی'], ['bug', 'گزارش خطا'], ['suggestion', 'پیشنهاد']];
export const SUPPORT_STATUS = { open: 'در انتظار پاسخ', pending: 'در حال بررسی', answered: 'پاسخ داده شد', closed: 'بسته شده' };
export const SUPPORT_PRIORITY = { low: 'کم', normal: 'عادی', high: 'زیاد', urgent: 'فوری' };
