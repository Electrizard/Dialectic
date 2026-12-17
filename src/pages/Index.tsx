import { useEffect, useRef } from 'react';
import { Navigate } from 'react-router-dom';
import { useAuth } from '@/hooks/useAuth';
import { useAuthDialog } from '@/components/auth/AuthDialogProvider';
import { usePageClass } from '@/components/ds/page';
import { createScope } from '@/visual/scope.js';
import { mountHomeK } from '@/visual/home/home-k.js';
import homeHTML from '@/visual/home/home-k.html?raw';
import '@/styles/pages/home.css';

// Set once: React leaves the markup alone after the first render, and the homepage's own code
// (src/visual/home) animates it.
const MARKUP = { __html: homeHTML };

/**
 * Homepage K, Cinematic Exploration, for signed-out visitors. The page is the prototype's markup
 * driven by its imperative scroll choreography, mounted in a disposal scope so leaving the page
 * releases every listener, frame loop and WebGL context.
 */
export default function Index() {
  const { user } = useAuth();
  const openAuth = useAuthDialog();
  const root = useRef<HTMLDivElement>(null);
  usePageClass('home');

  useEffect(() => {
    const el = root.current;
    if (user || !el) return;
    const scope = createScope();
    const year = el.querySelector('[data-year]');
    if (year) year.textContent = `© ${new Date().getFullYear()} Dialectic`;
    // Sign in, Get started and the demo's "Create invite link" open the sign-in dialog.
    scope.on(el, 'click', (e: Event) => {
      const b = (e.target as Element).closest<HTMLElement>('[data-auth]');
      if (b) { e.preventDefault(); openAuth(b.dataset.auth === 'signup' ? 'signup' : 'signin'); }
    });
    scope.on(el, 'submit', (e: Event) => e.preventDefault());
    mountHomeK(scope);
    return () => scope.dispose();
  }, [user, openAuth]);

  if (user) return <Navigate to="/dashboard" replace />;
  return <div ref={root} className="home-root" dangerouslySetInnerHTML={MARKUP} />;
}
