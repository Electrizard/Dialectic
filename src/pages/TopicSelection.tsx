import { useEffect, useState, useMemo } from 'react';
import { useNavigate } from 'react-router-dom';
import { Button } from '@/components/ui/button';
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from '@/components/ui/card';
import { Dialog, DialogContent, DialogDescription, DialogHeader, DialogTitle } from '@/components/ui/dialog';
import { Badge } from '@/components/ui/badge';
import { Collapsible, CollapsibleContent, CollapsibleTrigger } from '@/components/ui/collapsible';
import { ArrowLeft, MessageSquare, Shuffle, CheckCircle, XCircle, ChevronDown } from 'lucide-react';
import { supabase } from '@/integrations/supabase/client';

interface DebatePrompt {
  id: number;
  category: string;
  question: string;
  proposition: string;
}

const TopicSelection = () => {
  const navigate = useNavigate();
  const [selectedTopic, setSelectedTopic] = useState<string | null>(null);
  const [isModalOpen, setIsModalOpen] = useState(false);
  const [prompts, setPrompts] = useState<DebatePrompt[] | null>(null);
  const [loadError, setLoadError] = useState(false);
  const [openCategories, setOpenCategories] = useState<Record<string, boolean>>({});

  // The topic list lives in the database (debate_topics), the same list Quick Play draws from.
  useEffect(() => {
    let cancelled = false;
    supabase
      .from('debate_topics')
      .select('id, category, question, proposition')
      .order('sort_order')
      .then(({ data, error }) => {
        if (cancelled) return;
        if (error) {
          console.error('Error loading topics:', error);
          setLoadError(true);
          return;
        }
        setPrompts(data);
        // The first category starts open.
        if (data[0]) setOpenCategories({ [data[0].category]: true });
      });
    return () => {
      cancelled = true;
    };
  }, []);

  // Group prompts by category, keeping the list order.
  const categorizedPrompts = useMemo(() => {
    const grouped: Record<string, DebatePrompt[]> = {};
    for (const prompt of prompts ?? []) {
      (grouped[prompt.category] ??= []).push(prompt);
    }
    return grouped;
  }, [prompts]);

  const handleTopicSelect = (proposition: string) => {
    setSelectedTopic(proposition);
    setIsModalOpen(true);
  };

  const handleSideSelect = (side: 'affirm' | 'negate' | 'any') => {
    setIsModalOpen(false);
    navigate(`/queue?type=choose_topic&topic=${encodeURIComponent(selectedTopic!)}&side=${side}`);
  };

  const toggleCategory = (category: string) => {
    setOpenCategories(prev => ({
      ...prev,
      [category]: !prev[category]
    }));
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

        {!prompts && !loadError && (
          <div className="flex justify-center py-12">
            <div className="animate-spin rounded-full h-8 w-8 border-b-2 border-accent"></div>
          </div>
        )}
        {loadError && (
          <p className="text-center text-muted-foreground py-12">
            Couldn't load topics. Please refresh the page.
          </p>
        )}

        <div className="space-y-4">
          {Object.entries(categorizedPrompts).map(([category, prompts]) => (
            <Collapsible
              key={category}
              open={openCategories[category]}
              onOpenChange={() => toggleCategory(category)}
            >
              <Card className="overflow-hidden border-2">
                <CollapsibleTrigger className="w-full">
                  <CardHeader className="pb-4 hover:bg-muted/30 transition-colors cursor-pointer">
                    <div className="flex items-center justify-between">
                      <div className="flex items-center gap-3">
                        <div className="p-2 bg-primary/10 rounded-lg">
                          <MessageSquare className="w-5 h-5 text-primary" />
                        </div>
                        <div className="text-left">
                          <CardTitle className="text-xl">{category}</CardTitle>
                          <CardDescription className="text-sm mt-1">
                            {prompts.length} debate {prompts.length === 1 ? 'topic' : 'topics'}
                          </CardDescription>
                        </div>
                      </div>
                      <ChevronDown 
                        className={`w-5 h-5 text-muted-foreground transition-transform ${
                          openCategories[category] ? 'rotate-180' : ''
                        }`}
                      />
                    </div>
                  </CardHeader>
                </CollapsibleTrigger>
                
                <CollapsibleContent>
                  <CardContent className="pt-0">
                    <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-3 gap-4">
                      {prompts.map((prompt, index) => (
                        <Card
                          key={prompt.id}
                          className="group hover:shadow-lg transition-all duration-300 cursor-pointer border hover:border-primary/30 bg-card/50"
                          onClick={() => handleTopicSelect(prompt.proposition)}
                        >
                          <CardHeader className="pb-3">
                            <Badge variant="outline" className="mb-2 text-xs w-fit">
                              #{index + 1}
                            </Badge>
                            <CardTitle className="text-sm leading-snug">
                              {prompt.question}
                            </CardTitle>
                          </CardHeader>
                          <CardContent className="pt-0">
                            <CardDescription className="text-xs mb-3">
                              {prompt.proposition}
                            </CardDescription>
                            <div className="flex justify-end">
                              <Button size="sm" variant="ghost" className="text-xs h-7">
                                Select →
                              </Button>
                            </div>
                          </CardContent>
                        </Card>
                      ))}
                    </div>
                  </CardContent>
                </CollapsibleContent>
              </Card>
            </Collapsible>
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
              <div className="bg-muted/50 p-4 rounded-lg mb-6">
                <p className="text-sm font-medium text-foreground">{selectedTopic}</p>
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