import { Toaster } from "@/components/ui/toaster";
import { Toaster as Sonner } from "@/components/ui/sonner";
import { TooltipProvider } from "@/components/ui/tooltip";
import { QueryClient, QueryClientProvider } from "@tanstack/react-query";
import { BrowserRouter, Routes, Route } from "react-router-dom";
import { AuthProvider } from "@/hooks/useAuth";
import Index from "./pages/Index";
import Dashboard from "./pages/Dashboard";
import DebateEntry from "./pages/DebateEntry";
import TopicSelection from "./pages/TopicSelection";
import Queue from "./pages/Queue";
import Debate from "./pages/Debate";
import Judgment from "./pages/Judgment";
import CustomGameJoin from "./pages/CustomGameJoin";
import NotFound from "./pages/NotFound";

const queryClient = new QueryClient();

const App = () => (
  <QueryClientProvider client={queryClient}>
    <AuthProvider>
      <TooltipProvider>
        <Toaster />
        <Sonner />
        <BrowserRouter>
          <Routes>
            <Route path="/" element={<Index />} />
            <Route path="/dashboard" element={<Dashboard />} />
            <Route path="/debate-entry" element={<DebateEntry />} />
            <Route path="/topic-selection" element={<TopicSelection />} />
            <Route path="/queue" element={<Queue />} />
            <Route path="/debate/:debateId" element={<Debate />} />
            <Route path="/judgment/:debateId" element={<Judgment />} />
            <Route path="/custom-game/:inviteCode" element={<CustomGameJoin />} />
            {/* ADD ALL CUSTOM ROUTES ABOVE THE CATCH-ALL "*" ROUTE */}
            <Route path="*" element={<NotFound />} />
          </Routes>
        </BrowserRouter>
      </TooltipProvider>
    </AuthProvider>
  </QueryClientProvider>
);

export default App;
