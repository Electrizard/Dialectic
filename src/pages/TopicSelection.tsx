import { useState } from 'react';
import { useNavigate } from 'react-router-dom';
import { Button } from '@/components/ui/button';
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from '@/components/ui/card';
import { Dialog, DialogContent, DialogDescription, DialogHeader, DialogTitle } from '@/components/ui/dialog';
import { Badge } from '@/components/ui/badge';
import { ArrowLeft, MessageSquare, Shuffle, CheckCircle, XCircle } from 'lucide-react';
import { useAuth } from '@/hooks/useAuth';

// Same topics as in the matchmaking function
const DEBATE_TOPICS = [
  "Social media has a net positive impact on society",
  "Artificial intelligence will ultimately benefit humanity more than harm it",
  "Remote work is better than traditional office work",
  "Free speech should have limitations to prevent harm",
  "Economic inequality is primarily caused by personal choices",
  "Climate change requires immediate government intervention",
  "Traditional education is becoming obsolete",
  "Cryptocurrency is the future of money",
  "Genetic engineering should be used to enhance human capabilities",
  "Privacy is less important than security in the digital age"
];

const TopicSelection = () => {
  const navigate = useNavigate();
  const { user } = useAuth();
  const [selectedTopic, setSelectedTopic] = useState<string | null>(null);
  const [isModalOpen, setIsModalOpen] = useState(false);

  if (!user) {
    navigate('/');
    return null;
  }

  const handleTopicSelect = (topic: string) => {
    setSelectedTopic(topic);
    setIsModalOpen(true);
  };

  const handleSideSelect = (side: 'agree' | 'disagree' | 'random') => {
    setIsModalOpen(false);
    navigate(`/queue?type=choose_topic&topic=${encodeURIComponent(selectedTopic!)}&side=${side}`);
  };

  return (
    <div className="min-h-screen bg-gradient-to-br from-background to-muted/20">
      <div className="container mx-auto px-4 py-8">
        <div className="mb-8">
          <Button
            variant="ghost"
            onClick={() => navigate('/debate-entry')}
            className="mb-4"
          >
            <ArrowLeft className="w-4 h-4 mr-2" />
            Back to Debate Entry
          </Button>
          <h1 className="text-3xl font-bold text-foreground mb-2">Choose Your Topic</h1>
          <p className="text-muted-foreground">Select a topic that interests you, then pick your position</p>
        </div>

        <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-3 gap-6">
          {DEBATE_TOPICS.map((topic, index) => (
            <Card 
              key={index} 
              className="group hover:shadow-lg transition-all duration-300 cursor-pointer border-2 hover:border-primary/20"
              onClick={() => handleTopicSelect(topic)}
            >
              <CardHeader className="pb-3">
                <div className="flex items-start gap-3">
                  <div className="p-2 bg-primary/10 rounded-lg flex-shrink-0">
                    <MessageSquare className="w-5 h-5 text-primary" />
                  </div>
                  <div className="flex-1">
                    <Badge variant="outline" className="mb-2 text-xs">
                      Topic #{index + 1}
                    </Badge>
                    <CardTitle className="text-base leading-snug">{topic}</CardTitle>
                  </div>
                </div>
              </CardHeader>
              <CardContent>
                <CardDescription className="text-sm">
                  Click to choose your position and enter the debate queue for this topic.
                </CardDescription>
                <div className="mt-4 flex justify-between items-center">
                  <span className="text-xs text-muted-foreground">Ready to debate?</span>
                  <Button size="sm" variant="ghost" className="text-xs">
                    Select →
                  </Button>
                </div>
              </CardContent>
            </Card>
          ))}
        </div>

        {/* Side Selection Modal */}
        <Dialog open={isModalOpen} onOpenChange={setIsModalOpen}>
          <DialogContent className="sm:max-w-md">
            <DialogHeader>
              <DialogTitle className="text-lg">Choose Your Position</DialogTitle>
              <DialogDescription className="text-sm">
                Select whether you want to argue for or against this topic, or let us choose randomly.
              </DialogDescription>
            </DialogHeader>
            
            {selectedTopic && (
              <div className="bg-muted/50 p-4 rounded-lg mb-6">
                <p className="text-sm font-medium text-foreground">{selectedTopic}</p>
              </div>
            )}

            <div className="space-y-3">
              <Button
                onClick={() => handleSideSelect('agree')}
                variant="outline"
                className="w-full justify-start h-auto p-4"
              >
                <CheckCircle className="w-5 h-5 mr-3 text-green-600" />
                <div className="text-left">
                  <div className="font-medium">Agree</div>
                  <div className="text-xs text-muted-foreground">Argue in favor of this statement</div>
                </div>
              </Button>

              <Button
                onClick={() => handleSideSelect('disagree')}
                variant="outline"
                className="w-full justify-start h-auto p-4"
              >
                <XCircle className="w-5 h-5 mr-3 text-red-600" />
                <div className="text-left">
                  <div className="font-medium">Disagree</div>
                  <div className="text-xs text-muted-foreground">Argue against this statement</div>
                </div>
              </Button>

              <Button
                onClick={() => handleSideSelect('random')}
                variant="outline"
                className="w-full justify-start h-auto p-4"
              >
                <Shuffle className="w-5 h-5 mr-3 text-blue-600" />
                <div className="text-left">
                  <div className="font-medium">Random</div>
                  <div className="text-xs text-muted-foreground">Let the system assign your position</div>
                </div>
              </Button>
            </div>
          </DialogContent>
        </Dialog>
      </div>
    </div>
  );
};

export default TopicSelection;