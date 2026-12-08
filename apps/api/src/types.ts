export interface Env {
  DB: D1Database;
  ASSETS?: Fetcher;
  APP_NAME?: string;
  SUPABASE_URL?: string;
  SUPABASE_SERVICE_ROLE_KEY?: string;
  SUPABASE_LISTING_BUCKET?: string;
  SUPABASE_EVIDENCE_BUCKET?: string;
  LOCAL_STORAGE_FALLBACK?: string;
}

export interface AuthUser {
  id: string;
  studentId: string;
  fullName: string;
  role: 'student' | 'manager';
  cardVerified: boolean;
  cardVerifiedAt: string | null;
}

export interface AppVariables {
  user: AuthUser | null;
  sessionId: string | null;
}

export type AppContextEnv = {
  Bindings: Env;
  Variables: AppVariables;
};
