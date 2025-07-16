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
    <div className="min-h-screen bg-gradient-dark">
      {/* Navigation Header */}
      <header className="fixed top-0 w-full z-50 bg-background/80 backdrop-blur-md border-b border-border">
        <div className="container mx-auto px-6 py-4 flex justify-between items-center">
          <div className="text-2xl font-bold text-primary animate-glow-pulse">
            Dialectic
          </div>
          <Button 
            variant="outline" 
            className="bg-card/50 border-primary/30 hover:bg-primary hover:text-primary-foreground transition-smooth"
            onClick={() => openAuth('signin')}
          >
            Login
          </Button>
        </div>
      </header>

      {/* Hero Section */}
      <section className="pt-24 pb-16 px-6">
        <div className="container mx-auto text-center">
          <div className="max-w-4xl mx-auto animate-fade-in">
            <h1 className="text-6xl md:text-7xl font-bold mb-6 bg-gradient-primary bg-clip-text text-transparent">
              Dialectic
            </h1>
            <p className="text-xl md:text-2xl text-muted-foreground mb-8 leading-relaxed">
              The ultimate AI-powered debate platform where ideas clash, minds sharpen, and the best arguments rise to the top.
            </p>
            <div className="flex flex-col sm:flex-row gap-4 justify-center items-center mb-12">
              <Badge variant="secondary" className="text-lg px-6 py-2 bg-primary/20 text-primary border-primary/30">
                ⚡ Real-time debates
              </Badge>
              <Badge variant="secondary" className="text-lg px-6 py-2 bg-primary/20 text-primary border-primary/30">
                🧠 AI-powered judging
              </Badge>
              <Badge variant="secondary" className="text-lg px-6 py-2 bg-primary/20 text-primary border-primary/30">
                🏆 Competitive rankings
              </Badge>
            </div>
          </div>
        </div>
      </section>

      {/* Features Section */}
      <section className="py-16 px-6">
        <div className="container mx-auto">
          <h2 className="text-4xl font-bold text-center mb-16 text-foreground">
            Why Choose <span className="text-primary">Dialectic</span>?
          </h2>
          <div className="grid md:grid-cols-2 lg:grid-cols-3 gap-8 max-w-7xl mx-auto">
            {features.map((feature, index) => (
              <Card 
                key={index} 
                className="bg-gradient-card border-border/50 hover:border-primary/50 transition-all duration-300 hover:shadow-glow hover:-translate-y-2 animate-slide-up group"
                style={{ animationDelay: `${index * 0.1}s` }}
              >
                <CardHeader>
                  <div className="flex items-center gap-4 mb-4">
                    <div className="p-3 rounded-lg bg-primary/20 text-primary group-hover:animate-glow-pulse">
                      <feature.icon className="w-6 h-6" />
                    </div>
                    <Badge variant="outline" className="border-primary/30 text-primary text-xs">
                      {feature.highlight}
                    </Badge>
                  </div>
                  <CardTitle className="text-xl text-foreground group-hover:text-primary transition-smooth">
                    {feature.title}
                  </CardTitle>
                </CardHeader>
                <CardContent>
                  <CardDescription className="text-muted-foreground leading-relaxed">
                    {feature.description}
                  </CardDescription>
                </CardContent>
              </Card>
            ))}
          </div>
        </div>
      </section>

      {/* How It Works Section */}
      <section className="py-16 px-6 bg-card/30">
        <div className="container mx-auto text-center">
          <h2 className="text-4xl font-bold mb-16 text-foreground">
            How It <span className="text-primary">Works</span>
          </h2>
          <div className="grid md:grid-cols-3 gap-8 max-w-5xl mx-auto">
            <div className="space-y-4 animate-slide-up" style={{ animationDelay: '0.2s' }}>
              <div className="w-16 h-16 bg-primary/20 rounded-full flex items-center justify-center mx-auto text-primary text-2xl font-bold">
                1
              </div>
              <h3 className="text-xl font-semibold text-foreground">Sign Up & Get Matched</h3>
              <p className="text-muted-foreground">Create your account and enter the debate queue. Our smart matchmaking finds you the perfect opponent.</p>
            </div>
            <div className="space-y-4 animate-slide-up" style={{ animationDelay: '0.4s' }}>
              <div className="w-16 h-16 bg-primary/20 rounded-full flex items-center justify-center mx-auto text-primary text-2xl font-bold">
                2
              </div>
              <h3 className="text-xl font-semibold text-foreground">Debate Live</h3>
              <p className="text-muted-foreground">Engage in real-time, turn-based debates with chess-clock timers. Make your arguments count.</p>
            </div>
            <div className="space-y-4 animate-slide-up" style={{ animationDelay: '0.6s' }}>
              <div className="w-16 h-16 bg-primary/20 rounded-full flex items-center justify-center mx-auto text-primary text-2xl font-bold">
                3
              </div>
              <h3 className="text-xl font-semibold text-foreground">AI Judges & You Rank Up</h3>
              <p className="text-muted-foreground">Our advanced AI evaluates the debate and determines the winner. Gain Elo and climb the leaderboards.</p>
            </div>
          </div>
        </div>
      </section>

      {/* CTA Section */}
      <section className="py-20 px-6">
        <div className="container mx-auto text-center">
          <div className="max-w-3xl mx-auto animate-fade-in">
            <h2 className="text-4xl md:text-5xl font-bold mb-6 text-foreground">
              Ready to Test Your <span className="text-primary">Arguments</span>?
            </h2>
            <p className="text-xl text-muted-foreground mb-10 leading-relaxed">
              Join thousands of debaters already sharpening their minds and climbing the ranks. 
              Your next great argument is just a click away.
            </p>
            <Button 
              size="lg" 
              className="text-lg px-12 py-6 bg-gradient-primary hover:shadow-glow transition-all duration-300 hover:scale-105 animate-glow-pulse"
              onClick={() => openAuth('signup')}
            >
              Start Debating Now
            </Button>
            <p className="text-sm text-muted-foreground mt-6">
              Free to start • No credit card required • 5 debates per day
            </p>
          </div>
        </div>
      </section>

      {/* Footer */}
      <footer className="border-t border-border bg-card/50 py-8 px-6">
        <div className="container mx-auto text-center text-muted-foreground">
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
