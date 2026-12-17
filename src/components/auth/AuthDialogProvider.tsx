import { createContext, useCallback, useContext, useMemo, useState, type ReactNode } from 'react';
import { AuthModal } from './AuthModal';

type Mode = 'signin' | 'signup';
const AuthDialogContext = createContext<(mode?: Mode) => void>(() => undefined);

/** One sign-in dialog for the whole app; any screen opens it with useAuthDialog()(mode). */
export function AuthDialogProvider({ children }: { children: ReactNode }) {
  const [mode, setMode] = useState<Mode | null>(null);
  const open = useCallback((m: Mode = 'signin') => setMode(m), []);
  const value = useMemo(() => open, [open]);
  return (
    <AuthDialogContext.Provider value={value}>
      {children}
      <AuthModal isOpen={mode !== null} onClose={() => setMode(null)} defaultMode={mode ?? 'signin'} />
    </AuthDialogContext.Provider>
  );
}

export const useAuthDialog = () => useContext(AuthDialogContext);
