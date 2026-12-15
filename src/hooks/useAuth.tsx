import { createContext, useCallback, useContext, useEffect, useState, useRef } from 'react';
import type { AuthError, User, Session } from '@supabase/supabase-js';
import { supabase } from '@/integrations/supabase/client';

interface AuthContextType {
  user: User | null;
  session: Session | null;
  loading: boolean;
  isPremium: boolean;
  checkSubscription: () => Promise<void>;
  signIn: (email: string, password: string) => Promise<{ error: AuthError | null }>;
  signUp: (email: string, password: string, username: string) => Promise<{ error: AuthError | null }>;
  signOut: () => Promise<void>;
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
  const [isPremium, setIsPremium] = useState(false);
  const loadingTimeoutRef = useRef<ReturnType<typeof setTimeout> | null>(null);

  const checkSubscription = useCallback(async () => {
    const currentSession = await supabase.auth.getSession();
    
    if (!currentSession.data.session) {
      setIsPremium(false);
      return;
    }

    try {
      const { data, error } = await supabase.functions.invoke('check-subscription', {
        headers: {
          Authorization: `Bearer ${currentSession.data.session.access_token}`,
        },
      });

      if (error) {
        console.error('Subscription check error:', error);
        setIsPremium(false);
        return;
      }

      setIsPremium(data?.subscribed || false);
    } catch (error) {
      console.error('Subscription check failed:', error);
      setIsPremium(false);
    }
  }, []);

  const handleSessionCheck = async (sessionToCheck: Session | null) => {
    if (sessionToCheck) {
      // Defer subscription check to avoid blocking auth callback
      setTimeout(async () => {
        try {
          const { data, error } = await supabase.functions.invoke('check-subscription', {
            headers: {
              Authorization: `Bearer ${sessionToCheck.access_token}`,
            },
          });

          if (error) {
            console.error('Subscription check error:', error);
            setIsPremium(false);
            return;
          }

          setIsPremium(data?.subscribed || false);
        } catch (error) {
          console.error('Subscription check failed:', error);
          setIsPremium(false);
        }
      }, 0);
    } else {
      setIsPremium(false);
    }
  };

  useEffect(() => {
    let isMounted = true;

    // Set loading timeout to prevent infinite loading
    loadingTimeoutRef.current = setTimeout(() => {
      if (isMounted && loading) {
        console.warn('Auth loading timeout - forcing logout');
        supabase.auth.signOut().then(() => {
          setLoading(false);
          setSession(null);
          setUser(null);
          setIsPremium(false);
        });
      }
    }, LOADING_TIMEOUT);

    // Set up auth state listener - CRITICAL: Never call Supabase functions directly in callback
    const { data: { subscription } } = supabase.auth.onAuthStateChange(
      (event, session) => {
        if (!isMounted) return;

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

        // Handle token refresh errors by signing out
        if (event === 'TOKEN_REFRESHED' && !session) {
          console.warn('Token refresh failed - signing out');
          supabase.auth.signOut();
          return;
        }

        // Defer subscription check to avoid deadlock
        handleSessionCheck(session);
      }
    );

    // Refresh session on mount to ensure token is valid
    const initializeAuth = async () => {
      try {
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
              setIsPremium(false);
            }
            return;
          }

          if (isMounted) {
            setSession(sessionData.session);
            setUser(sessionData.session?.user ?? null);
            setLoading(false);
            handleSessionCheck(sessionData.session);
          }
        } else {
          // Refresh succeeded
          if (isMounted) {
            setSession(refreshData.session);
            setUser(refreshData.session?.user ?? null);
            setLoading(false);
            handleSessionCheck(refreshData.session);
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
          setIsPremium(false);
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
  }, []);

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
        data: {
          username: username
        }
      }
    });
    return { error };
  };

  const signOut = async () => {
    await supabase.auth.signOut();
  };

  const value = {
    user,
    session,
    loading,
    isPremium,
    checkSubscription,
    signIn,
    signUp,
    signOut,
  };

  return <AuthContext.Provider value={value}>{children}</AuthContext.Provider>;
};