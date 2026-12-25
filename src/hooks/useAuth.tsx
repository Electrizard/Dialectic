import { createContext, useCallback, useContext, useEffect, useState, useRef } from 'react';
import type { AuthError, User, Session } from '@supabase/supabase-js';
import { supabase } from '@/integrations/supabase/client';
import { RESET_PASSWORD_PATH } from '@/lib/authRedirect';
import { emailLinkProblem, readEmailLink, type EmailLinkType } from '@/lib/emailLink';
import { LEGAL_VERSIONS } from '@/lib/legal';
import { clearLocalPlayerData } from '@/lib/notes';
import { toast } from '@/hooks/use-toast';

interface AuthContextType {
  user: User | null;
  session: Session | null;
  loading: boolean;
  /** The kind of email link this page was opened from, if any, and why it was refused. */
  emailLink: { type: EmailLinkType; problem: string | null } | null;
  /**
   * Ask the server to reconcile the user's plan with Stripe (the webhook
   * normally keeps profiles.is_premium current). Pass the Checkout session ID
   * when returning from Stripe Checkout. Read the plan from the profile.
   */
  checkSubscription: (checkoutSessionId?: string) => Promise<{ subscribed: boolean } | null>;
  signIn: (email: string, password: string) => Promise<{ error: AuthError | null }>;
  signUp: (email: string, password: string, username: string) => Promise<{ error: AuthError | null }>;
  signOut: () => Promise<void>;
  /** Email a password-reset link. Succeeds whether or not the address has an account. */
  requestPasswordReset: (email: string) => Promise<{ error: AuthError | null }>;
  /** Set a new password for the signed-in (or recovering) user. */
  updatePassword: (password: string) => Promise<{ error: AuthError | null }>;
}

const AuthContext = createContext<AuthContextType>({} as AuthContextType);

export const useAuth = () => {
  const context = useContext(AuthContext);
  if (!context) {
    throw new Error('useAuth must be used within an AuthProvider');
  }
  return context;
};

const LOADING_TIMEOUT = 10000; // 10 seconds max loading time

