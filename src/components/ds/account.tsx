import { createContext, useCallback, useContext, useMemo, useState, type ReactNode } from 'react';
import { useQuery, useQueryClient } from '@tanstack/react-query';
import { useLocation } from 'react-router-dom';
import { supabase } from '@/integrations/supabase/client';
import type { Database } from '@/integrations/supabase/types';
import { useAuth } from '@/hooks/useAuth';
import { toast } from '@/hooks/use-toast';
import { accountBlockOf, accountRestriction, CONSENT_VERSION, type AccountState } from '@/lib/legal';
import { AgeCheckDialog, CheckoutConsentDialog, LegalGateDialog } from './AccountDialogs';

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
  /** Terms acceptance, restrictions and closure, from get_my_account_state. */
  accountState: AccountState | undefined;
  refreshAccountState: () => Promise<unknown>;
  /** One line about a suspension, ban or closure, or null. */
  restriction: string | null;
  /**
   * If the error is the server refusing because of the account (suspended,
   * terms not accepted…), say why and return true. Otherwise false.
   */
  handleAccountBlock: (error: unknown) => boolean;
  /** Opens the subscription terms; Stripe Checkout opens only after the player agrees. */
  startCheckout: () => void;
  openPortal: () => Promise<void>;
  /** Back from Stripe Checkout (with its session id), or "Check again". */
  confirmCheckout: (sessionId?: string) => Promise<void>;
}

const AccountContext = createContext<AccountValue | null>(null);

/** The JSON body of a failed Edge Function call ({ error, code }), when there is one. */
export async function functionErrorBody(error: unknown): Promise<{ error?: string; code?: string; status?: number }> {
  const context = (error as { context?: Response })?.context;
  if (!context || typeof context.json !== 'function') return {};
  try {
    const body = await context.clone().json();
    return { ...body, status: context.status };
  } catch {
    return { status: context.status };
  }
}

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

  const stateQuery = useQuery({
    queryKey: ['account-state', user?.id],
    enabled: !!user,
    queryFn: async () => {
      const { data, error } = await supabase.rpc('get_my_account_state');
      if (error) throw error;
      return data as unknown as AccountState;
    },
    staleTime: 60_000,
  });
  const refreshAccountState = useCallback(() => client.invalidateQueries({ queryKey: ['account-state'] }), [client]);

  const handleAccountBlock = useCallback((error: unknown) => {
    const block = accountBlockOf(error);
    if (!block) return false;
    refreshAccountState();
    // The acceptance and age dialogs open by themselves once the state reloads.
    if (block !== 'legal_acceptance_required' && block !== 'age_check_required') {
      const message = (error as { message?: string; error?: string }).message ?? (error as { error?: string }).error;
      toast({ title: 'Not available on this account', description: message ?? 'Your account can’t do that right now.' });
    }
    return true;
  }, [refreshAccountState]);

  const [consentOpen, setConsentOpen] = useState(false);
  const startCheckout = useCallback(() => setConsentOpen(true), []);

  const checkout = useCallback(async () => {
    setConsentOpen(false);
    setNotice({ busy: true, text: 'Opening checkout' });
    try {
      const { data, error } = await supabase.functions.invoke('create-checkout', { body: { consent_version: CONSENT_VERSION } });
      if (error) {
        const body = await functionErrorBody(error);
        setNotice(null);
        // 409: already subscribed (e.g. paid in another tab). Show the plan.
        if (body.status === 409) {
          await refreshProfile();
          toast({ title: 'You already have unlimited debates' });
          return;
        }
        if (handleAccountBlock(body)) return;
        throw error;
      }
      if (!data?.url) throw new Error('No checkout URL');
      window.location.assign(data.url);
    } catch (error) {
      console.error('Checkout error:', error);
      setNotice(null);
      toast({ title: 'Checkout didn’t open', description: 'Nothing was charged. Try again in a moment.' });
    }
  }, [refreshProfile, handleAccountBlock]);

  const openPortal = useCallback(async () => {
    setNotice({ busy: true, text: 'Opening your subscription settings' });
    try {
      const { data, error } = await supabase.functions.invoke('customer-portal');
      if (error) {
        if ((await functionErrorBody(error)).code === 'no_customer') {
          setNotice(null);
          toast({ title: 'No subscription on this account', description: 'There’s nothing to manage yet.' });
          return;
        }
        throw error;
      }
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
  const accountState = user ? stateQuery.data : undefined;
  const value = useMemo<AccountValue>(() => ({
    profile,
    profileLoading: query.isPending && !!user,
    profileFailed: query.isError,
    refreshProfile,
    limited: !!profile && !profile.is_premium && profile.debates_today >= DAILY_LIMIT,
    notice, accountState, refreshAccountState, restriction: accountRestriction(accountState), handleAccountBlock,
    startCheckout, openPortal, confirmCheckout,
  }), [profile, query.isPending, query.isError, user, refreshProfile, notice, accountState, refreshAccountState,
    handleAccountBlock, startCheckout, openPortal, confirmCheckout]);

  const closing = !!accountState?.deletion_requested_at;
  // The documents themselves, and the account page (where a player who won't
  // accept can still close the account), stay reachable.
  const { pathname } = useLocation();
  const gateFree = ['/account', '/terms', '/privacy'].includes(pathname);
  return (
    <AccountContext.Provider value={value}>
      {children}
      <CheckoutConsentDialog open={consentOpen} onClose={() => setConsentOpen(false)} onAgree={checkout} />
      {user && accountState && !closing && !gateFree && accountState.needs_acceptance && (
        <LegalGateDialog state={accountState} onAccepted={refreshAccountState} />
      )}
      {user && accountState && !closing && !gateFree && !accountState.needs_acceptance && accountState.age_check_required && (
        <AgeCheckDialog onDone={refreshAccountState} />
      )}
    </AccountContext.Provider>
  );
}

export function useAccount() {
  const v = useContext(AccountContext);
  if (!v) throw new Error('useAccount needs an AccountProvider');
  return v;
}
