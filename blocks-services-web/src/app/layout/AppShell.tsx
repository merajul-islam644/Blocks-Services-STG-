import { ChevronRight, PanelLeft } from "lucide-react";
import type { LucideIcon } from "lucide-react";
import { useEffect, useState } from "react";
import { NavLink, Outlet, useLocation } from "react-router-dom";
import { LanguageSwitcher } from "./LanguageSwitcher";
import { navItems } from "./navItems";
import { ThemeToggle } from "./ThemeToggle";
import { UserMenu } from "./UserMenu";
import { BlocksLogo } from "../../shared/ui/BlocksLogo";
import { ChatLauncher } from "../../features/chat/ChatLauncher";
import { useLocalization } from "../../lib/i18n/LocalizationProvider";

const COLLAPSED_KEY = "blocks-app:sidebar-collapsed";
const GROUPS_KEY = "blocks-app:nav-groups";
const MOBILE_QUERY = "(max-width: 880px)";

// The chip must reflect the DEPLOYED environment, not the build mode — the
// Release pipeline doesn't pass a distinct Vite mode per environment, so MODE
// lies (stg built with MODE "development" showed "DEV"). The deployment
// domains are stable: dbvdod=dev, sbvdod=stg, pbvdod=prod. VITE_BLOCKS_ENV
// (if the pipeline ever sets it) wins, then the host, then MODE.
const ENV_CHIP: Record<string, string> = { development: "dev", production: "prod", staging: "stg", dev: "dev", stg: "stg", prod: "prod" };
const HOST_CHIP: [RegExp, string][] = [
  [/^sbvdod[.-]/, "stg"],
  [/^pbvdod[.-]/, "prod"],
  [/^dbvdod[.-]/, "dev"],
];
const envChip =
  import.meta.env.VITE_BLOCKS_ENV ||
  (typeof location === "undefined"
    ? null
    : HOST_CHIP.find(([re]) => re.test(location.hostname))?.[1]) ||
  ENV_CHIP[import.meta.env.MODE] ||
  import.meta.env.MODE;

type NavChild = { href: string; labelKey: string; icon: LucideIcon };
type NavEntry =
  | { href: string; labelKey: string; icon: LucideIcon }
  | { labelKey: string; icon: LucideIcon; children: readonly NavChild[] };

const entries = navItems as readonly NavEntry[];

function isGroup(item: NavEntry): item is Extract<NavEntry, { children: readonly NavChild[] }> {
  return "children" in item;
}

function useIsMobile(): boolean {
  const [isMobile, setIsMobile] = useState(() => window.matchMedia(MOBILE_QUERY).matches);

  useEffect(() => {
    const mql = window.matchMedia(MOBILE_QUERY);
    const onChange = () => setIsMobile(mql.matches);
    mql.addEventListener("change", onChange);
    return () => mql.removeEventListener("change", onChange);
  }, []);

  return isMobile;
}

