import { useCallback, useEffect, useState } from 'react';
import { useAuth } from '@/hooks/useAuth';
import { useDebateStatus } from '@/hooks/useDebateStatus';
import { useNavigate, useSearchParams } from 'react-router-dom';
import { Button } from '@/components/ui/button';
import { Card, CardContent, CardHeader, CardTitle } from '@/components/ui/card';
import { Badge } from '@/components/ui/badge';
import { Crown, Zap, Users, Trophy, Star, Link, History as HistoryIcon } from 'lucide-react';
import { supabase } from '@/integrations/supabase/client';
import CustomGameModal from '@/components/CustomGameModal';
import { useToast } from '@/hooks/use-toast';

interface UserProfile {
  username: string;
  elo_rating: number;
  debates_today: number;
  total_debates: number;
  wins: number;
  losses: number;
  ties: number;
  is_premium: boolean;
}

export default function Dashboard() {
  const { user, signOut, checkSubscription } = useAuth();
  const navigate = useNavigate();
  const [searchParams, setSearchParams] = useSearchParams();
  const { toast } = useToast();
  useDebateStatus(); // Auto-redirect to active debates
  const [profile, setProfile] = useState<UserProfile | null>(null);
  const [loading, setLoading] = useState(true);
  const [showCustomGameModal, setShowCustomGameModal] = useState(false);

  const fetchProfile = useCallback(async () => {
    try {
      // Today's count is computed by the server (it resets daily).
      const { data, error } = await supabase.rpc('get_my_profile');
      if (error) throw error;
      setProfile(data);
    } catch (error) {
      console.error('Error fetching profile:', error);
    } finally {
      setLoading(false);
    }
  }, []);

  useEffect(() => {
    fetchProfile();
  }, [fetchProfile]);

  const refreshSubscription = useCallback(async (checkoutSessionId?: string) => {
    const result = await checkSubscription(checkoutSessionId);
    await fetchProfile();
    return result;
  }, [checkSubscription, fetchProfile]);

  // Back from Stripe Checkout: confirm this checkout with Stripe right away
  // (the webhook may not have arrived yet) and show the new plan.
  const checkoutSession = searchParams.get('session_id');
  useEffect(() => {
    if (!checkoutSession) return;
    setSearchParams({}, { replace: true });
    refreshSubscription(checkoutSession).then((result) =>
      toast(result?.subscribed
        ? { title: 'Welcome to Premium!', description: 'Unlimited debates are unlocked.' }
        : { title: 'Payment received', description: 'Your plan will update in a moment. Use Refresh Status if it does not.' }),
    );
  }, [checkoutSession, setSearchParams, refreshSubscription, toast]);

  const upgradeToPremium = async () => {
    if (!user) return;

    try {
      const { data, error } = await supabase.functions.invoke('create-checkout');

      if (error) {
        // 409: already subscribed (e.g. paid in another tab). Show the plan.
        if ((error as { context?: Response }).context?.status === 409) {
          await refreshSubscription();
          toast({ title: 'You already have Premium' });
          return;
        }
        throw error;
      }

      if (data?.url) {
        window.location.assign(data.url);
      }
    } catch (error) {
      console.error('Checkout error:', error);
      toast({
        title: "Error",
        description: "Failed to start checkout",
        variant: "destructive",
      });
    }
  };

  const manageSubscription = async () => {
    if (!user) return;

    try {
      const { data, error } = await supabase.functions.invoke('customer-portal');
      if (error) throw error;

      if (data?.url) {
        window.open(data.url, '_blank');
      }
    } catch (error) {
      console.error('Portal error:', error);
      toast({
        title: "Error",
        description: "Couldn't open subscription settings. Please try again.",
        variant: "destructive",
      });
    }
  };

  const enterDebate = () => {
    navigate('/debate-entry');
  };

  if (loading) {
    return (
      <div className="min-h-screen bg-background flex items-center justify-center">
        <div className="animate-spin rounded-full h-8 w-8 border-b-2 border-accent"></div>
      </div>
    );
  }

  if (!profile) {
    return (
      <div className="min-h-screen bg-background flex items-center justify-center">
        <p className="text-muted-foreground">Profile not found</p>
      </div>
    );
  }

  const canDebateToday = profile.is_premium || profile.debates_today < 5;
  const winRate = profile.total_debates > 0 ? Math.round((profile.wins / profile.total_debates) * 100) : 0;
  const actualDebatesUsed = Math.min(profile.debates_today, 5);

  return (
    <div className="min-h-screen bg-background">
      {/* Header */}
      <header className="border-b border-border bg-card">
        <div className="container mx-auto px-4 py-4 flex justify-between items-center">
          <h1 className="text-2xl font-bold text-accent">Dialectic</h1>
          <div className="flex items-center gap-4">
            <div className="text-sm">
              <span className="text-muted-foreground">Welcome back, </span>
              <span className="font-semibold text-foreground">{profile.username}</span>
            </div>
            <Button variant="outline" onClick={signOut}>
              Sign Out
            </Button>
          </div>
        </div>
      </header>

      <div className="container mx-auto px-4 py-8">
        <div className="grid lg:grid-cols-3 gap-8">
          {/* Profile Stats */}
          <div className="lg:col-span-2 space-y-6">
            <Card>
              <CardHeader>
                <div className="flex flex-wrap items-center justify-between gap-2">
                  <CardTitle className="flex items-center gap-2">
                    <Trophy className="h-5 w-5 text-accent" />
                    Your Stats
                  </CardTitle>
                  <div className="flex gap-2">
                    <Button variant="outline" size="sm" onClick={() => navigate('/leaderboard')}>
                      <Trophy className="h-4 w-4 mr-2" />
                      Leaderboard
                    </Button>
                    <Button variant="outline" size="sm" onClick={() => navigate('/history')}>
                      <HistoryIcon className="h-4 w-4 mr-2" />
                      History
                    </Button>
                  </div>
                </div>
              </CardHeader>
              <CardContent className="grid sm:grid-cols-2 md:grid-cols-4 gap-4">
                <div className="text-center">
                  <div className="text-2xl font-bold text-accent">{profile.elo_rating}</div>
                  <div className="text-sm text-muted-foreground">Elo Rating</div>
                </div>
                <div className="text-center">
                  <div className="text-2xl font-bold text-foreground">{profile.total_debates}</div>
                  <div className="text-sm text-muted-foreground">Total Debates</div>
                </div>
                <div className="text-center">
                  <div className="text-2xl font-bold text-green-400">{winRate}%</div>
                  <div className="text-sm text-muted-foreground">Win Rate</div>
                </div>
                <div className="text-center">
                  <div className="text-2xl font-bold text-foreground">
                    {profile.is_premium ? profile.debates_today : `${actualDebatesUsed}/5`}
                  </div>
                  <div className="text-sm text-muted-foreground">
                    {profile.is_premium ? 'Debates Today (Unlimited)' : 'Today'}
                  </div>
                </div>
              </CardContent>
            </Card>

            <Card>
              <CardHeader>
                <CardTitle className="flex items-center gap-2">
                  <Users className="h-5 w-5 text-accent" />
                  Game Modes
                </CardTitle>
              </CardHeader>
              <CardContent>
                <div className="space-y-4">
                  <div className="flex items-center justify-between p-4 rounded-lg border border-border bg-muted/30">
                    <div>
                      <h3 className="font-semibold text-foreground">Ranked Mode</h3>
                      <p className="text-sm text-muted-foreground">
                        Compete against players of similar skill level
                      </p>
                    </div>
                    <Button 
                      onClick={enterDebate}
                      disabled={!canDebateToday}
                      className="w-36"
                    >
                      {!canDebateToday ? `Limit Reached (${actualDebatesUsed}/5)` : 'Start Debate'}
                    </Button>
                  </div>
                  
                  <div className="flex items-center justify-between p-4 rounded-lg border border-border bg-muted/30">
                    <div>
                      <h3 className="font-semibold text-foreground">Custom Game</h3>
                      <p className="text-sm text-muted-foreground">
                        Create a private debate and invite a friend via link
                      </p>
                    </div>
                    <Button 
                      onClick={() => setShowCustomGameModal(true)}
                      variant="outline"
                      className="min-w-[120px]"
                    >
                      <Link className="h-4 w-4 mr-2" />
                      Create Game
                    </Button>
                  </div>
                </div>
              </CardContent>
            </Card>
          </div>

          {/* Subscription Status */}
          <div className="space-y-6">
            <Card>
              <CardHeader>
                <CardTitle className="flex items-center gap-2">
                  {profile.is_premium ? (
                    <>
                      <Crown className="h-5 w-5 text-yellow-500" />
                      Premium
                    </>
                  ) : (
                    <>
                      <Star className="h-5 w-5 text-accent" />
                      Free Plan
                    </>
                  )}
                </CardTitle>
              </CardHeader>
              <CardContent className="space-y-4">
                {profile.is_premium ? (
                  <div>
                    <Badge variant="secondary" className="bg-yellow-500/20 text-yellow-500 border-yellow-500/30">
                      Dialectic Premium Active
                    </Badge>
                    <div className="mt-4 space-y-2 text-sm text-muted-foreground">
                      <div className="flex items-center gap-2">
                        <Zap className="h-4 w-4" />
                        Unlimited debates
                      </div>
                      <div className="flex items-center gap-2">
                        <Star className="h-4 w-4" />
                        Ad-free experience
                      </div>
                    </div>
                    <Button 
                      onClick={manageSubscription}
                      variant="outline"
                      className="w-full mt-4"
                    >
                      Manage Subscription
                    </Button>
                  </div>
                 ) : (
                   <div>
                     <div className="space-y-2 text-sm text-muted-foreground mb-4">
                       <div>• 5 debates per day</div>
                       <div>• Ads between debates</div>
                     </div>
                     <p className="text-sm font-medium mb-2">Dialectic Premium - $15/month</p>
                     <Button onClick={upgradeToPremium} className="w-full mb-2">
                       Upgrade to Premium
                     </Button>
                     <Button 
                       onClick={() => refreshSubscription()}
                       variant="ghost" 
                       size="sm" 
                       className="w-full text-xs"
                     >
                       🔄 Refresh Status
                     </Button>
                   </div>
                 )}
              </CardContent>
            </Card>

            {!canDebateToday && (
              <Card className="border-amber-500/50 bg-amber-500/10">
                <CardContent className="pt-6">
                  <div className="text-center space-y-2">
                    <p className="text-sm font-medium">Daily Limit Reached</p>
                    <p className="text-xs text-muted-foreground">
                      You've used all 5 free debates today ({actualDebatesUsed}/5). Upgrade to Premium for unlimited debates!
                    </p>
                    <Button onClick={upgradeToPremium} size="sm" className="w-full">
                      Upgrade Now
                    </Button>
                  </div>
                </CardContent>
              </Card>
            )}
          </div>
        </div>
      </div>
      
      <CustomGameModal 
        open={showCustomGameModal} 
        onOpenChange={setShowCustomGameModal} 
      />
    </div>
  );
}