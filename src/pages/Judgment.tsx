import { useEffect, useState } from 'react';
import { useParams, useNavigate } from 'react-router-dom';
import { useAuth } from '@/hooks/useAuth';
import { Card, CardContent, CardHeader, CardTitle } from '@/components/ui/card';
import { Button } from '@/components/ui/button';
import { Badge } from '@/components/ui/badge';
import { ArrowLeft, Trophy, TrendingDown, MessageSquare } from 'lucide-react';
import { supabase } from '@/integrations/supabase/client';
import { useToast } from '@/hooks/use-toast';

interface Debate {
  id: string;
  topic: string;
  player1_id: string;
  player2_id: string;
  winner_id: string | null;
  ai_judgment: string | null;
  status: string;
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

interface AIJudgment {
  winner: string;
  winner_id: string | null;
  reasoning: string;
  analysis: {
    player1_analysis?: any;
    player2_analysis?: any;
  };
  scores?: {
    player1: { total: number };
    player2: { total: number };
  };
}

export default function Judgment() {
  const { debateId } = useParams();
  const navigate = useNavigate();
  const { user } = useAuth();
  const { toast } = useToast();

  const [debate, setDebate] = useState<Debate | null>(null);
  const [profiles, setProfiles] = useState<Record<string, Profile>>({});
  const [messages, setMessages] = useState<Message[]>([]);
  const [judgment, setJudgment] = useState<AIJudgment | null>(null);
  const [loading, setLoading] = useState(true);

  useEffect(() => {
    if (!user || !debateId) {
      navigate('/');
      return;
    }

    fetchJudgmentData();
  }, [user, debateId, navigate]);

  const fetchJudgmentData = async () => {
    if (!debateId) return;
    
    try {
      // Fetch debate
      const { data: debateData, error: debateError } = await supabase
        .from('debates')
        .select('*')
        .eq('id', debateId)
        .single();

      if (debateError) throw debateError;
      setDebate(debateData);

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

      // Parse AI judgment
      if (debateData.ai_judgment) {
        try {
          const parsedJudgment = JSON.parse(debateData.ai_judgment);
          setJudgment(parsedJudgment);
        } catch (error) {
          console.error('Error parsing AI judgment:', error);
        }
      }

    } catch (error) {
      console.error('Error fetching judgment data:', error);
      toast({
        title: "Error loading judgment",
        description: "Please try refreshing the page.",
        variant: "destructive",
      });
    } finally {
      setLoading(false);
    }
  };

  const getSelectedQuotes = () => {
    if (!messages.length || !judgment) return [];
    
    // Select meaningful quotes that illustrate different aspects
    const quotes = [];
    const player1Messages = messages.filter(m => m.user_id === debate?.player1_id);
    const player2Messages = messages.filter(m => m.user_id === debate?.player2_id);
    
    // Get first strong argument from each player
    if (player1Messages.length > 0) {
      quotes.push({
        ...player1Messages[0],
        context: "Opening argument"
      });
    }
    
    if (player2Messages.length > 0) {
      quotes.push({
        ...player2Messages[0],
        context: "Counter-argument"
      });
    }
    
    // Get a later exchange if available
    if (player1Messages.length > 1) {
      quotes.push({
        ...player1Messages[Math.min(1, player1Messages.length - 1)],
        context: "Follow-up response"
      });
    }
    
    if (player2Messages.length > 1) {
      quotes.push({
        ...player2Messages[Math.min(1, player2Messages.length - 1)],
        context: "Rebuttal"
      });
    }
    
    return quotes.slice(0, 4); // Limit to 4 quotes max
  };

  if (loading) {
    return (
      <div className="min-h-screen bg-background flex items-center justify-center">
        <div className="animate-spin rounded-full h-8 w-8 border-b-2 border-accent"></div>
      </div>
    );
  }

  if (!debate || !judgment) {
    return (
      <div className="min-h-screen bg-background flex items-center justify-center">
        <Card className="max-w-md mx-auto">
          <CardContent className="text-center p-8">
            <p className="text-muted-foreground">Judgment not available or still processing.</p>
            <Button onClick={() => navigate('/dashboard')} className="mt-4">
              Return to Dashboard
            </Button>
          </CardContent>
        </Card>
      </div>
    );
  }

  const player1Profile = profiles[debate.player1_id];
  const player2Profile = profiles[debate.player2_id];
  const winnerProfile = debate.winner_id ? profiles[debate.winner_id] : null;
  const loserProfile = debate.winner_id ? profiles[debate.winner_id === debate.player1_id ? debate.player2_id : debate.player1_id] : null;
  const selectedQuotes = getSelectedQuotes();

  // Replace Player 1/2 with usernames in judgment text
  const formatJudgmentText = (text: string) => {
    if (!player1Profile || !player2Profile) return text;
    return text
      .replace(/Player 1/g, player1Profile.username)
      .replace(/Player 2/g, player2Profile.username);
  };

  return (
    <div className="min-h-screen bg-background">
      <header className="border-b border-border bg-card">
        <div className="container mx-auto px-4 py-4">
          <Button variant="ghost" size="sm" onClick={() => navigate('/dashboard')}>
            <ArrowLeft className="h-4 w-4 mr-2" />
            Back to Dashboard
          </Button>
        </div>
      </header>

      <div className="container mx-auto px-4 py-6 max-w-4xl">
        {/* Header */}
        <div className="text-center mb-8">
          <h1 className="text-3xl font-bold mb-2">Debate Judgment</h1>
          <p className="text-muted-foreground">{debate.topic}</p>
        </div>

        {/* Winner Section */}
        {winnerProfile && (
          <Card className="mb-8">
            <CardHeader>
              <CardTitle className="flex items-center gap-2">
                <Trophy className="h-5 w-5 text-yellow-500" />
                Why {winnerProfile.username} Won
              </CardTitle>
            </CardHeader>
            <CardContent>
              <div className="space-y-4">
                <p className="text-foreground leading-relaxed">
                  {formatJudgmentText(judgment.reasoning)}
                </p>
                {judgment.analysis?.player1_analysis && judgment.analysis?.player2_analysis && (
                  <div className="bg-muted/50 p-4 rounded-lg">
                    <h4 className="font-semibold mb-2">Key Strengths:</h4>
                    <p className="text-sm text-muted-foreground">
                      {formatJudgmentText(
                        typeof judgment.analysis[debate.winner_id === debate.player1_id ? 'player1_analysis' : 'player2_analysis'] === 'string'
                          ? judgment.analysis[debate.winner_id === debate.player1_id ? 'player1_analysis' : 'player2_analysis']
                          : JSON.stringify(judgment.analysis[debate.winner_id === debate.player1_id ? 'player1_analysis' : 'player2_analysis'])
                      )}
                    </p>
                  </div>
                )}
              </div>
            </CardContent>
          </Card>
        )}

        {/* Loser Improvement Section */}
        {loserProfile && judgment.analysis && (
          <Card className="mb-8">
            <CardHeader>
              <CardTitle className="flex items-center gap-2">
                <TrendingDown className="h-5 w-5 text-blue-500" />
                What {loserProfile.username} Could Have Improved
              </CardTitle>
            </CardHeader>
            <CardContent>
              <div className="bg-muted/50 p-4 rounded-lg">
                <p className="text-sm text-muted-foreground">
                  {formatJudgmentText(
                    typeof judgment.analysis[debate.winner_id === debate.player1_id ? 'player2_analysis' : 'player1_analysis'] === 'string'
                      ? judgment.analysis[debate.winner_id === debate.player1_id ? 'player2_analysis' : 'player1_analysis']
                      : JSON.stringify(judgment.analysis[debate.winner_id === debate.player1_id ? 'player2_analysis' : 'player1_analysis'])
                  )}
                </p>
              </div>
            </CardContent>
          </Card>
        )}

        {/* Tie Section */}
        {!debate.winner_id && (
          <Card className="mb-8">
            <CardHeader>
              <CardTitle className="flex items-center gap-2">
                <Trophy className="h-5 w-5 text-yellow-500" />
                It's a Tie!
              </CardTitle>
            </CardHeader>
            <CardContent>
              <p className="text-foreground leading-relaxed">
                {formatJudgmentText(judgment.reasoning)}
              </p>
            </CardContent>
          </Card>
        )}

        {/* Quoted Examples */}
        {selectedQuotes.length > 0 && (
          <Card className="mb-8">
            <CardHeader>
              <CardTitle className="flex items-center gap-2">
                <MessageSquare className="h-5 w-5 text-accent" />
                Quoted Examples from the Debate
              </CardTitle>
            </CardHeader>
            <CardContent className="space-y-6">
              {selectedQuotes.map((quote, index) => {
                const sender = profiles[quote.user_id];
                return (
                  <div key={quote.id} className="border-l-4 border-accent/30 pl-4">
                    <div className="flex items-center gap-2 mb-2">
                      <Badge variant="outline" className="text-xs">
                        {sender?.username} - Turn {quote.turn_number}
                      </Badge>
                      <span className="text-xs text-muted-foreground">
                        {(quote as any).context}
                      </span>
                    </div>
                    <blockquote className="text-sm italic text-foreground/90 leading-relaxed">
                      "{quote.message}"
                    </blockquote>
                  </div>
                );
              })}
            </CardContent>
          </Card>
        )}

        {/* Scores Section */}
        {judgment.scores && (
          <Card className="mb-8">
            <CardHeader>
              <CardTitle>Detailed Scores</CardTitle>
            </CardHeader>
            <CardContent>
              <div className="grid md:grid-cols-2 gap-4">
                <div className="space-y-2">
                  <h4 className="font-semibold">{player1Profile?.username}</h4>
                  <div className="text-2xl font-bold text-accent">
                    {judgment.scores.player1.total}/50
                  </div>
                </div>
                <div className="space-y-2">
                  <h4 className="font-semibold">{player2Profile?.username}</h4>
                  <div className="text-2xl font-bold text-accent">
                    {judgment.scores.player2.total}/50
                  </div>
                </div>
              </div>
            </CardContent>
          </Card>
        )}

        {/* Navigation */}
        <div className="text-center">
          <Button onClick={() => navigate(`/debate/${debateId}`)} variant="outline" className="mr-4">
            Back to Debate
          </Button>
          <Button onClick={() => navigate('/dashboard')}>
            Return to Dashboard
          </Button>
        </div>
      </div>
    </div>
  );
}