// Same rail + topbar shell as the reference design, wired to react-router.
// Accordion behavior: at most one group is open. Opening another group
// collapses the previous one. A group whose child route is active wins on
// mount, so a deep link never lands in a hidden section.
export function AppShell() {
  const isMobile = useIsMobile();
  const location = useLocation();
  const [collapsedPref, setCollapsedPref] = useState(() => {
    try {
      return localStorage.getItem(COLLAPSED_KEY) === "true";
    } catch {
      return false;
    }
  });
  const [openGroup, setOpenGroup] = useState<string | null>(() => {
    let persisted: string | null = null;
    try {
      const stored = localStorage.getItem(GROUPS_KEY);
      const parsed: unknown = stored ? JSON.parse(stored) : null;
      if (typeof parsed === "string") persisted = parsed;
    } catch { /* corrupted storage — start closed */ }
    const active = entries.find((item) => isGroup(item) && item.children.some((child) => child.href === location.pathname));
    return active && isGroup(active) ? active.labelKey : persisted;
  });
  const { t } = useLocalization();
  const collapsed = collapsedPref || isMobile;
  const activeFlat = entries.find((item) => !isGroup(item) && item.href === location.pathname);
  const activeGroup = entries.find((item) => isGroup(item) && item.children.some((child) => child.href === location.pathname));
  const activeChild = activeGroup && isGroup(activeGroup) ? activeGroup.children.find((child) => child.href === location.pathname) : undefined;
  const activeItem = activeFlat ?? activeChild;

  useEffect(() => {
    try {
      localStorage.setItem(COLLAPSED_KEY, String(collapsedPref));
    } catch { /* per-viewer convenience only */ }
  }, [collapsedPref]);

  useEffect(() => {
    try {
      localStorage.setItem(GROUPS_KEY, JSON.stringify(openGroup));
    } catch { /* per-viewer convenience only */ }
  }, [openGroup]);

  function toggleGroup(labelKey: string) {
    // Same group → collapse it; a different one → swap (accordion).
    setOpenGroup((current) => (current === labelKey ? null : labelKey));
  }

  function openGroupAndSidebar(labelKey: string) {
    setCollapsedPref(false);
    setOpenGroup(labelKey);
  }

  return (
    <div className="shell">
      <aside className={collapsed ? "collapsed" : ""}>
        <div className="sidebar-header">
          {collapsed ? null : (
            <NavLink className="brand" to="/">
              <span className="brand-mark"><BlocksLogo size={16} /></span>
              <span className="brand-name">{t("app.name", "Blocks Services")}</span>
              <span className="env-chip">{envChip}</span>
            </NavLink>
          )}
          {/* Hidden on mobile by CSS (nothing to toggle -- the rail is always
             collapsed there); on desktop it's the only control that can
             re-expand the sidebar, so it must never be the thing collapsing hides. */}
          <button
            className="icon-button sidebar-collapse-toggle"
            onClick={() => setCollapsedPref((value) => !value)}
            aria-label={collapsed ? "Expand sidebar" : "Collapse sidebar"}
          >
            <PanelLeft size={16} />
          </button>
        </div>
        <nav>
          {entries.map((item) => {
            if (!isGroup(item)) {
              return (
                <NavLink
                  key={item.href}
                  to={item.href}
                  end={item.href === "/"}
                  data-tooltip={t(item.labelKey)}
                  className={() => (location.pathname === item.href ? "active" : "")}
                >
                  <item.icon size={18} />
                  {collapsed ? null : <span>{t(item.labelKey)}</span>}
                </NavLink>
              );
            }

            const containsActive = item.children.some((child) => child.href === location.pathname);
            const isOpen = !collapsed && openGroup === item.labelKey;

            if (collapsed) {
              // Icon rail: the group is one icon; clicking expands the whole
              // sidebar and opens the group, so children are reachable.
              return (
                <button
                  key={item.labelKey}
                  className={`nav-group-header${containsActive ? " contains-active" : ""}`}
                  data-tooltip={t(item.labelKey)}
                  onClick={() => openGroupAndSidebar(item.labelKey)}
                >
                  <item.icon size={18} />
                </button>
              );
            }

            return (
              <div key={item.labelKey} className={`nav-group${isOpen ? " open" : ""}`}>
                <button
                  className={`nav-group-header${containsActive ? " contains-active" : ""}`}
                  onClick={() => toggleGroup(item.labelKey)}
                  aria-expanded={isOpen}
                >
                  <item.icon size={18} />
                  <span>{t(item.labelKey)}</span>
                  <ChevronRight size={15} className="nav-group-chevron" />
                </button>
                {/* Always mounted so the grid-rows transition animates the
                    open/close smoothly; the inner box clips collapsed content. */}
                <div className={`nav-group-items${isOpen ? " open" : ""}`}>
                  <div className="nav-group-items-inner">
                    {item.children.map((child) => (
                      <NavLink
                        key={child.href}
                        to={child.href}
                        className={() => (location.pathname === child.href ? "active" : "")}
                      >
                        <child.icon size={15} />
                        <span>{t(child.labelKey)}</span>
                      </NavLink>
                    ))}
                  </div>
                </div>
              </div>
            );
          })}
        </nav>
      </aside>
      <div className="content">
        <header className="topbar">
          {activeItem ? (
            <div className="breadcrumb">
              <activeItem.icon size={16} />
              <span>{t(activeItem.labelKey)}</span>
            </div>
          ) : null}
          <div className="topbar-spacer" />
          <ThemeToggle />
          <LanguageSwitcher />
          <UserMenu />
        </header>
        <main>
          <section>
            <Outlet />
          </section>
        </main>
        <ChatLauncher />
      </div>
    </div>
  );
}
