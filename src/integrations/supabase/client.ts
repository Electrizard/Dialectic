import { createClient } from '@supabase/supabase-js';
import type { Database } from './types';

// VITE_SUPABASE_* (from .env files) point the app at another project, such as the
// local stack; without them it uses the production project. Both values are public.
const SUPABASE_URL = import.meta.env.VITE_SUPABASE_URL || "https://mwdtotrdypexuqvnfdka.supabase.co";
const SUPABASE_PUBLISHABLE_KEY = import.meta.env.VITE_SUPABASE_PUBLISHABLE_KEY || "eyJhbGciOiJIUzI1NiIsInR5cCI6IkpXVCJ9.eyJpc3MiOiJzdXBhYmFzZSIsInJlZiI6Im13ZHRvdHJkeXBleHVxdm5mZGthIiwicm9sZSI6ImFub24iLCJpYXQiOjE3NTI2MzY0NDEsImV4cCI6MjA2ODIxMjQ0MX0.tBHN_IqPWPWoi-kHS55fTYdTULbh6twj0sZXdv4KKe4";

/** localStorage, or undefined when the browser blocks storage, so the session is kept in memory instead. */
function safeLocalStorage(): Storage | undefined {
  try {
    localStorage.getItem('dialectic:storage-probe');
    return localStorage;
  } catch {
    return undefined;
  }
}

// Import the supabase client like this:
// import { supabase } from "@/integrations/supabase/client";

export const supabase = createClient<Database>(SUPABASE_URL, SUPABASE_PUBLISHABLE_KEY, {
  auth: {
    storage: typeof window === 'undefined' ? undefined : safeLocalStorage(),
    persistSession: true,
    autoRefreshToken: true,
  }
});