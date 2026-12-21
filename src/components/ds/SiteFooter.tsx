import { Link } from 'react-router-dom';

/** The links every screen outside a debate carries: the documents and, signed in, the account page. */
export function SiteFooter({ signedIn = false }: { signedIn?: boolean }) {
  return (
    <footer className="site-foot">
      <span>© {new Date().getFullYear()} Dialectic</span>
      <nav aria-label="Legal">
        <Link to="/terms">Terms of Service</Link>
        <Link to="/privacy">Privacy Policy</Link>
        {signedIn && <Link to="/account">Account</Link>}
      </nav>
    </footer>
  );
}
