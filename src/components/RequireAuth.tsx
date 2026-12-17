import { Navigate } from 'react-router-dom';
import { useAuth } from '@/hooks/useAuth';
import { TickLoader } from '@/components/ds/TickLoader';

/** A whole-page wait before there is anything to show, drawn as clock ticks. */
export function PageSpinner({ label = 'Loading' }: { label?: string }) {
  return (
    <div className="cover" style={{ top: 0 }} aria-live="polite">
      <div className="cover-in"><p className="cover-load"><TickLoader label={label} /><span>{label}</span></p></div>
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
