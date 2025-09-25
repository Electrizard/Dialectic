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
  criteria_assessments?: {
    player1: {
      clarity: "Exemplary" | "Adequate" | "Weak";
      relevance: "Exemplary" | "Adequate" | "Weak";
      coherence: "Exemplary" | "Adequate" | "Weak";
      responsiveness: "Exemplary" | "Adequate" | "Weak";
      justification: "Exemplary" | "Adequate" | "Weak";
      logical_validity: "Exemplary" | "Adequate" | "Weak";
    };
    player2: {
      clarity: "Exemplary" | "Adequate" | "Weak";
      relevance: "Exemplary" | "Adequate" | "Weak";
      coherence: "Exemplary" | "Adequate" | "Weak";
      responsiveness: "Exemplary" | "Adequate" | "Weak";
      justification: "Exemplary" | "Adequate" | "Weak";
      logical_validity: "Exemplary" | "Adequate" | "Weak";
    };
  };
  detailed_analysis?: {
    player1_strengths: string;
    player1_weaknesses: string;
    player2_strengths: string;
    player2_weaknesses: string;
    overall_assessment: string;
  };
  minimum_standards_met?: {
    player1: boolean;
    player2: boolean;
  };
  philosophical_analysis?: {
    player1_reconstructed_argument: string;
    player2_reconstructed_argument: string;
    fallacies_detected: string[];
    key_philosophical_tensions: string;
  };
  // Legacy format support
  analysis?: {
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
        .maybeSingle();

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
          console.log('Parsed AI judgment:', parsedJudgment);
          
          // Normalize the judgment to ensure it has the expected structure
          const normalizedJudgment: AIJudgment = {
            winner: parsedJudgment.verdict?.winner || parsedJudgment.winner || "No clear winner",
            winner_id: parsedJudgment.winner_id || null,
            reasoning: parsedJudgment.verdict?.reasoning || parsedJudgment.reasoning || "No reasoning provided",
            criteria_assessments: parsedJudgment.criteria_assessments || parsedJudgment.criteria || null,
            detailed_analysis: parsedJudgment.detailed_analysis || parsedJudgment.analysis || null,
            minimum_standards_met: parsedJudgment.minimum_standards_met || null,
            philosophical_analysis: parsedJudgment.philosophical_analysis || null,
            // Legacy support
            analysis: parsedJudgment.analysis || null,
            scores: parsedJudgment.scores || null
          };
          setJudgment(normalizedJudgment);
        } catch (error) {
          console.error('Error parsing AI judgment:', error);
          // Set a fallback judgment structure
          setJudgment({
            winner: "No clear winner",
            winner_id: null,
            reasoning: "Unable to parse judgment data"
          });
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

  // Get badge variant based on assessment value
  const getAssessmentVariant = (assessment: string): "default" | "secondary" | "destructive" | "outline" => {
    switch (assessment) {
      case "Exemplary":
        return "default";
      case "Adequate":
        return "secondary";
      case "Weak":
        return "destructive";
      default:
        return "outline";
    }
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

        {/* Main Judgment Summary */}
        {winnerProfile && (
          <Card className="mb-8">
            <CardContent className="pt-6">
              <p className="text-lg text-foreground leading-relaxed text-center">
                <strong>{winnerProfile.username}</strong> won because they provided a more compelling case, 
                responding clearly to their opponent's points and demonstrating stronger logical reasoning throughout the debate.
              </p>
            </CardContent>
          </Card>
        )}

        {/* Detailed Winner Analysis with Integrated Quotes */}
        {winnerProfile && (
          <Card className="mb-8">
            <CardHeader>
              <CardTitle className="flex items-center gap-2">
                <Trophy className="h-5 w-5 text-yellow-500" />
                Why {winnerProfile.username} Won
              </CardTitle>
            </CardHeader>
            <CardContent>
              <div className="space-y-6">
                <p className="text-foreground leading-relaxed">
                  {judgment.detailed_analysis 
                    ? (debate.winner_id === debate.player1_id 
                       ? judgment.detailed_analysis.player1_strengths 
                       : judgment.detailed_analysis.player2_strengths)
                    : formatJudgmentText(judgment.reasoning)}
                </p>
                
                {/* Integrated Quotes */}
                {selectedQuotes.length > 0 && (
                  <div className="space-y-4">
                    {selectedQuotes.slice(0, 2).map((quote, index) => {
                      const sender = profiles[quote.user_id];
                      const isWinnerQuote = quote.user_id === debate.winner_id;
                      return (
                        <div key={quote.id} className="border-l-4 border-accent/30 pl-4 bg-muted/30 p-4 rounded-r-lg">
                          <div className="flex items-center gap-2 mb-2">
                            <Badge variant={isWinnerQuote ? "default" : "outline"} className="text-xs">
                              💬 {sender?.username} - Turn {quote.turn_number}
                            </Badge>
                          </div>
                          <blockquote className="text-sm italic text-foreground/90 leading-relaxed">
                            "{quote.message}"
                          </blockquote>
                          <p className="text-xs text-muted-foreground mt-2">
                            {index === 0 && isWinnerQuote && "This demonstrates strong opening arguments and clear engagement with the topic."}
                            {index === 0 && !isWinnerQuote && "In contrast, this response lacked the depth and clarity needed to counter the winner's points."}
                            {index === 1 && isWinnerQuote && "This shows effective rebuttal skills and logical reasoning."}
                            {index === 1 && !isWinnerQuote && "This illustrates the gaps in argumentation that ultimately weakened their position."}
                          </p>
                        </div>
                      );
                    })}
                  </div>
                )}
              </div>
            </CardContent>
          </Card>
        )}

        {/* Loser Improvement Section */}
        {loserProfile && (
          <Card className="mb-8">
            <CardHeader>
              <CardTitle className="flex items-center gap-2">
                <TrendingDown className="h-5 w-5 text-blue-500" />
                What {loserProfile.username} Could Have Improved
              </CardTitle>
            </CardHeader>
            <CardContent>
              <div className="space-y-6">
                <p className="text-foreground leading-relaxed">
                  {judgment.detailed_analysis 
                    ? (debate.winner_id === debate.player1_id 
                       ? judgment.detailed_analysis.player2_weaknesses 
                       : judgment.detailed_analysis.player1_weaknesses)
                    : `While ${loserProfile.username} presented their position, there were several areas where their argument could have been strengthened. Their approach lacked the depth and strategic engagement needed to effectively counter their opponent's points.`}
                </p>
                
                {/* Critical quotes showing weaknesses */}
                {selectedQuotes.length > 0 && (
                  <div className="space-y-4">
                    {selectedQuotes.slice(2, 4).map((quote, index) => {
                      const sender = profiles[quote.user_id];
                      const isLoserQuote = quote.user_id !== debate.winner_id;
                      if (!isLoserQuote) return null;
                      return (
                        <div key={quote.id} className="border-l-4 border-destructive/30 pl-4 bg-muted/30 p-4 rounded-r-lg">
                          <div className="flex items-center gap-2 mb-2">
                            <Badge variant="outline" className="text-xs">
                              💬 {sender?.username} - Turn {quote.turn_number}
                            </Badge>
                          </div>
                          <blockquote className="text-sm italic text-foreground/90 leading-relaxed">
                            "{quote.message}"
                          </blockquote>
                          <p className="text-xs text-muted-foreground mt-2">
                            {index === 0 && "This response could have been more specific and directly addressed the opponent's key arguments rather than making broad statements."}
                            {index === 1 && "Here, a more structured approach with concrete examples would have strengthened the position significantly."}
                          </p>
                        </div>
                      );
                    })}
                  </div>
                )}
                
                <p className="text-foreground leading-relaxed">
                  To improve in future debates, {loserProfile.username} should focus on directly addressing their opponent's specific claims, providing more concrete evidence to support their arguments, and maintaining clearer logical structure throughout their responses.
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

        {/* Criteria Assessments */}
        {judgment.criteria_assessments && (
          <Card className="mb-8">
            <CardHeader>
              <CardTitle>Evaluation Criteria</CardTitle>
            </CardHeader>
            <CardContent>
              <div className="grid md:grid-cols-2 gap-6">
                {/* Player 1 Assessment */}
                <div className="space-y-4">
                  <h4 className="font-semibold text-lg">{player1Profile?.username}</h4>
                   <div className="space-y-3">
                      {judgment.criteria_assessments?.player1 ? Object.entries(judgment.criteria_assessments.player1).map(([criterion, assessment]) => (
                      <div key={criterion} className="flex items-center justify-between">
                        <span className="text-sm font-medium">
                          {criterion === 'logical_validity' ? 'Logical Validity' : 
                           criterion.charAt(0).toUpperCase() + criterion.slice(1)}:
                        </span>
                        <Badge 
                          variant={getAssessmentVariant(assessment)}
                          className="text-xs"
                        >
                          {assessment}
                        </Badge>
                      </div>
                    )) : (
                      <div className="text-sm text-muted-foreground">
                        No detailed assessment available
                      </div>
                    )}
                   </div>
                  {judgment.minimum_standards_met && (
                    <div className="pt-2 border-t">
                      <div className="flex items-center justify-between">
                        <span className="text-sm font-medium">Minimum Standards:</span>
                        <Badge 
                          variant={judgment.minimum_standards_met.player1 ? "default" : "destructive"}
                          className="text-xs"
                        >
                          {judgment.minimum_standards_met.player1 ? "Met" : "Not Met"}
                        </Badge>
                      </div>
                    </div>
                  )}
                </div>

                {/* Player 2 Assessment */}
                <div className="space-y-4">
                  <h4 className="font-semibold text-lg">{player2Profile?.username}</h4>
                   <div className="space-y-3">
                      {judgment.criteria_assessments?.player2 ? Object.entries(judgment.criteria_assessments.player2).map(([criterion, assessment]) => (
                      <div key={criterion} className="flex items-center justify-between">
                        <span className="text-sm font-medium">
                          {criterion === 'logical_validity' ? 'Logical Validity' : 
                           criterion.charAt(0).toUpperCase() + criterion.slice(1)}:
                        </span>
                        <Badge 
                          variant={getAssessmentVariant(assessment)}
                          className="text-xs"
                        >
                          {assessment}
                        </Badge>
                      </div>
                    )) : (
                      <div className="text-sm text-muted-foreground">
                        No detailed assessment available
                      </div>
                    )}
                   </div>
                  {judgment.minimum_standards_met && (
                    <div className="pt-2 border-t">
                      <div className="flex items-center justify-between">
                        <span className="text-sm font-medium">Minimum Standards:</span>
                        <Badge 
                          variant={judgment.minimum_standards_met.player2 ? "default" : "destructive"}
                          className="text-xs"
                        >
                          {judgment.minimum_standards_met.player2 ? "Met" : "Not Met"}
                        </Badge>
                      </div>
                    </div>
                  )}
                </div>
              </div>
            </CardContent>
          </Card>
        )}

        {/* Philosophical Analysis Section */}
        {judgment.philosophical_analysis && (
          <Card className="mb-8">
            <CardHeader>
              <CardTitle className="flex items-center gap-2">
                <MessageSquare className="h-5 w-5 text-blue-500" />
                Philosophical Analysis
              </CardTitle>
            </CardHeader>
            <CardContent>
              <div className="space-y-6">
                {/* Reconstructed Arguments */}
                <div className="grid md:grid-cols-2 gap-6">
                  <div className="space-y-3">
                    <h4 className="font-semibold text-lg">{player1Profile?.username}'s Argument Structure</h4>
                     <div className="bg-muted/30 p-4 rounded-lg">
                      <p className="text-sm italic leading-relaxed">
                        {judgment.philosophical_analysis?.player1_reconstructed_argument || "No argument reconstruction available"}
                      </p>
                    </div>
                  </div>
                  <div className="space-y-3">
                    <h4 className="font-semibold text-lg">{player2Profile?.username}'s Argument Structure</h4>
                    <div className="bg-muted/30 p-4 rounded-lg">
                      <p className="text-sm italic leading-relaxed">
                        {judgment.philosophical_analysis?.player2_reconstructed_argument || "No argument reconstruction available"}
                      </p>
                    </div>
                  </div>
                </div>

                {/* Fallacies Detected */}
                {judgment.philosophical_analysis?.fallacies_detected && judgment.philosophical_analysis.fallacies_detected.length > 0 && (
                  <div className="space-y-3">
                    <h4 className="font-semibold text-lg">Logical Issues Identified</h4>
                    <div className="bg-destructive/10 border-l-4 border-destructive/30 p-4 rounded-r-lg">
                      <div className="flex flex-wrap gap-2">
                        {judgment.philosophical_analysis.fallacies_detected.map((fallacy, index) => (
                          <Badge key={index} variant="destructive" className="text-xs">
                            {fallacy}
                          </Badge>
                        ))}
                      </div>
                    </div>
                  </div>
                )}

                {/* Key Philosophical Tensions */}
                <div className="space-y-3">
                  <h4 className="font-semibold text-lg">Philosophical Tensions</h4>
                  <div className="bg-muted/30 p-4 rounded-lg">
                    <p className="text-sm leading-relaxed">
                      {judgment.philosophical_analysis?.key_philosophical_tensions || "No philosophical analysis available"}
                    </p>
                  </div>
                </div>
              </div>
            </CardContent>
          </Card>
        )}

        {/* Legacy Scores Section */}
        {judgment.scores && !judgment.criteria_assessments && (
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