// The shared styles first, so each screen's stylesheet (imported by its page, through App) comes
// after app.css and wins ties, as in the design-lab prototypes.
import './index.css'
import './styles/fonts.css'
import './styles/tokens.css'
import './styles/app.css'
import { createRoot } from 'react-dom/client'
import App from './App.tsx'
import { sweepNotes } from './lib/notes'

// Private debate notes are kept in this browser for 7 days after their debate ends.
try { sweepNotes(window.localStorage); } catch { /* storage blocked */ }

createRoot(document.getElementById("root")!).render(<App />);
