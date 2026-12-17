import { createRoot } from 'react-dom/client'
import App from './App.tsx'
import { sweepNotes } from './lib/notes'
import './index.css'
import './styles/fonts.css'
import './styles/tokens.css'
import './styles/app.css'

// Private debate notes are kept in this browser for 7 days after their debate ends.
try { sweepNotes(window.localStorage); } catch { /* storage blocked */ }

createRoot(document.getElementById("root")!).render(<App />);
