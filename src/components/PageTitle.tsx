import { useEffect } from 'react';
import { useLocation } from 'react-router-dom';
import { titleFor } from '@/lib/pageTitle';

/** Keeps the browser tab's title in step with the screen. */
export default function PageTitle() {
  const { pathname } = useLocation();
  useEffect(() => { document.title = titleFor(pathname); }, [pathname]);
  return null;
}
