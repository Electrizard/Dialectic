import { QueryClient, QueryClientProvider } from "@tanstack/react-query";
import { BrowserRouter, Routes, Route } from "react-router-dom";
import { AuthProvider } from "@/hooks/useAuth";
import { AccountProvider } from "@/components/ds/account";
import { AuthDialogProvider } from "@/components/auth/AuthDialogProvider";
import { Toaster } from "@/components/ds/Toaster";
import Index from "./pages/Index";
import Dashboard from "./pages/Dashboard";
import DebateEntry from "./pages/DebateEntry";
import TopicSelection from "./pages/TopicSelection";
import Queue from "./pages/Queue";
import Debate from "./pages/Debate";
import Judgment from "./pages/Judgment";
import CustomGameJoin from "./pages/CustomGameJoin";
import NotFound from "./pages/NotFound";
import ResetPassword from "./pages/ResetPassword";
import Leaderboard from "./pages/Leaderboard";
import History from "./pages/History";
import RequireAuth from "@/components/RequireAuth";
import ErrorBoundary from "@/components/ErrorBoundary";
import ScrollToTop from "@/components/ScrollToTop";

const queryClient = new QueryClient();

const App = () => (
  <QueryClientProvider client={queryClient}>
    <AuthProvider>
      <BrowserRouter>
        <AccountProvider>
          <Toaster />
          <ScrollToTop />
          <ErrorBoundary>
            <AuthDialogProvider>
              <Routes>
                <Route path="/" element={<Index />} />
                <Route path="/dashboard" element={<RequireAuth><Dashboard /></RequireAuth>} />
                <Route path="/debate-entry" element={<RequireAuth><DebateEntry /></RequireAuth>} />
                <Route path="/topic-selection" element={<RequireAuth><TopicSelection /></RequireAuth>} />
                <Route path="/queue" element={<RequireAuth><Queue /></RequireAuth>} />
                <Route path="/debate/:debateId" element={<RequireAuth><Debate /></RequireAuth>} />
                <Route path="/judgment/:debateId" element={<RequireAuth><Judgment /></RequireAuth>} />
                <Route path="/custom-game/:inviteCode" element={<CustomGameJoin />} />
                <Route path="/reset-password" element={<ResetPassword />} />
                <Route path="/leaderboard" element={<RequireAuth><Leaderboard /></RequireAuth>} />
                <Route path="/history" element={<RequireAuth><History /></RequireAuth>} />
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
