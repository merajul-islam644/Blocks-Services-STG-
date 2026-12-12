import { ArrowLeftRight, Bell, Braces, Building2, CalendarDays, Database, EyeOff, Fingerprint, HardDrive, History, KeyRound, LayoutDashboard, Lock, Mail, Radar, Rocket, Server, ShieldCheck, Table2, Users, Workflow, Copy } from "lucide-react";

// A flat entry navigates; a group entry expands to reveal child routes.
// Each group starts with its own Overview child representing that section.
// Ported verbatim from the reference design — routes without ported features
// render the ComingSoonPage until their feature arrives.
export const navItems = [
  { href: "/", labelKey: "nav.overview", icon: LayoutDashboard },
  {
    labelKey: "nav.logic",
    icon: Workflow,
    children: [
      { href: "/logic", labelKey: "nav.groupOverview", icon: LayoutDashboard },
      { href: "/schedules", labelKey: "nav.schedules", icon: CalendarDays },
      { href: "/workflow", labelKey: "nav.workflow", icon: Workflow },
      { href: "/functions", labelKey: "nav.functions", icon: Braces },
      { href: "/proxy", labelKey: "nav.proxy", icon: ArrowLeftRight }
    ]
  },
  {
    // Blocks OS platform operations — tenant-level plumbing (secret store,
    // captcha config, notification channels, OIDC clients, release pipeline, mail).
    labelKey: "nav.os",
    icon: Server,
    children: [
      { href: "/secrets", labelKey: "nav.secrets", icon: EyeOff },
      { href: "/captcha", labelKey: "nav.captcha", icon: ShieldCheck },
      { href: "/channels", labelKey: "nav.channels", icon: Bell },
      { href: "/oidc", labelKey: "nav.oidc", icon: Fingerprint },
      { href: "/releases", labelKey: "nav.releases", icon: Rocket },
      { href: "/mail", labelKey: "nav.mail", icon: Mail }
    ]
  },
  {
    labelKey: "nav.iam",
    icon: ShieldCheck,
    children: [
      { href: "/iam", labelKey: "nav.groupOverview", icon: LayoutDashboard },
      { href: "/users", labelKey: "nav.users", icon: Users },
      { href: "/roles", labelKey: "nav.roles", icon: KeyRound },
      { href: "/permissions", labelKey: "nav.permissions", icon: Lock },
      { href: "/organizations", labelKey: "nav.organizations", icon: Building2 },
      { href: "/mfa", labelKey: "nav.mfa", icon: ShieldCheck }
    ]
  },
  {
    labelKey: "nav.data",
    icon: Database,
    children: [
      { href: "/data", labelKey: "nav.groupOverview", icon: LayoutDashboard },
      { href: "/records", labelKey: "nav.records", icon: Table2 },
      { href: "/storage", labelKey: "nav.storage", icon: HardDrive },
      { href: "/schemas", labelKey: "nav.schemas", icon: Database },
      { href: "/provider", labelKey: "nav.provider", icon: HardDrive }
    ]
  },
  // Last entries: platform-wide endpoint probe matrix (ported from VendorGate),
  // the saved history of its runs, and the catalog-free duplicate console.
  { href: "/api-audit", labelKey: "nav.apiAudit", icon: Radar },
  { href: "/audit-history", labelKey: "nav.auditHistory", icon: History },
  { href: "/duplicate-api-audit", labelKey: "nav.duplicateApiAudit", icon: Copy }
] as const;
