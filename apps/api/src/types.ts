export type PricingRule = 'sell_price' | 'free_zero' | 'wanted_budget';

export interface Env {
  DB: D1Database;
  ASSETS?: Fetcher;
  APP_NAME?: string;
  SUPABASE_URL?: string;
  SUPABASE_SERVICE_ROLE_KEY?: string;
  SUPABASE_LISTING_BUCKET?: string;
  SUPABASE_EVIDENCE_BUCKET?: string;
  LOCAL_STORAGE_FALLBACK?: string;
  RESET_CODE_SECRET?: string;
  REGISTRATION_OTP_SECRET?: string;
  QUEUE_ENCRYPTION_KEY?: string;
  UPSTASH_REDIS_REST_URL?: string;
  UPSTASH_REDIS_REST_TOKEN?: string;
  RESEND_API_KEY?: string;
  EMAIL_PROVIDER?: string;
  EMAIL_FROM?: string;
  EMAIL_DOMAIN?: string;
  EMAIL_VERIFICATION_ENABLED?: string;
  EMAIL_DAILY_QUOTA?: string;
  GMAIL_CLIENT_ID?: string;
  GMAIL_CLIENT_SECRET?: string;
  GMAIL_REFRESH_TOKEN?: string;
  ALLOWED_ORIGINS?: string;
  CRON_SECRET?: string;
  LEGACY_STUDENT_RESET_ENABLED?: string;
}

export interface AuthUser {
  id: string;
  studentId: string;
  username: string | null;
  fullName: string;
  className: string | null;
  majorName: string | null;
  phone: string | null;
  hasZalo: boolean;
  email: string | null;
  avatarAttachmentId: string | null;
  avatarUrl: string | null;
  role: 'student' | 'manager' | 'admin';
  cardVerified: boolean;
  cardVerifiedAt: string | null;
  emailVerified: boolean;
  emailVerifiedAt: string | null;
}

export interface AppVariables {
  user: AuthUser | null;
  sessionId: string | null;
}

export type AppContextEnv = {
  Bindings: Env;
  Variables: AppVariables;
};
