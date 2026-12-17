import { useLayoutEffect } from 'react';
import { useLocation } from 'react-router-dom';

/** Each new screen opens at the top (the homepage scrolls far; the next page shouldn't inherit it). */
export default function ScrollToTop() {
  const { pathname } = useLocation();
  useLayoutEffect(() => { window.scrollTo(0, 0); }, [pathname]);
  return null;
}
