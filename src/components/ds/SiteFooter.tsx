import { Link } from 'react-router-dom';
import { SUPPORT_EMAIL } from '@/lib/legal';

/** The links every screen outside a debate carries: the documents, our email address and, signed in, the account page. */
export function SiteFooter({ signedIn = false }: { signedIn?: boolean }) {
  return (
    <footer className="site-foot">
      <span>© {new Date().getFullYear()} Dialectic</span>
      <nav aria-label="Legal">
        <Link to="/terms">Terms of Service</Link>
        <Link to="/privacy">Privacy Policy</Link>
        <a href={`mailto:${SUPPORT_EMAIL}`}>{SUPPORT_EMAIL}</a>
        {signedIn && <Link to="/account">Account</Link>}
      </nav>
    </footer>
  );
}
