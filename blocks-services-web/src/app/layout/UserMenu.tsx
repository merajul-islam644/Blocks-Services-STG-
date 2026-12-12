import { LogOut, UserRound } from "lucide-react";
import { useNavigate } from "react-router-dom";
import { useAuth } from "../providers/AuthProvider";
import { useLocalization } from "../../lib/i18n/LocalizationProvider";
import {
  DropdownMenu,
  DropdownMenuContent,
  DropdownMenuItem,
  DropdownMenuLabel,
  DropdownMenuSeparator,
  DropdownMenuTrigger
} from "../../shared/ui/dropdown-menu";

function initials(claims: { email?: string; name?: string } | null): string {
  const source = claims?.name || claims?.email || "";
  const parts = source.replace(/@.*/, "").split(/[.\s_-]+/).filter(Boolean);
  return parts.slice(0, 2).map((p) => p[0]?.toUpperCase() ?? "").join("") || "?";
}

// Adapted to this app's AuthProvider: the avatar and identity lines come from
// the session claims (userInfo) rather than an IAM profile fetch.
export function UserMenu() {
  const { claims, logout } = useAuth();
  const { t } = useLocalization();
  const navigate = useNavigate();

  const email = typeof claims?.email === "string" ? claims.email : "";
  const name = (typeof claims?.name === "string" && claims.name) || email || "Guest";

  function handleLogout() {
    void logout();
    navigate("/login");
  }

  return (
    <DropdownMenu>
      <DropdownMenuTrigger className="user-menu-trigger" aria-label="Open user menu">
        <span className="avatar avatar-sm">{initials(claims)}</span>
      </DropdownMenuTrigger>
      <DropdownMenuContent align="end" className="min-w-[280px]">
        <DropdownMenuLabel className="flex items-center gap-3 font-normal">
          <span className="avatar avatar-lg">{initials(claims)}</span>
          <div className="grid gap-0.5 overflow-hidden">
            <strong className="truncate text-sm font-semibold">{name}</strong>
            {email ? <small className="truncate text-xs text-[hsl(var(--muted-foreground))]">{email}</small> : null}
          </div>
        </DropdownMenuLabel>
        <DropdownMenuSeparator />
        <DropdownMenuItem onSelect={() => navigate("/profile")}>
          <UserRound size={18} /> {t("nav.profile", "Profile")}
        </DropdownMenuItem>
        <DropdownMenuSeparator />
        <DropdownMenuItem destructive onSelect={handleLogout}>
          <LogOut size={18} /> {t("auth.logout", "Sign out")}
        </DropdownMenuItem>
      </DropdownMenuContent>
    </DropdownMenu>
  );
}
