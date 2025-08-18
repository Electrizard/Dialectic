import { useState } from 'react';
import { Button } from '@/components/ui/button';
import { Input } from '@/components/ui/input';
import { Label } from '@/components/ui/label';
import { Dialog, DialogContent, DialogHeader, DialogTitle } from '@/components/ui/dialog';
import { RadioGroup, RadioGroupItem } from '@/components/ui/radio-group';
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from '@/components/ui/select';
import { Copy, Share } from 'lucide-react';
import { useAuth } from '@/hooks/useAuth';
import { supabase } from '@/integrations/supabase/client';
import { useToast } from '@/hooks/use-toast';

interface CustomGameModalProps {
  open: boolean;
  onOpenChange: (open: boolean) => void;
}

export default function CustomGameModal({ open, onOpenChange }: CustomGameModalProps) {
  const { user } = useAuth();
  const { toast } = useToast();
  const [prompt, setPrompt] = useState('');
  const [side, setSide] = useState<'affirm' | 'negate' | 'random'>('random');
  const [timeLimit, setTimeLimit] = useState<'60' | '180' | '300'>('300');
  const [generatedLink, setGeneratedLink] = useState('');
  const [loading, setLoading] = useState(false);

  const generateLink = async () => {
    if (!user || !prompt.trim()) {
      toast({
        title: "Error",
        description: "Please enter a debate topic",
        variant: "destructive"
      });
      return;
    }

    setLoading(true);
    try {
      // Generate unique invite code
      const inviteCode = Math.random().toString(36).substring(2, 15) + Math.random().toString(36).substring(2, 15);
      const inviteLink = `${window.location.origin}/custom-game/${inviteCode}`;

      console.log('Generated invite code:', inviteCode);
      console.log('Full invite link:', inviteLink);

      const { error } = await supabase
        .from('custom_games')
        .insert({
          creator_id: user.id,
          topic: prompt.trim(),
          creator_side: side,
          time_limit: parseInt(timeLimit),
          invite_link: inviteCode
        });

      if (error) {
        console.error('Database insertion error:', error);
        throw error;
      }

      console.log('Successfully stored custom game with invite_link:', inviteCode);
      setGeneratedLink(inviteLink);
      toast({
        title: "Link Generated!",
        description: "Share this link with a friend to start the debate"
      });
    } catch (error) {
      console.error('Error creating custom game:', error);
      toast({
        title: "Error",
        description: "Failed to create custom game. Please try again.",
        variant: "destructive"
      });
    } finally {
      setLoading(false);
    }
  };

  const copyLink = async () => {
    try {
      await navigator.clipboard.writeText(generatedLink);
      toast({
        title: "Copied!",
        description: "Link copied to clipboard"
      });
    } catch (error) {
      console.error('Error copying link:', error);
      toast({
        title: "Error",
        description: "Failed to copy link",
        variant: "destructive"
      });
    }
  };

  const resetModal = () => {
    setPrompt('');
    setSide('random');
    setTimeLimit('300');
    setGeneratedLink('');
    setLoading(false);
  };

  const handleOpenChange = async (newOpen: boolean) => {
    if (!newOpen) {
      // If user closes modal and there's a generated link, invalidate the custom game
      if (generatedLink && user) {
        try {
          const inviteCode = generatedLink.split('/').pop();
          await supabase
            .from('custom_games')
            .update({ status: 'cancelled' })
            .eq('creator_id', user.id)
            .eq('invite_link', inviteCode)
            .eq('status', 'waiting');
        } catch (error) {
          console.error('Error invalidating custom game:', error);
        }
      }
      resetModal();
    }
    onOpenChange(newOpen);
  };

  return (
    <Dialog open={open} onOpenChange={handleOpenChange}>
      <DialogContent className="sm:max-w-md">
        <DialogHeader>
          <DialogTitle>Create Custom Game</DialogTitle>
        </DialogHeader>
        
        {!generatedLink ? (
          <div className="space-y-6">
            <div className="space-y-2">
              <Label htmlFor="prompt">Debate Topic</Label>
              <Input
                id="prompt"
                placeholder="Enter your debate topic..."
                value={prompt}
                onChange={(e) => setPrompt(e.target.value)}
                className="w-full"
              />
            </div>

            <div className="space-y-2">
              <Label>Your Side</Label>
              <RadioGroup value={side} onValueChange={(value: 'affirm' | 'negate' | 'random') => setSide(value)}>
                <div className="flex items-center space-x-2">
                  <RadioGroupItem value="affirm" id="affirm" />
                  <Label htmlFor="affirm">Affirm</Label>
                </div>
                <div className="flex items-center space-x-2">
                  <RadioGroupItem value="negate" id="negate" />
                  <Label htmlFor="negate">Negate</Label>
                </div>
                <div className="flex items-center space-x-2">
                  <RadioGroupItem value="random" id="random" />
                  <Label htmlFor="random">Random</Label>
                </div>
              </RadioGroup>
            </div>

            <div className="space-y-2">
              <Label>Time Limit (per player)</Label>
              <Select value={timeLimit} onValueChange={(value: '60' | '180' | '300') => setTimeLimit(value)}>
                <SelectTrigger>
                  <SelectValue />
                </SelectTrigger>
                <SelectContent>
                  <SelectItem value="60">1 minute</SelectItem>
                  <SelectItem value="180">3 minutes</SelectItem>
                  <SelectItem value="300">5 minutes</SelectItem>
                </SelectContent>
              </Select>
            </div>

            <Button 
              onClick={generateLink} 
              disabled={loading || !prompt.trim()}
              className="w-full"
            >
              {loading ? 'Generating...' : 'Generate Link'}
            </Button>
          </div>
        ) : (
          <div className="space-y-4">
            <div className="text-center">
              <Share className="h-12 w-12 text-accent mx-auto mb-2" />
              <h3 className="text-lg font-semibold">Link Generated!</h3>
              <p className="text-sm text-muted-foreground">
                Share this link with a friend to start the debate
              </p>
            </div>

            <div className="flex items-center space-x-2 p-3 bg-muted rounded-lg">
              <div className="flex-1 text-sm font-mono bg-background p-2 rounded border overflow-hidden">
                {generatedLink}
              </div>
              <Button size="sm" onClick={copyLink}>
                <Copy className="h-4 w-4" />
              </Button>
            </div>

            <div className="text-xs text-muted-foreground text-center">
              Link expires in 24 hours
            </div>
          </div>
        )}
      </DialogContent>
    </Dialog>
  );
}