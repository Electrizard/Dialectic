import { useState } from "react";
import { useNavigate } from "react-router-dom";
import { Button } from "@/components/ui/button";
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from "@/components/ui/card";
import { Badge } from "@/components/ui/badge";
import { Zap, Users, Trophy, Brain, Timer, Target } from "lucide-react";
import { AuthModal } from "@/components/auth/AuthModal";
import { useAuth } from "@/hooks/useAuth";

const Index = () => {
  const [authModalOpen, setAuthModalOpen] = useState(false);
  const [authMode, setAuthMode] = useState<'signin' | 'signup'>('signin');
  const { user } = useAuth();
  const navigate = useNavigate();

  if (user) {
    navigate('/dashboard');
    return null;
  }

  const openAuth = (mode: 'signin' | 'signup') => {
    setAuthMode(mode);
    setAuthModalOpen(true);
  };
  const features = [
    {
      icon: Brain,
      title: "AI-Powered Judging",
      description: "Advanced AI evaluates your arguments and determines the winner based on logic, evidence, and persuasion.",
      highlight: "Smart Evaluation"
    },
    {
      icon: Trophy,
      title: "Elo Rating System",
      description: "Climb the ranks with our competitive rating system. Win debates to increase your Elo and prove your debating skills.",
      highlight: "Competitive Rankings"
    },
    {
      icon: Timer,
      title: "Real-Time Debates",
      description: "Engage in live, turn-based debates with chess-clock style timers. Every second counts in building your argument.",
      highlight: "Live Action"
    },
    {
      icon: Users,
      title: "Smart Matchmaking",
      description: "Get matched with opponents of similar skill levels for fair and challenging debates on topics you care about.",
      highlight: "Fair Matches"
    },
    {
      icon: Target,
      title: "Diverse Topics",
      description: "Debate everything from philosophy and politics to science and current events. Expand your knowledge and perspectives.",
      highlight: "Endless Variety"
    },
    {
      icon: Zap,
      title: "Instant Feedback",
      description: "Receive detailed AI analysis of your performance, helping you improve your debating skills with every match.",
      highlight: "Skill Development"
    }
  ];

  return (
    <div className="min-h-screen bg-background">
      {/* Navigation Header */}
      <header className="fixed top-0 w-full z-50 bg-background/80 backdrop-blur-md border-b border-border/50">
        <div className="container mx-auto px-6 py-4 flex justify-between items-center">
          <div className="text-2xl font-light tracking-tight text-foreground">
            Dialectic
          </div>
          <Button 
            variant="outline" 
            className="border-border/50 hover:bg-muted/50 transition-all"
            onClick={() => openAuth('signin')}
          >
            Login
          </Button>
        </div>
      </header>

      {/* Hero Section */}
      <section className="pt-32 pb-20 px-6">
        <div className="container mx-auto text-center">
          <div className="max-w-4xl mx-auto">
            <h1 className="text-5xl md:text-6xl font-light tracking-tight mb-8 text-foreground">
              Where minds meet and ideas collide
            </h1>
            <p className="text-xl text-muted-foreground mb-12 leading-relaxed max-w-2xl mx-auto">
              The ultimate AI-powered debate platform. Compete in real-time debates, 
              get judged by advanced AI, and climb the ranks.
            </p>
            <div className="flex flex-col sm:flex-row gap-4 justify-center items-center mb-16">
              <div className="text-sm text-muted-foreground flex items-center gap-2">
                Real-time debates
              </div>
              <div className="hidden sm:block w-1 h-1 bg-muted-foreground rounded-full"></div>
              <div className="text-sm text-muted-foreground flex items-center gap-2">
                AI-powered judging
              </div>
              <div className="hidden sm:block w-1 h-1 bg-muted-foreground rounded-full"></div>
              <div className="text-sm text-muted-foreground flex items-center gap-2">
                Competitive rankings
              </div>
            </div>
            <Button 
              size="lg" 
              className="text-lg px-8 py-6 bg-primary text-primary-foreground hover:bg-primary/90 transition-all"
              onClick={() => openAuth('signup')}
            >
              Start Debating
            </Button>
          </div>
        </div>
      </section>

      {/* Features Section */}
      <section className="py-20 px-6 border-t border-border/50">
        <div className="container mx-auto">
          <div className="grid md:grid-cols-2 lg:grid-cols-3 gap-8 max-w-6xl mx-auto">
            {features.map((feature, index) => (
              <div 
                key={index} 
                className="space-y-4 p-6 rounded-lg border border-border/50 bg-card/50 hover:bg-card transition-all duration-300"
              >
                <div className="flex items-start gap-4">
                  <div className="p-2 rounded-lg bg-muted/50">
                    <feature.icon className="w-5 h-5 text-foreground" />
                  </div>
                  <div className="flex-1">
                    <h3 className="text-lg font-medium text-foreground mb-2">
                      {feature.title}
                    </h3>
                    <p className="text-sm text-muted-foreground leading-relaxed">
                      {feature.description}
                    </p>
                  </div>
                </div>
              </div>
            ))}
          </div>
        </div>
      </section>

      {/* How It Works Section */}
      <section className="py-20 px-6 border-t border-border/50">
        <div className="container mx-auto">
          <h2 className="text-3xl font-light text-center mb-16 text-foreground">
            How it works
          </h2>
          <div className="grid md:grid-cols-3 gap-12 max-w-4xl mx-auto">
            <div className="text-center space-y-4">
              <div className="w-12 h-12 bg-muted/50 rounded-lg flex items-center justify-center mx-auto text-foreground text-lg font-medium">
                1
              </div>
              <h3 className="text-lg font-medium text-foreground">Join & Get Matched</h3>
              <p className="text-sm text-muted-foreground">
                Create your account and enter the debate queue. Our matchmaking finds you an opponent of similar skill.
              </p>
            </div>
            <div className="text-center space-y-4">
              <div className="w-12 h-12 bg-muted/50 rounded-lg flex items-center justify-center mx-auto text-foreground text-lg font-medium">
                2
              </div>
              <h3 className="text-lg font-medium text-foreground">Debate Live</h3>
              <p className="text-sm text-muted-foreground">
                Engage in real-time, turn-based debates with chess-clock timers. Make your arguments count.
              </p>
            </div>
            <div className="text-center space-y-4">
              <div className="w-12 h-12 bg-muted/50 rounded-lg flex items-center justify-center mx-auto text-foreground text-lg font-medium">
                3
              </div>
              <h3 className="text-lg font-medium text-foreground">AI Judges & Rank Up</h3>
              <p className="text-sm text-muted-foreground">
                Our advanced AI evaluates the debate and determines the winner. Gain Elo and climb the leaderboards.
              </p>
            </div>
          </div>
        </div>
      </section>

      {/* CTA Section */}
      <section className="py-20 px-6 border-t border-border/50">
        <div className="container mx-auto text-center">
          <div className="max-w-2xl mx-auto">
            <h2 className="text-3xl font-light mb-6 text-foreground">
              Ready to test your arguments?
            </h2>
            <p className="text-lg text-muted-foreground mb-10 leading-relaxed">
              Join debaters already sharpening their minds and climbing the ranks.
            </p>
            <Button 
              size="lg" 
              className="text-lg px-8 py-6 bg-primary text-primary-foreground hover:bg-primary/90 transition-all"
              onClick={() => openAuth('signup')}
            >
              Start Debating Now
            </Button>
            <p className="text-sm text-muted-foreground mt-6">
              Free to start • 5 debates per day
            </p>
          </div>
        </div>
      </section>

      {/* Footer */}
      <footer className="border-t border-border/50 py-8 px-6">
        <div className="container mx-auto text-center text-muted-foreground text-sm">
          <p>&copy; 2024 Dialectic. Where minds meet and ideas collide.</p>
        </div>
      </footer>

      <AuthModal 
        isOpen={authModalOpen} 
        onClose={() => setAuthModalOpen(false)}
        defaultMode={authMode}
      />
    </div>
  );
};

export default Index;
