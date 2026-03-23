import type { User } from "@supabase/supabase-js";

/**
 * Auth port: swap implementations if moving off Supabase Auth.
 * Browser usage is wired through `createSupabaseBrowserClient` today.
 */
export type AuthProvider = {
  getUser: () => Promise<{ user: User | null }>;
  signInWithGoogle: (redirectTo: string) => Promise<void>;
  signOut: () => Promise<void>;
};
