import { useEffect, useState, useCallback } from 'react';
import { useParams, useNavigate } from 'react-router-dom';
import { useAuth } from '@/hooks/useAuth';
import { useDebateTimer } from '@/hooks/useDebateTimer';
import { Button } from '@/components/ui/button';
import { Card, CardContent, CardHeader, CardTitle } from '@/components/ui/card';
import { Textarea } from '@/components/ui/textarea';
import { Badge } from '@/components/ui/badge';
import { Clock, Send, Flag, Handshake, ArrowLeft, CheckCircle, XCircle } from 'lucide-react';
import { supabase } from '@/integrations/supabase/client';
import { useToast } from '@/hooks/use-toast';

interface Debate {
  id: string;
  topic: string;
  player1_id: string;
  player2_id: string;
  player1_side: 'affirm' | 'negate';
  player2_side: 'affirm' | 'negate';
  current_turn: string;
  player1_time_remaining: number;
  player2_time_remaining: number;
  turn_started_at: string | null;
  status: string;
  tie_requested_by: string | null;
  end_requested_by: string | null;
  winner_id: string | null;
  ai_judgment: string | null;
  source: 'ranked' | 'custom';
}

interface Profile {
  user_id: string;
  username: string;
  elo_rating: number;
}

interface Message {
  id: string;
  user_id: string;
  message: string;
  turn_number: number;
  created_at: string;
}

