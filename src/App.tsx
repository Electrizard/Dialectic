import { QueryClient, QueryClientProvider } from "@tanstack/react-query";
import { BrowserRouter, Routes, Route, Navigate, useLocation } from "react-router-dom";
import { AuthProvider } from "@/hooks/useAuth";
import { AccountProvider } from "@/components/ds/account";
import { AuthDialogProvider } from "@/components/auth/AuthDialogProvider";
import { Toaster } from "@/components/ds/Toaster";
import Index from "./pages/Index";
import Dashboard from "./pages/Dashboard";
import Debate from "./pages/Debate";
import MatchFound from "./pages/MatchFound";
import Judgment from "./pages/Judgment";
import CustomGameJoin from "./pages/CustomGameJoin";
import NotFound from "./pages/NotFound";
import ResetPassword from "./pages/ResetPassword";
import Leaderboard from "./pages/Leaderboard";
import History from "./pages/History";
import Account from "./pages/Account";
import Legal from "./pages/Legal";
import RequireAuth from "@/components/RequireAuth";
import ErrorBoundary from "@/components/ErrorBoundary";
import ScrollToTop from "@/components/ScrollToTop";
import PageTitle from "@/components/PageTitle";

const queryClient = new QueryClient();

/** Old links from before the dashboard took in topic choice and matchmaking (2026-12-16). */
function ToDashboard({ browse = false }: { browse?: boolean }) {
  const { search } = useLocation();
  const q = new URLSearchParams(search);
  const out = new URLSearchParams();
  if (q.get("topic")) { out.set("topic", q.get("topic")!); out.set("side", q.get("side") ?? "any"); }
  if (browse) out.set("browse", "1");
  const s = out.toString();
  return <Navigate to={`/dashboard${s ? `?${s}` : ""}`} replace />;
}

const App = () => (
  <QueryClientProvider client={queryClient}>
    <AuthProvider>
      <BrowserRouter>
        <AccountProvider>
          <Toaster />
          <ScrollToTop />
          <PageTitle />
          <ErrorBoundary>
            <AuthDialogProvider>
              <Routes>
                <Route path="/" element={<Index />} />
                <Route path="/dashboard" element={<RequireAuth><Dashboard /></RequireAuth>} />
                <Route path="/debate-entry" element={<ToDashboard />} />
                <Route path="/topic-selection" element={<ToDashboard browse />} />
                <Route path="/queue" element={<ToDashboard />} />
                <Route path="/match/:debateId" element={<RequireAuth><MatchFound /></RequireAuth>} />
                <Route path="/debate/:debateId" element={<RequireAuth><Debate /></RequireAuth>} />
                <Route path="/judgment/:debateId" element={<RequireAuth><Judgment /></RequireAuth>} />
                <Route path="/custom-game/:inviteCode" element={<CustomGameJoin />} />
                <Route path="/reset-password" element={<ResetPassword />} />
                <Route path="/leaderboard" element={<RequireAuth><Leaderboard /></RequireAuth>} />
                <Route path="/history" element={<RequireAuth><History /></RequireAuth>} />
                <Route path="/account" element={<RequireAuth><Account /></RequireAuth>} />
                <Route path="/terms" element={<Legal kind="terms" />} />
                <Route path="/privacy" element={<Legal kind="privacy" />} />
                {/* ADD ALL CUSTOM ROUTES ABOVE THE CATCH-ALL "*" ROUTE */}
                <Route path="*" element={<NotFound />} />
              </Routes>
            </AuthDialogProvider>
          </ErrorBoundary>
        </AccountProvider>
      </BrowserRouter>
    </AuthProvider>
  </QueryClientProvider>
);

export default App;