export const AuthProvider = ({ children }: { children: React.ReactNode }) => {
  const [user, setUser] = useState<User | null>(null);
  const [session, setSession] = useState<Session | null>(null);
  const [loading, setLoading] = useState(true);
  // Read once: the token is taken out of the address before it is used.
  const [link] = useState(() => readEmailLink(window.location.hash));
  const [linkProblem, setLinkProblem] = useState<string | null>(null);
  const loadingTimeoutRef = useRef<ReturnType<typeof setTimeout> | null>(null);

  const checkSubscription = useCallback(async (checkoutSessionId?: string) => {
    const { data, error } = await supabase.functions.invoke('check-subscription', {
      body: checkoutSessionId ? { session_id: checkoutSessionId } : {},
    });
    if (error) {
      console.error('Subscription check failed:', error);
      return null;
    }
    return { subscribed: !!data?.subscribed };
  }, []);

  useEffect(() => {
    let isMounted = true;
    let checkingLink = !!link;

    // Set loading timeout to prevent infinite loading
    loadingTimeoutRef.current = setTimeout(() => {
      if (isMounted && loading) {
        console.warn('Auth loading timeout - forcing logout');
        supabase.auth.signOut().then(() => {
          setLoading(false);
          setSession(null);
          setUser(null);
        });
      }
    }, LOADING_TIMEOUT);

    // Set up auth state listener - CRITICAL: Never call Supabase functions directly in callback
    const { data: { subscription } } = supabase.auth.onAuthStateChange(
      (event, session) => {
        if (!isMounted) return;
        // Whoever was signed in before (or no one) isn't the answer until the link is checked.
        if (checkingLink && event === 'INITIAL_SESSION') return;

        // Clear loading timeout since we got a response
        if (loadingTimeoutRef.current) {
          clearTimeout(loadingTimeoutRef.current);
        }

        // Give Realtime the user's token before any channel joins. Otherwise channels
        // join with the anon key, and row-level security hides every change from them.
        // (With an explicit token this runs synchronously and makes no auth calls.)
        if (session) supabase.realtime.setAuth(session.access_token);

        // Only synchronous state updates here
        setSession(session);
        setUser(session?.user ?? null);
        setLoading(false);

        // A reset link signs the user in for recovery. If Supabase sent them to
        // the site's home page (the reset URL not being on its redirect list),
        // take them to the page where they choose the new password.
        if (event === 'PASSWORD_RECOVERY' && window.location.pathname !== RESET_PASSWORD_PATH) {
          window.location.replace(RESET_PASSWORD_PATH);
          return;
        }

        // Handle token refresh errors by signing out
        if (event === 'TOKEN_REFRESHED' && !session) {
          console.warn('Token refresh failed - signing out');
          supabase.auth.signOut();
          return;
        }
      }
    );

    // Refresh session on mount to ensure token is valid
    const initializeAuth = async () => {
      try {
        if (link) {
          window.history.replaceState(window.history.state, '', window.location.pathname + window.location.search);
          const { error } = await supabase.auth.verifyOtp({ token_hash: link.tokenHash, type: link.type });
          checkingLink = false;
          if (!isMounted) return;
          if (!error) {
            // The auth listener has the new session.
            if (link.type === 'email') toast({ title: 'Email confirmed', description: 'You’re signed in.' });
            return;
          }
          const problem = emailLinkProblem(link.type, error.code);
          setLinkProblem(problem);
          if (link.type === 'email') toast({ title: 'Link not accepted', description: problem, variant: 'destructive' });
        }

        // First try to refresh the session
        const { data: refreshData, error: refreshError } = await supabase.auth.refreshSession();
        
        if (refreshError) {
          console.warn('Session refresh failed, getting current session:', refreshError);
          // If refresh fails, try to get current session
          const { data: sessionData, error: sessionError } = await supabase.auth.getSession();
          
          if (sessionError || !sessionData.session) {
            console.warn('No valid session found - signing out');
            await supabase.auth.signOut();
            if (isMounted) {
              setSession(null);
              setUser(null);
              setLoading(false);
                }
            return;
          }

          if (isMounted) {
            setSession(sessionData.session);
            setUser(sessionData.session?.user ?? null);
            setLoading(false);
          }
        } else {
          // Refresh succeeded
          if (isMounted) {
            setSession(refreshData.session);
            setUser(refreshData.session?.user ?? null);
            setLoading(false);
          }
        }
      } catch (error) {
        console.error('Auth initialization failed:', error);
        // On any error, sign out to prevent stuck state
        await supabase.auth.signOut();
        if (isMounted) {
          setSession(null);
          setUser(null);
          setLoading(false);
        }
      }
    };

    initializeAuth();

    return () => {
      isMounted = false;
      subscription.unsubscribe();
      if (loadingTimeoutRef.current) {
        clearTimeout(loadingTimeoutRef.current);
      }
    };
  }, [link]);

  const signIn = async (email: string, password: string) => {
    const { error } = await supabase.auth.signInWithPassword({
      email,
      password,
    });
    return { error };
  };

  const signUp = async (email: string, password: string, username: string) => {
    const redirectUrl = `${window.location.origin}/`;
    
    const { error } = await supabase.auth.signUp({
      email,
      password,
      options: {
        emailRedirectTo: redirectUrl,
        // Ticking the sign-up box accepts these versions; the database records
        // the acceptance with its own timestamp (handle_new_user).
        data: { username, ...LEGAL_VERSIONS },
      }
    });
    return { error };
  };

  const signOut = async () => {
    await supabase.auth.signOut();
    try { clearLocalPlayerData(window.localStorage, window.sessionStorage); } catch { /* storage blocked */ }
  };

  const requestPasswordReset = async (email: string) => {
    const { error } = await supabase.auth.resetPasswordForEmail(email, {
      redirectTo: `${window.location.origin}${RESET_PASSWORD_PATH}`,
    });
    return { error };
  };

  const updatePassword = async (password: string) => {
    const { error } = await supabase.auth.updateUser({ password });
    return { error };
  };

  const value = {
    user,
    session,
    loading,
    emailLink: link && { type: link.type, problem: linkProblem },
    checkSubscription,
    signIn,
    signUp,
    signOut,
    requestPasswordReset,
    updatePassword,
  };

  return <AuthContext.Provider value={value}>{children}</AuthContext.Provider>;
};