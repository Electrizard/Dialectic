import { useState } from 'react';
import { useNavigate } from 'react-router-dom';
import { Button } from '@/components/ui/button';
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from '@/components/ui/card';
import { Badge } from '@/components/ui/badge';
import { ArrowLeft, Zap, List } from 'lucide-react';
import { useAuth } from '@/hooks/useAuth';

const DebateEntry = () => {
  const navigate = useNavigate();
  const { user } = useAuth();

  if (!user) {
    navigate('/');
    return null;
  }

  const handleQuickPlay = () => {
    navigate('/queue?type=quick_play');
  };

  const handleChooseTopic = () => {
    navigate('/topic-selection');
  };

  return (
    <div className="min-h-screen bg-gradient-to-br from-background to-muted/20">
      <div className="container mx-auto px-4 py-8">
        <div className="mb-8">
          <Button
            variant="ghost"
            onClick={() => navigate('/dashboard')}
            className="mb-4"
          >
            <ArrowLeft className="w-4 h-4 mr-2" />
            Back to Dashboard
          </Button>
          <h1 className="text-3xl font-bold text-foreground mb-2">Start a Debate</h1>
          <p className="text-muted-foreground">Choose how you'd like to begin your intellectual journey</p>
        </div>

        <div className="grid grid-cols-1 md:grid-cols-2 gap-6 max-w-4xl mx-auto">
          {/* Quick Play Option */}
          <Card className="relative overflow-hidden group hover:shadow-lg transition-all duration-300 border-2 hover:border-primary/20">
            <CardHeader className="pb-4">
              <div className="flex items-center gap-3">
                <div className="p-2 bg-primary/10 rounded-lg">
                  <Zap className="w-6 h-6 text-primary" />
                </div>
                <div>
                  <CardTitle className="text-xl">Quick Play</CardTitle>
                  <Badge variant="secondary" className="mt-1">Fastest</Badge>
                </div>
              </div>
            </CardHeader>
            <CardContent className="space-y-4">
              <CardDescription className="text-base">
                Jump straight into a debate! We'll find you the fastest available match with any topic and automatically assign your position.
              </CardDescription>
              <div className="space-y-2 text-sm text-muted-foreground">
                <div className="flex items-center gap-2">
                  <div className="w-2 h-2 bg-green-500 rounded-full"></div>
                  <span>Instant matching</span>
                </div>
                <div className="flex items-center gap-2">
                  <div className="w-2 h-2 bg-blue-500 rounded-full"></div>
                  <span>Random topic assignment</span>
                </div>
                <div className="flex items-center gap-2">
                  <div className="w-2 h-2 bg-purple-500 rounded-full"></div>
                  <span>Auto side selection</span>
                </div>
              </div>
              <Button 
                className="w-full mt-6" 
                size="lg"
                onClick={handleQuickPlay}
              >
                Start Quick Play
              </Button>
            </CardContent>
          </Card>

          {/* Choose Topic Option */}
          <Card className="relative overflow-hidden group hover:shadow-lg transition-all duration-300 border-2 hover:border-primary/20">
            <CardHeader className="pb-4">
              <div className="flex items-center gap-3">
                <div className="p-2 bg-accent/10 rounded-lg">
                  <List className="w-6 h-6 text-accent-foreground" />
                </div>
                <div>
                  <CardTitle className="text-xl">Choose Topic</CardTitle>
                  <Badge variant="outline" className="mt-1">Strategic</Badge>
                </div>
              </div>
            </CardHeader>
            <CardContent className="space-y-4">
              <CardDescription className="text-base">
                Browse through our curated list of debate topics and choose your position. Perfect for when you want to debate something you're passionate about.
              </CardDescription>
              <div className="space-y-2 text-sm text-muted-foreground">
                <div className="flex items-center gap-2">
                  <div className="w-2 h-2 bg-orange-500 rounded-full"></div>
                  <span>Pick your topic</span>
                </div>
                <div className="flex items-center gap-2">
                  <div className="w-2 h-2 bg-red-500 rounded-full"></div>
                  <span>Choose your side</span>
                </div>
                <div className="flex items-center gap-2">
                  <div className="w-2 h-2 bg-indigo-500 rounded-full"></div>
                  <span>Strategic preparation</span>
                </div>
              </div>
              <Button 
                variant="secondary" 
                className="w-full mt-6" 
                size="lg"
                onClick={handleChooseTopic}
              >
                Browse Topics
              </Button>
            </CardContent>
          </Card>
        </div>

        <div className="mt-12 text-center">
          <p className="text-sm text-muted-foreground max-w-2xl mx-auto">
            Both modes offer the same competitive experience and ELO rating system. 
            Quick Play is perfect for practicing, while Choose Topic lets you engage with subjects you care about.
          </p>
        </div>
      </div>
    </div>
  );
};

export default DebateEntry;