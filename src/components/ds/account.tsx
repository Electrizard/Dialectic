import { createContext, useCallback, useContext, useMemo, useState, type ReactNode } from 'react';
import { useQuery, useQueryClient } from '@tanstack/react-query';
import { supabase } from '@/integrations/supabase/client';
import type { Database } from '@/integrations/supabase/types';
import { useAuth } from '@/hooks/useAuth';
import { toast } from '@/hooks/use-toast';

export type MyProfile = Database['public']['Functions']['get_my_profile']['Returns'];

/** Free accounts get this many ranked debates a day (enforced by the server). */
export const DAILY_LIMIT = 5;

/** The notice under the top bar while Stripe's pages open or a payment confirms. */
export type Notice = null | { busy: boolean; text: string; recheck?: boolean };

interface AccountValue {
  profile: MyProfile | undefined;
  profileLoading: boolean;
  profileFailed: boolean;
  refreshProfile: () => Promise<unknown>;
  /** Out of free ranked debates today. */
  limited: boolean;
  notice: Notice;
  startCheckout: () => Promise<void>;
  openPortal: () => Promise<void>;
  /** Back from Stripe Checkout (with its session id), or "Check again". */
  confirmCheckout: (sessionId?: string) => Promise<void>;
}

const AccountContext = createContext<AccountValue | null>(null);

export function initialsOf(name?: string | null) {
  if (!name) return '';
  const parts = name.split(/[^A-Za-z0-9]+/).filter(Boolean);
  return ((parts[0]?.[0] ?? '') + (parts[1]?.[0] ?? parts[0]?.[1] ?? '')).toUpperCase();
}

export function AccountProvider({ children }: { children: ReactNode }) {
  const { user, checkSubscription } = useAuth();
  const client = useQueryClient();
  const [notice, setNotice] = useState<Notice>(null);

  const query = useQuery({
    queryKey: ['my-profile', user?.id],
    enabled: !!user,
    // Today's count is computed by the server (it resets daily).
    queryFn: async () => {
      const { data, error } = await supabase.rpc('get_my_profile');
      if (error) throw error;
      return data;
    },
    staleTime: 15_000,
  });
  const refreshProfile = useCallback(() => client.invalidateQueries({ queryKey: ['my-profile'] }), [client]);

  const startCheckout = useCallback(async () => {
    setNotice({ busy: true, text: 'Opening checkout' });
    try {
      const { data, error } = await supabase.functions.invoke('create-checkout');
      if (error) {
        // 409: already subscribed (e.g. paid in another tab). Show the plan.
        if ((error as { context?: Response }).context?.status === 409) {
          setNotice(null);
          await refreshProfile();
          toast({ title: 'You already have unlimited debates' });
          return;
        }
        throw error;
      }
      if (!data?.url) throw new Error('No checkout URL');
      window.location.assign(data.url);
    } catch (error) {
      console.error('Checkout error:', error);
      setNotice(null);
      toast({ title: 'Checkout didn’t open', description: 'Nothing was charged. Try again in a moment.' });
    }
  }, [refreshProfile]);

  const openPortal = useCallback(async () => {
    setNotice({ busy: true, text: 'Opening your subscription settings' });
    try {
      const { data, error } = await supabase.functions.invoke('customer-portal');
      if (error) throw error;
      if (!data?.url) throw new Error('No portal URL');
      window.open(data.url, '_blank');
      setNotice(null);
      toast({ title: 'Subscription settings opened', description: 'They’re in a new tab, on Stripe.' });
    } catch (error) {
      console.error('Portal error:', error);
      setNotice(null);
      toast({ title: 'Your subscription settings didn’t open', description: 'Try again in a moment. Your plan hasn’t changed.' });
    }
  }, []);

  const confirmCheckout = useCallback(async (sessionId?: string) => {
    setNotice({ busy: true, text: sessionId ? 'Confirming your payment' : 'Checking with Stripe' });
    // Confirm this checkout with Stripe right away: the webhook may not have arrived yet.
    const result = await checkSubscription(sessionId);
    await refreshProfile();
    if (result?.subscribed) {
      setNotice(null);
      toast({ title: 'Unlimited debates are on', description: 'Thanks for subscribing. Play ranked as often as you like.' });
    } else {
      setNotice({ busy: false, text: 'Payment received. Your plan updates in a moment.', recheck: true });
    }
  }, [checkSubscription, refreshProfile]);

  const profile = query.data;
  const value = useMemo<AccountValue>(() => ({
    profile,
    profileLoading: query.isPending && !!user,
    profileFailed: query.isError,
    refreshProfile,
    limited: !!profile && !profile.is_premium && profile.debates_today >= DAILY_LIMIT,
    notice, startCheckout, openPortal, confirmCheckout,
  }), [profile, query.isPending, query.isError, user, refreshProfile, notice, startCheckout, openPortal, confirmCheckout]);

  return <AccountContext.Provider value={value}>{children}</AccountContext.Provider>;
}

export function useAccount() {
  const v = useContext(AccountContext);
  if (!v) throw new Error('useAccount needs an AccountProvider');
  return v;
}