export default function Debate() {
  const { debateId } = useParams();
  const { user } = useAuth();
  const navigate = useNavigate();
  const { toast } = useToast();
  
  const [debate, setDebate] = useState<Debate | null>(null);
  const [profiles, setProfiles] = useState<Record<string, Profile>>({});
  const [messages, setMessages] = useState<Message[]>([]);
  const [currentMessage, setCurrentMessage] = useState('');
  const [loading, setLoading] = useState(true);
  const [messageSending, setMessageSending] = useState(false);
  const [lastSentTurn, setLastSentTurn] = useState<number | null>(null);

  useEffect(() => {
    if (!user || !debateId) {
      navigate('/');
      return;
    }

    fetchDebateData();

    // Store debate ID in sessionStorage for reconnection
    sessionStorage.setItem('currentDebateId', debateId);
    
    // Real-time subscriptions
    const debatesChannel = supabase
      .channel(`debate-${debateId}`)
      .on('postgres_changes', {
        event: '*',
        schema: 'public',
        table: 'debates',
        filter: `id=eq.${debateId}`
      }, handleDebateUpdate)
      .on('postgres_changes', {
        event: 'INSERT',
        schema: 'public',
        table: 'debate_messages',
        filter: `debate_id=eq.${debateId}`
      }, handleNewMessage)
      .subscribe();

    return () => {
      supabase.removeChannel(debatesChannel);
      // Clear debate ID when leaving
      if (debate?.status === 'finished' || debate?.status === 'forfeited') {
        sessionStorage.removeItem('currentDebateId');
      }
    };
  }, [user, debateId, navigate]);

  // Auto-start timer immediately when debate becomes active
  useEffect(() => {
    if (!debate || debate.status !== 'active' || debate.turn_started_at) return;
    
    const startTimer = async () => {
      try {
        const { error } = await supabase
          .from('debates')
          .update({ turn_started_at: new Date().toISOString() })
          .eq('id', debate.id);
        
        if (error) throw error;
      } catch (error) {
        console.error('Error starting timer:', error);
      }
    };

    // Start timer immediately
    startTimer();
  }, [debate?.status, debate?.turn_started_at, debate?.id]);

  // Check for auto-abort conditions on first turn timeout
  useEffect(() => {
    if (!debate || !user || debate.status !== 'active' || !debate.turn_started_at) return;
    
    const isMyTurn = debate.current_turn === user.id;
    if (!isMyTurn) return;

    // Check if this is the first turn for this player
    const myMessages = messages.filter(msg => msg.user_id === user.id);
    const isFirstTurn = myMessages.length === 0;
    
    if (!isFirstTurn) return;

    const currentPlayerTime = debate.current_turn === debate.player1_id 
      ? debate.player1_time_remaining 
      : debate.player2_time_remaining;
    
    // Calculate abort timeout: 2 minutes or half remaining time if less than 2 minutes
    const abortTimeoutMs = Math.min(120000, (currentPlayerTime * 1000) / 2); // 2 minutes or half time
    
    const timer = setTimeout(async () => {
      try {
        // Auto-abort the game
        await supabase
          .from('debates')
          .update({
            status: 'finished',
            winner_id: null,
            ai_judgment: JSON.stringify({
              winner: 'Aborted',
              winner_id: null,
              reasoning: 'Game automatically aborted due to first turn timeout.',
              analysis: {
                player1_analysis: 'Game was aborted due to inactivity on first turn.',
                player2_analysis: 'Game was aborted due to inactivity on first turn.'
              },
              scores: { player1: { total: 0 }, player2: { total: 0 } }
            })
          })
          .eq('id', debate.id);
      } catch (error) {
        console.error('Error auto-aborting debate:', error);
      }
    }, abortTimeoutMs);

    return () => clearTimeout(timer);
  }, [debate, user, messages]);

  const fetchDebateData = async () => {
    if (!debateId) return;
    
    try {
      // Fetch debate
      const { data: debateData, error: debateError } = await supabase
        .from('debates')
        .select('*')
        .eq('id', debateId)
        .single();

      if (debateError) throw debateError;
      setDebate(debateData as Debate);

      // Fetch profiles
      const { data: profilesData, error: profilesError } = await supabase
        .from('profiles')
        .select('*')
        .in('user_id', [debateData.player1_id, debateData.player2_id]);

      if (profilesError) throw profilesError;
      
      const profilesMap = profilesData.reduce((acc, profile) => {
        acc[profile.user_id] = profile;
        return acc;
      }, {} as Record<string, Profile>);
      setProfiles(profilesMap);

      // Fetch messages
      const { data: messagesData, error: messagesError } = await supabase
        .from('debate_messages')
        .select('*')
        .eq('debate_id', debateId)
        .order('turn_number', { ascending: true });

      if (messagesError) throw messagesError;
      setMessages(messagesData);

    } catch (error) {
      console.error('Error fetching debate data:', error);
      toast({
        title: "Error loading debate",
        description: "Please try refreshing the page.",
        variant: "destructive",
      });
    } finally {
      setLoading(false);
    }
  };

  const handleDebateUpdate = (payload: any) => {
    setDebate(payload.new);
  };

  const handleNewMessage = (payload: any) => {
    setMessages(prev => [...prev, payload.new]);
  };

  const handleTimeUp = useCallback(async (playerId: string) => {
    if (!debate || debate.status !== 'active') return;
    
    console.log(`Time up for player ${playerId}`);
    
    try {
      // End debate due to timeout - don't declare winner yet, let AI judge
      const { error } = await supabase
        .from('debates')
        .update({
          status: 'finished',
          ended_at: new Date().toISOString()
          // Don't set winner_id - let AI determine the winner
        })
        .eq('id', debate.id);
        
      if (error) throw error;
      
      // Clear current debate from storage
      sessionStorage.removeItem('currentDebateId');
      
      // Trigger AI judging immediately
      await supabase.functions.invoke('ai-judge', {
        body: { debate_id: debate.id }
      });
      
      toast({
        title: "Time's up!",
        description: "The debate has ended due to timeout. AI is judging...",
        variant: "default",
      });
      
    } catch (error) {
      console.error('Error handling timeout:', error);
    }
  }, [debate, toast]);

  const timerData = useDebateTimer({
    debateId: debateId || '',
    player1Id: debate?.player1_id || '',
    player2Id: debate?.player2_id || '',
    currentTurn: debate?.current_turn || '',
    player1TimeRemaining: debate?.player1_time_remaining || 300,
    player2TimeRemaining: debate?.player2_time_remaining || 300,
    turnStartedAt: debate?.turn_started_at || null,
    status: debate?.status || '',
    userId: user?.id || '',
    onTimeUp: handleTimeUp
  });

  const sendMessage = async () => {
    if (!user || !debate || !currentMessage.trim() || messageSending) return;
    
    if (debate.current_turn !== user.id) {
      toast({
        title: "Not your turn",
        description: "Please wait for your opponent to respond.",
        variant: "destructive",
      });
      return;
    }

    const currentTurnNumber = messages.length + 1;
    
    // Prevent duplicate messages
    if (lastSentTurn === currentTurnNumber) {
      toast({
        title: "Message already sent",
        description: "Please wait for your opponent to respond.",
        variant: "destructive",
      });
      return;
    }

    setMessageSending(true);
    
    try {
      const { error } = await supabase
        .from('debate_messages')
        .insert({
          debate_id: debate.id,
          user_id: user.id,
          message: currentMessage,
          turn_number: currentTurnNumber
        });

      if (error) throw error;

      // Calculate time used by current player
      const turnStartTime = debate.turn_started_at ? new Date(debate.turn_started_at).getTime() : Date.now();
      const timeUsed = Math.floor((Date.now() - turnStartTime) / 1000);
      
      // Update remaining time for current player
      const isPlayer1 = debate.current_turn === debate.player1_id;
      const currentPlayerTimeRemaining = isPlayer1 ? debate.player1_time_remaining : debate.player2_time_remaining;
      const newTimeRemaining = Math.max(0, currentPlayerTimeRemaining - timeUsed);
      
      // Switch turns and update times
      const nextPlayer = debate.current_turn === debate.player1_id 
        ? debate.player2_id 
        : debate.player1_id;
        
      const updateData: any = { 
        current_turn: nextPlayer,
        turn_started_at: new Date().toISOString(),
        end_requested_by: null // Clear any pending end requests when a message is sent
      };
      
      // Update the current player's remaining time
      if (isPlayer1) {
        updateData.player1_time_remaining = newTimeRemaining;
      } else {
        updateData.player2_time_remaining = newTimeRemaining;
      }
        
      const { error: updateError } = await supabase
        .from('debates')
        .update(updateData)
        .eq('id', debate.id);

      if (updateError) throw updateError;

      setCurrentMessage('');
      setLastSentTurn(currentTurnNumber);
      
    } catch (error) {
      console.error('Error sending message:', error);
      toast({
        title: "Failed to send message",
        description: "Please try again.",
        variant: "destructive",
      });
    } finally {
      setMessageSending(false);
    }
  };

  const requestTie = async () => {
    if (!user || !debate) return;
    
    try {
      const { error } = await supabase
        .from('debates')
        .update({ tie_requested_by: user.id })
        .eq('id', debate.id);

      if (error) throw error;
      
      toast({
        title: "Tie requested",
        description: "Waiting for your opponent's response.",
      });
    } catch (error) {
      console.error('Error requesting tie:', error);
    }
  };

  const respondToTie = async (accept: boolean) => {
    if (!user || !debate) return;
    
    try {
      if (accept) {
        // End debate as tie with proper AI judgment
        const { error } = await supabase
          .from('debates')
          .update({
            status: 'finished',
            winner_id: null,
            ai_judgment: JSON.stringify({
              winner: 'Tie',
              winner_id: null,
              reasoning: 'Both users agreed to a tie.',
              analysis: {
                player1_analysis: 'Both participants agreed to end the debate as a tie.',
                player2_analysis: 'Both participants agreed to end the debate as a tie.'
              },
              scores: { player1: { total: 0 }, player2: { total: 0 } }
            }),
            ended_at: new Date().toISOString(),
            tie_requested_by: null,
            result_processed: true
          })
          .eq('id', debate.id);

        if (error) throw error;
        
        // Update Elo for tie
        await supabase.rpc('update_elo_ratings', {
          winner_id: debate.player1_id,
          loser_id: debate.player2_id,
          is_tie: true
        });
        
        toast({
          title: "Debate ended in tie",
          description: "Both players agreed to end the debate.",
        });
        
        setTimeout(() => navigate('/dashboard'), 2000);
      } else {
        // Decline tie
        const { error } = await supabase
          .from('debates')
          .update({ tie_requested_by: null })
          .eq('id', debate.id);

        if (error) throw error;
      }
    } catch (error) {
      console.error('Error responding to tie:', error);
    }
  };

  const requestEnd = async () => {
    if (!user || !debate) return;
    
    try {
      const { error } = await supabase
        .from('debates')
        .update({ end_requested_by: user.id })
        .eq('id', debate.id);

      if (error) throw error;
      
      toast({
        title: "End requested",
        description: "Waiting for your opponent's response.",
      });
    } catch (error) {
      console.error('Error requesting end:', error);
    }
  };

  const respondToEnd = async (accept: boolean) => {
    if (!user || !debate) return;
    
    try {
      if (accept) {
        // End debate early and trigger AI judging
        const { error } = await supabase
          .from('debates')
          .update({ 
            status: 'finished',
            ended_at: new Date().toISOString(),
            end_requested_by: null
          })
          .eq('id', debate.id);

        if (error) throw error;
        
        // Trigger AI judging
        await supabase.functions.invoke('ai-judge', {
          body: { debate_id: debate.id }
        });
        
        toast({
          title: "Debate ended early",
          description: "Both players agreed to end. AI is now judging...",
        });
        
      } else {
        // Decline end request
        const { error } = await supabase
          .from('debates')
          .update({ end_requested_by: null })
          .eq('id', debate.id);

        if (error) throw error;
      }
    } catch (error) {
      console.error('Error responding to end request:', error);
    }
  };

  const abortGame = async () => {
    if (!user || !debate) return;
    
    try {
      await supabase
        .from('debates')
        .update({
          status: 'finished',
          winner_id: null,
          ai_judgment: JSON.stringify({
            winner: 'Aborted',
            winner_id: null,
            reasoning: `Game aborted by ${profiles[user.id]?.username || 'player'}.`,
            analysis: {
              player1_analysis: 'Game was manually aborted before completion.',
              player2_analysis: 'Game was manually aborted before completion.'
            },
            scores: { player1: { total: 0 }, player2: { total: 0 } }
          })
        })
        .eq('id', debate.id);
        
      toast({
        title: "Game aborted",
        description: "The game has been aborted.",
      });
    } catch (error) {
      console.error('Error aborting game:', error);
      toast({
        title: "Error",
        description: "Failed to abort game.",
        variant: "destructive"
      });
    }
  };

  const forfeit = async () => {
    if (!user || !debate) return;
    
    try {
      const winner = debate.player1_id === user.id ? debate.player2_id : debate.player1_id;
      
      const { error } = await supabase
        .from('debates')
        .update({ 
          status: 'forfeited',
          winner_id: winner,
          ended_at: new Date().toISOString()
        })
        .eq('id', debate.id);

      if (error) throw error;
      
      // Update Elo for forfeit only in ranked games
      if (debate.source === 'ranked') {
        await supabase.rpc('update_elo_ratings', {
          winner_id: winner,
          loser_id: user.id,
          is_tie: false
        });
      }
      
      toast({
        title: "Debate forfeited",
        description: "You have forfeited the debate.",
        variant: "destructive",
      });
      
      setTimeout(() => navigate('/dashboard'), 2000);
    } catch (error) {
      console.error('Error forfeiting:', error);
    }
  };

  if (loading) {
    return (
      <div className="min-h-screen bg-background flex items-center justify-center">
        <div className="animate-spin rounded-full h-8 w-8 border-b-2 border-accent"></div>
      </div>
    );
  }

  if (!debate || !user) {
    return (
      <div className="min-h-screen bg-background flex items-center justify-center">
        <p className="text-muted-foreground">Debate not found</p>
      </div>
    );
  }

  const isMyTurn = timerData.isMyTurn;
  const opponent = debate.player1_id === user.id ? profiles[debate.player2_id] : profiles[debate.player1_id];
  const myProfile = profiles[user.id];
  const myTimeRemaining = debate.player1_id === user.id ? timerData.player1Time : timerData.player2Time;
  const opponentTimeRemaining = debate.player1_id === user.id ? timerData.player2Time : timerData.player1Time;

  // Calculate Elo changes for display
  const getEloChange = () => {
    // Simple Elo calculation estimate (actual calculation is done server-side)
    const myElo = myProfile?.elo_rating || 1200;
    const opponentElo = opponent?.elo_rating || 1200;
    const expectedScore = 1 / (1 + Math.pow(10, (opponentElo - myElo) / 400));
    const kFactor = 32;
    
    if (debate.winner_id === user.id) {
      return Math.round(kFactor * (1 - expectedScore));
    } else if (debate.winner_id && debate.winner_id !== user.id) {
      return -Math.round(kFactor * expectedScore);
    }
    return 0; // Tie
  };

  // Show result if debate is finished
  if (debate.status === 'finished' || debate.status === 'forfeited') {
    let resultMessage = "Debate Completed";
    let resultIcon = null;
    const eloChange = getEloChange();
    
    if (debate.status === 'forfeited') {
      if (debate.winner_id === user.id) {
        resultMessage = `🎉 ${opponent?.username || 'Your opponent'} forfeited!`;
        resultIcon = <CheckCircle className="h-8 w-8 text-green-500" />;
      } else {
        resultMessage = "You forfeited the debate";
        resultIcon = <XCircle className="h-8 w-8 text-red-500" />;
      }
    } else if (debate.winner_id === user.id) {
      resultMessage = `🎉 ${myProfile?.username || 'You'} wins the debate!`;
      resultIcon = <CheckCircle className="h-8 w-8 text-green-500" />;
    } else if (debate.winner_id && debate.winner_id !== user.id) {
      resultMessage = `${opponent?.username || 'Your opponent'} wins the debate`;
      resultIcon = <XCircle className="h-8 w-8 text-red-500" />;
    } else if (debate.winner_id === null && debate.ai_judgment) {
      // Only show tie if explicitly judged as tie
      resultMessage = "It's a Tie!";
      resultIcon = <Handshake className="h-8 w-8 text-yellow-500" />;
    } else {
      // Still waiting for judgment
      resultMessage = "Judging debate...";
      resultIcon = <div className="animate-spin rounded-full h-8 w-8 border-b-2 border-accent"></div>;
    }

    return (
      <div className="min-h-screen bg-background flex items-center justify-center">
        <Card className="max-w-md mx-auto">
          <CardContent className="text-center p-8">
            <div className="mb-4 flex justify-center">
              {resultIcon}
            </div>
            <h2 className="text-2xl font-bold mb-4">{resultMessage}</h2>
            
            {/* Elo Change Display - Only for ranked games */}
            {debate.source === 'ranked' && eloChange !== 0 && (
              <div className="mb-4">
                <span className={`text-lg font-semibold ${eloChange > 0 ? 'text-green-500' : 'text-red-500'}`}>
                  {eloChange > 0 ? '+' : ''}{eloChange} Elo
                </span>
              </div>
            )}
            
            {/* Custom Game Notice */}
            {debate.source === 'custom' && (
              <div className="mb-4">
                <span className="text-sm text-muted-foreground">
                  Custom Game — Elo not affected
                </span>
              </div>
            )}
            
            {debate.ai_judgment && debate.status !== 'forfeited' && (
              <div className="text-left space-y-2 mb-6">
                <h3 className="font-semibold">AI Analysis:</h3>
                <div className="text-sm text-muted-foreground">
                  {(() => {
                    try {
                      const judgment = JSON.parse(debate.ai_judgment);
                      let reasoning = judgment.reasoning || judgment.analysis?.reasoning || 'Analysis completed.';
                      
                      // Replace Player 1/2 with actual usernames
                      if (myProfile && opponent) {
                        const player1Profile = debate.player1_id === user.id ? myProfile : opponent;
                        const player2Profile = debate.player1_id === user.id ? opponent : myProfile;
                        
                        reasoning = reasoning
                          .replace(/Player 1/g, player1Profile.username)
                          .replace(/Player 2/g, player2Profile.username);
                      }
                      
                      return reasoning;
                    } catch {
                      return 'Analysis completed.';
                    }
                  })()}
                </div>
              </div>
            )}
            
            {debate.status === 'forfeited' && debate.winner_id === user.id && (
              <div className="text-left space-y-2 mb-6">
                <div className="text-sm text-muted-foreground">
                  Your opponent forfeited the debate.
                </div>
              </div>
            )}
            
            {debate.ai_judgment && debate.status !== 'forfeited' && (
              <Button 
                onClick={() => navigate(`/judgment/${debate.id}`)} 
                variant="outline" 
                className="w-full mb-4"
              >
                View Full Judgment
              </Button>
            )}
            
            <Button onClick={() => navigate('/dashboard')} className="w-full">
              Return to Dashboard
            </Button>
          </CardContent>
        </Card>
      </div>
    );
  }

  return (
    <div className="min-h-screen bg-background">
      <header className="border-b border-border bg-card">
        <div className="container mx-auto px-4 py-4 flex items-center justify-between">
          <Button variant="ghost" size="sm" onClick={() => navigate('/dashboard')}>
            <ArrowLeft className="h-4 w-4 mr-2" />
            Back
          </Button>
          <Badge variant={isMyTurn ? "default" : "secondary"}>
            {isMyTurn ? "Your Turn" : "Opponent's Turn"}
          </Badge>
        </div>
      </header>

      <div className="container mx-auto px-4 py-6">
        {/* Players Info */}
        <div className="grid md:grid-cols-2 gap-4 mb-6">
          <Card>
            <CardContent className="p-4">
              <div className="flex justify-between items-center">
                <div>
                  <div className="flex items-center gap-2">
                    <h3 className="font-semibold">{myProfile?.username}</h3>
                    <Badge variant="outline" className="text-xs">
                      {debate.player1_id === user.id 
                        ? (debate.player1_side === 'affirm' ? 'Affirm' : 'Negate')
                        : (debate.player2_side === 'affirm' ? 'Affirm' : 'Negate')
                      }
                    </Badge>
                  </div>
                  <p className="text-sm text-muted-foreground">Elo: {myProfile?.elo_rating}</p>
                </div>
                <div className="text-right">
                  <div className={`flex items-center gap-1 text-sm ${
                    isMyTurn ? 'text-accent font-bold' : ''
                  }`}>
                    <Clock className="h-4 w-4" />
                    {timerData.formatTime(myTimeRemaining)}
                  </div>
                </div>
              </div>
            </CardContent>
          </Card>
          
          <Card>
            <CardContent className="p-4">
              <div className="flex justify-between items-center">
                <div>
                  <div className="flex items-center gap-2">
                    <h3 className="font-semibold">{opponent?.username}</h3>
                    <Badge variant="outline" className="text-xs">
                      {debate.player1_id === user.id 
                        ? (debate.player2_side === 'affirm' ? 'Affirm' : 'Negate')
                        : (debate.player1_side === 'affirm' ? 'Affirm' : 'Negate')
                      }
                    </Badge>
                  </div>
                  <p className="text-sm text-muted-foreground">Elo: {opponent?.elo_rating}</p>
                </div>
                <div className="text-right">
                  <div className={`flex items-center gap-1 text-sm ${
                    !isMyTurn && debate.current_turn === opponent?.user_id ? 'text-accent font-bold' : ''
                  }`}>
                    <Clock className="h-4 w-4" />
                    {timerData.formatTime(opponentTimeRemaining)}
                  </div>
                </div>
              </div>
            </CardContent>
          </Card>
        </div>

        {/* Topic */}
        <Card className="mb-6">
          <CardHeader>
            <CardTitle className="text-center">
              <span className="text-accent">Topic:</span> {debate.topic}
            </CardTitle>
          </CardHeader>
        </Card>

        {/* Messages */}
        <Card className="mb-6">
          <CardHeader>
            <CardTitle>Debate Messages</CardTitle>
          </CardHeader>
          <CardContent className="space-y-4 max-h-96 overflow-y-auto">
            {messages.length === 0 ? (
              <p className="text-muted-foreground text-center py-8">
                No messages yet. {isMyTurn ? "You start!" : "Waiting for opponent..."}
              </p>
            ) : (
              messages.map((message) => {
                const isMyMessage = message.user_id === user.id;
                const sender = profiles[message.user_id];
                return (
                  <div
                    key={message.id}
                    className={`p-4 rounded-lg ${
                      isMyMessage ? 'bg-accent/20 ml-auto' : 'bg-muted'
                    } max-w-[80%]`}
                  >
                    <div className="flex justify-between items-start mb-2">
                      <span className="font-semibold text-sm">
                        {sender?.username} (Turn {message.turn_number})
                      </span>
                      <span className="text-xs text-muted-foreground">
                        {new Date(message.created_at).toLocaleTimeString()}
                      </span>
                    </div>
                    <p className="text-sm">{message.message}</p>
                  </div>
                );
              })
            )}
          </CardContent>
        </Card>

        {/* Actions */}
        <div className="space-y-4">
          {/* Message Input */}
          {debate.status === 'active' && (
            <Card>
              <CardContent className="p-4">
                <div className="space-y-4">
                  <Textarea
                    value={currentMessage}
                    onChange={(e) => setCurrentMessage(e.target.value)}
                    placeholder={isMyTurn ? "Type your argument..." : "Wait for your turn..."}
                    disabled={!isMyTurn}
                    rows={3}
                  />
                  <div className="flex justify-between items-center">
                    <div className="flex gap-2">
                      {/* Show abort button only if user hasn't made their first move */}
                      {(() => {
                        const myMessages = messages.filter(msg => msg.user_id === user.id);
                        const canAbort = myMessages.length === 0;
                        
                        return canAbort ? (
                          <Button
                            onClick={abortGame}
                            variant="outline"
                            size="sm"
                          >
                            Abort Game
                          </Button>
                        ) : null;
                      })()}
                      
                      {debate.end_requested_by && debate.end_requested_by !== user.id && (
                        <div className="flex gap-2">
                          <Button
                            onClick={() => respondToEnd(true)}
                            variant="outline"
                            size="sm"
                          >
                            Accept End
                          </Button>
                          <Button
                            onClick={() => respondToEnd(false)}
                            variant="outline"
                            size="sm"
                          >
                            Decline End
                          </Button>
                        </div>
                      )}
                      
                      {!debate.end_requested_by && (
                        <Button
                          onClick={requestEnd}
                          variant="outline"
                          size="sm"
                        >
                          <Flag className="h-4 w-4 mr-2" />
                          Request End
                        </Button>
                      )}
                      
                      <Button
                        onClick={forfeit}
                        variant="destructive"
                        size="sm"
                      >
                        <Flag className="h-4 w-4 mr-2" />
                        Forfeit
                      </Button>
                    </div>
                    
                    <Button
                      onClick={sendMessage}
                      disabled={!isMyTurn || !currentMessage.trim() || messageSending}
                    >
                      <Send className="h-4 w-4 mr-2" />
                      {messageSending ? 'Sending...' : 'Send'}
                    </Button>
                  </div>
                </div>
              </CardContent>
            </Card>
          )}
        </div>
      </div>
    </div>
  );
}