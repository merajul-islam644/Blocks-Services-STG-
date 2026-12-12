import type { LucideIcon } from "lucide-react";
import { useLocalization } from "../../lib/i18n/LocalizationProvider";
import { PageHeader } from "../../shared/ui/PageHeader";
import { EmptyState } from "../../shared/ui/EmptyState";

/**
 * Placeholder for a sidebar route whose feature has not been ported from the
 * reference app yet. The route, breadcrumb, and design are live; only the
 * feature behind it is pending.
 */
export function ComingSoonPage({ icon: Icon, labelKey, featureKey }: { icon: LucideIcon; labelKey: string; featureKey?: string }) {
  const { t } = useLocalization();
  const title = t(labelKey);

  return (
    <>
      <PageHeader title={title} subtitle={t("comingSoon.subtitle", "The route and design are in place — this feature has not been ported yet.")} />
      <EmptyState
        icon={<Icon size={28} />}
        title={t("comingSoon.title", "Coming soon")}
        description={t(
          "comingSoon.description",
          "This section lives in the reference app as a full feature. Its port is pending — the sidebar, routing, and design system are already wired for it."
        ).replace("{feature}", featureKey ?? title)}
      />
    </>
  );
}
