import { Switch, Route, useRoute } from "wouter";
import { QueryClientProvider } from "@tanstack/react-query";
import { queryClient } from "./lib/queryClient";
import NotFound from "@/pages/not-found";
import Home from "@/pages/home";
import JourneyDetail from "@/pages/journey-detail";
import JourneyTimeline from "@/pages/journey-timeline";
import JourneyMap from "@/pages/journey-map";
import LocationDetailPage from "@/pages/location-detail";
import AuthPage from "@/pages/auth-page";
import AppSidebar from "@/components/app-sidebar";
import { DragDropProvider } from "@/components/ui/drag-drop-context";
import { AuthProvider } from "@/hooks/use-auth";
import { Toaster } from "@/components/ui/toaster";

import { ProtectedRoute } from "@/lib/protected-route";

function Router() {
  return (
    <Switch>
      <ProtectedRoute path="/" component={Home} />
      <ProtectedRoute path="/journeys/:id" component={JourneyDetail} />
      <ProtectedRoute
        path="/journeys/:id/timeline"
        component={JourneyTimeline}
      />
      <ProtectedRoute path="/journeys/:id/map" component={JourneyMap} />
      <ProtectedRoute path="/locations/:id" component={LocationDetailPage} />
      <Route path="/auth" component={AuthPage} />
      <Route component={NotFound} />
    </Switch>
  );
}

function AppShell() {
  // The journeys overview, the journey pages (details / timeline / map) and
  // the explore location page bring their own full-height panel that takes
  // the place of the icon rail (it hosts the account control too).
  const [isHome] = useRoute("/");
  const [isJourneyDetail] = useRoute("/journeys/:id/:view?");
  const [isLocationDetail] = useRoute("/locations/:id");
  const hasOwnPanel = isHome || isJourneyDetail || isLocationDetail;

  return (
    <div
      className={`bg-neutral-light min-h-screen bg-[#faf9f5] ${hasOwnPanel ? "" : "pl-16"}`}
    >
      {!hasOwnPanel && <AppSidebar />}
      <main>
        <Router />
      </main>
      <Toaster />
    </div>
  );
}

function App() {
  return (
    <QueryClientProvider client={queryClient}>
      <AuthProvider>
        <DragDropProvider>
          <AppShell />
        </DragDropProvider>
      </AuthProvider>
    </QueryClientProvider>
  );
}

export default App;
