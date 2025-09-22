import { useState, useMemo } from 'react';
import { useNavigate } from 'react-router-dom';
import { Button } from '@/components/ui/button';
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from '@/components/ui/card';
import { Dialog, DialogContent, DialogDescription, DialogHeader, DialogTitle } from '@/components/ui/dialog';
import { Badge } from '@/components/ui/badge';
import { Separator } from '@/components/ui/separator';
import { ArrowLeft, MessageSquare, Shuffle, CheckCircle, XCircle } from 'lucide-react';
import { useAuth } from '@/hooks/useAuth';
import debateTopicsData from '@/data/debate-topics.json';

type DebateTopic = {
  category: string;
  question: string;
  proposition: string;
};

const TopicSelection = () => {
  const navigate = useNavigate();
  const { user } = useAuth();
  const [selectedTopic, setSelectedTopic] = useState<DebateTopic | null>(null);
  const [isModalOpen, setIsModalOpen] = useState(false);

  // Group topics by category
  const categorizedTopics = useMemo(() => {
    const categories: Record<string, DebateTopic[]> = {};
    (debateTopicsData as DebateTopic[]).forEach(topic => {
      if (!categories[topic.category]) {
        categories[topic.category] = [];
      }
      categories[topic.category].push(topic);
    });
    return categories;
  }, []);

  if (!user) {
    navigate('/');
    return null;
  }

  const handleTopicSelect = (topic: DebateTopic) => {
    setSelectedTopic(topic);
    setIsModalOpen(true);
  };

  const handleSideSelect = (side: 'affirm' | 'negate' | 'any') => {
    setIsModalOpen(false);
    navigate(`/queue?type=choose_topic&topic=${encodeURIComponent(selectedTopic!.proposition)}&side=${side}`);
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

        <div className="space-y-8">
          {Object.entries(categorizedTopics).map(([categoryName, topics]) => (
            <div key={categoryName} className="space-y-4">
              <div className="flex items-center gap-4">
                <h2 className="text-2xl font-semibold text-foreground">{categoryName}</h2>
                <Separator className="flex-1" />
                <Badge variant="secondary" className="text-sm">
                  {topics.length} topics
                </Badge>
              </div>
              
              <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-3 gap-4">
                {topics.map((topic, index) => (
                  <Card 
                    key={`${categoryName}-${index}`}
                    className="group hover:shadow-lg transition-all duration-300 cursor-pointer border-2 hover:border-primary/20"
                    onClick={() => handleTopicSelect(topic)}
                  >
                    <CardHeader className="pb-3">
                      <div className="flex items-start gap-3">
                        <div className="p-2 bg-primary/10 rounded-lg flex-shrink-0">
                          <MessageSquare className="w-5 h-5 text-primary" />
                        </div>
                        <div className="flex-1">
                          <CardTitle className="text-base leading-snug mb-2">{topic.question}</CardTitle>
                          <Badge variant="outline" className="text-xs">
                            {topic.category}
                          </Badge>
                        </div>
                      </div>
                    </CardHeader>
                    <CardContent>
                      <CardDescription className="text-sm font-medium text-foreground/80 mb-3">
                        "{topic.proposition}"
                      </CardDescription>
                      <CardDescription className="text-xs text-muted-foreground">
                        Click to choose your position and enter the debate queue.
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
            </div>
          ))}
        </div>

        {/* Side Selection Modal */}
        <Dialog open={isModalOpen} onOpenChange={setIsModalOpen}>
          <DialogContent className="sm:max-w-md">
            <DialogHeader>
              <DialogTitle className="text-lg">Choose Your Position</DialogTitle>
              <DialogDescription className="text-sm">
                Select whether you want to argue for or against this topic, or choose any side.
              </DialogDescription>
            </DialogHeader>
            
            {selectedTopic && (
              <div className="bg-muted/50 p-4 rounded-lg mb-6 space-y-2">
                <p className="text-sm font-medium text-foreground">{selectedTopic.question}</p>
                <p className="text-xs text-muted-foreground">"{selectedTopic.proposition}"</p>
                <Badge variant="secondary" className="text-xs">{selectedTopic.category}</Badge>
              </div>
            )}

            <div className="space-y-3">
              <Button
                onClick={() => handleSideSelect('affirm')}
                variant="outline"
                className="w-full justify-start h-auto p-4"
              >
                <CheckCircle className="w-5 h-5 mr-3 text-green-600" />
                <div className="text-left">
                  <div className="font-medium">Affirm</div>
                  <div className="text-xs text-muted-foreground">Argue in favor of this statement</div>
                </div>
              </Button>

              <Button
                onClick={() => handleSideSelect('negate')}
                variant="outline"
                className="w-full justify-start h-auto p-4"
              >
                <XCircle className="w-5 h-5 mr-3 text-red-600" />
                <div className="text-left">
                  <div className="font-medium">Negate</div>
                  <div className="text-xs text-muted-foreground">Argue against this statement</div>
                </div>
              </Button>

              <Button
                onClick={() => handleSideSelect('any')}
                variant="outline"
                className="w-full justify-start h-auto p-4"
              >
                <Shuffle className="w-5 h-5 mr-3 text-blue-600" />
                <div className="text-left">
                  <div className="font-medium">Any</div>
                  <div className="text-xs text-muted-foreground">I'm fine with either side</div>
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