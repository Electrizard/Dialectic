import { Navigate } from 'react-router-dom';
import { useAuth } from '@/hooks/useAuth';

export function PageSpinner() {
  return (
    <div className="min-h-screen bg-background flex items-center justify-center">
      <div className="animate-spin rounded-full h-8 w-8 border-b-2 border-accent" />
    </div>
  );
}

/** Renders the page once the session is known; sends signed-out visitors to the home page. */
export default function RequireAuth({ children }: { children: React.ReactNode }) {
  const { user, loading } = useAuth();
  if (loading) return <PageSpinner />;
  if (!user) return <Navigate to="/" replace />;
  return <>{children}</>;
}
