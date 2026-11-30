import { useLocation } from "wouter";
import { MapPin, LogOut, LogIn } from "lucide-react";
import { useAuth } from "@/hooks/use-auth";
import {
  DropdownMenu,
  DropdownMenuContent,
  DropdownMenuItem,
  DropdownMenuTrigger,
} from "@/components/ui/dropdown-menu";

/**
 * Account control shared by the app rail and the journey panel.
 * `compact` renders only the avatar badge (rail); otherwise the badge is
 * followed by the username (wide lane footer).
 */
export function SidebarAccount({ compact = false }: { compact?: boolean }) {
  const [, setLocation] = useLocation();
  const { user, logoutMutation } = useAuth();

  const handleLogout = () => {
    logoutMutation.mutate();
    // Redirect to auth page after logout
    setTimeout(() => {
      setLocation("/auth");
    }, 300);
  };

  // Get user initials or default to "JD"
  const userInitials = user?.username
    ? user.username.substring(0, 2).toUpperCase()
    : "JD";

  if (!user) {
    return (
      <button
        className={
          compact
            ? "p-2 rounded-lg hover:bg-gray-100 transition-colors"
            : "flex w-full items-center gap-2 rounded-lg px-2 py-1.5 text-sm text-muted-foreground hover:bg-gray-100 transition-colors"
        }
        onClick={() => setLocation("/auth")}
        aria-label="Login"
      >
        <LogIn className="h-5 w-5" />
        {!compact && <span>Log in</span>}
      </button>
    );
  }

  return (
    <DropdownMenu>
      <DropdownMenuTrigger asChild>
        <button
          className={
            compact
              ? "h-8 w-8 rounded-full bg-primary flex items-center justify-center text-primary-foreground font-medium hover:bg-primary/90 transition-colors"
              : "flex w-full min-w-0 items-center gap-2.5 rounded-lg px-1.5 py-1.5 text-left hover:bg-gray-100 transition-colors"
          }
          aria-label="Account"
        >
          {compact ? (
            userInitials
          ) : (
            <>
              <span className="h-8 w-8 shrink-0 rounded-full bg-primary flex items-center justify-center text-primary-foreground text-sm font-medium">
                {userInitials}
              </span>
              <span className="min-w-0 flex-1 truncate text-sm font-medium text-slate-800">
                {user.username}
              </span>
            </>
          )}
        </button>
      </DropdownMenuTrigger>
      <DropdownMenuContent
        side={compact ? "right" : "top"}
        align={compact ? "end" : "start"}
        className="w-48"
      >
        <DropdownMenuItem
          className="cursor-pointer flex items-center text-destructive"
          onClick={handleLogout}
          disabled={logoutMutation.isPending}
        >
          <LogOut className="mr-2 h-4 w-4" />
          {logoutMutation.isPending ? "Logging out..." : "Logout"}
        </DropdownMenuItem>
      </DropdownMenuContent>
    </DropdownMenu>
  );
}

export default function AppSidebar() {
  return (
    <aside className="fixed left-0 top-0 z-50 h-screen w-16 flex flex-col items-center justify-between py-4 border-r border-gray-200 bg-muted/50">
      <button
        className="p-2 rounded-lg hover:bg-gray-100 transition-colors"
        onClick={() => (window.location.href = "/")}
        aria-label="Home"
      >
        <MapPin className="h-8 w-8 text-primary" />
      </button>
      <SidebarAccount compact />
    </aside>
  );
}
