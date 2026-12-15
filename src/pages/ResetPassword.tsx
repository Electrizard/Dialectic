import { useState } from 'react';
import { Link, useNavigate } from 'react-router-dom';
import { Button } from '@/components/ui/button';
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from '@/components/ui/card';
import { Input } from '@/components/ui/input';
import { Label } from '@/components/ui/label';
import { PageSpinner } from '@/components/RequireAuth';
import { useAuth } from '@/hooks/useAuth';
import { useToast } from '@/hooks/use-toast';
import { authRedirectError, MIN_PASSWORD_LENGTH, newPasswordProblem } from '@/lib/authRedirect';

/**
 * Landing page of the password-reset email. Supabase signs the user in from
 * the link (a recovery session), then they choose a new password here.
 * A signed-in user can also use it to change their password.
 */
export default function ResetPassword() {
  const { user, loading, updatePassword } = useAuth();
  const navigate = useNavigate();
  const { toast } = useToast();
  // Read once: the auth client may clear the URL fragment after reading it.
  const [linkError] = useState(() => authRedirectError(window.location.hash, window.location.search));
  const [password, setPassword] = useState('');
  const [confirmation, setConfirmation] = useState('');
  const [problem, setProblem] = useState<string | null>(null);
  const [saving, setSaving] = useState(false);

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    const issue = newPasswordProblem(password, confirmation);
    setProblem(issue);
    if (issue) return;

    setSaving(true);
    const { error } = await updatePassword(password);
    setSaving(false);
    if (error) {
      setProblem(error.message);
      return;
    }
    toast({ title: 'Password updated', description: 'You are signed in with your new password.' });
    navigate('/dashboard', { replace: true });
  };

  if (loading) return <PageSpinner />;

  return (
    <div className="min-h-screen bg-background flex items-center justify-center px-4">
      <Card className="w-full max-w-md">
        <CardHeader>
          <CardTitle>Choose a new password</CardTitle>
          {user?.email && <CardDescription>For {user.email}</CardDescription>}
        </CardHeader>
        <CardContent>
          {!user ? (
            <div className="space-y-4">
              <p className="text-sm text-muted-foreground">
                {linkError ?? 'This reset link is not valid or has expired. Request a new one.'}
              </p>
              <p className="text-sm text-muted-foreground">
                On the home page, choose <span className="font-medium text-foreground">Sign In</span>, then{' '}
                <span className="font-medium text-foreground">Forgot password?</span>
              </p>
              <Button asChild className="w-full">
                <Link to="/">Go to the home page</Link>
              </Button>
            </div>
          ) : (
            <form onSubmit={handleSubmit} className="space-y-4" noValidate>
              <div className="space-y-2">
                <Label htmlFor="new-password">New password</Label>
                <Input
                  id="new-password"
                  type="password"
                  autoComplete="new-password"
                  value={password}
                  onChange={(e) => setPassword(e.target.value)}
                  placeholder={`At least ${MIN_PASSWORD_LENGTH} characters`}
                  required
                  autoFocus
                />
              </div>
              <div className="space-y-2">
                <Label htmlFor="confirm-password">Confirm new password</Label>
                <Input
                  id="confirm-password"
                  type="password"
                  autoComplete="new-password"
                  value={confirmation}
                  onChange={(e) => setConfirmation(e.target.value)}
                  required
                />
              </div>
              {problem && (
                <p role="alert" className="text-sm text-destructive">
                  {problem}
                </p>
              )}
              <Button type="submit" className="w-full" disabled={saving}>
                {saving ? 'Saving...' : 'Save new password'}
              </Button>
            </form>
          )}
        </CardContent>
      </Card>
    </div>
  );
}
