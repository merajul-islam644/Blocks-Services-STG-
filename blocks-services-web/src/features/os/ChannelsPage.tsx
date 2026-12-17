import { Bell } from "lucide-react";
import { useLocalization as useT } from "../../lib/i18n/LocalizationProvider";
import { platformInventory } from "../../lib/platform/inventory";
import { EmptyState } from "../../shared/ui/EmptyState";
import { PageHeader } from "../../shared/ui/PageHeader";
import { StatusPill } from "../../shared/ui/StatusPill";

// Notification channel configurations (CLI-only surface): which channel and
// persistence each notification type uses. Sending/inbox is the Notifier (topbar bell).
export function ChannelsPage() {
  const { t } = useT();
  const channels = [...platformInventory.channels].sort((a, b) => a.name.localeCompare(b.name));

  return (
    <section>
      <PageHeader
        title={t("channels.title")}
        subtitle={t("channels.subtitle")}
        actions={<span className="chip">{`${platformInventory.channels.length} ${t("channels.countSuffix")}`}</span>}
      />

      {channels.length === 0 ? (
        <EmptyState icon={<Bell size={28} />} title={t("channels.emptyTitle")} description={t("channels.emptyDesc")} />
      ) : (
        <div className="panel" style={{ padding: 0 }}>
          <ul className="storage-list">
            {channels.map((channel) => (
              <li key={channel.name} className="storage-row">
                <span className="storage-open">
                  <span className="service-icon storage-file-icon"><Bell size={16} /></span>
                  <span className="storage-name">
                    <strong>{channel.name}</strong>
                    <span className="muted" style={{ display: "block", fontWeight: 400 }}>{channel.description}</span>
                  </span>
                </span>
                <span className="muted storage-meta">
                  <span className="chips" style={{ marginBottom: 0 }}>
                    {channel.builtIn ? <span className="chip mono">{t("channels.builtIn")}</span> : <span className="chip mono">{t("channels.custom")}</span>}
                    <StatusPill tone={channel.persisted ? "good" : "neutral"}>
                      {channel.persisted ? t("channels.persisted") : t("channels.liveOnly")}
                    </StatusPill>
                  </span>
                </span>
              </li>
            ))}
          </ul>
        </div>
      )}

      <div className="panel">
        <div className="panel-title"><Bell size={16} /><span>{t("schedules.managedTitle")}</span></div>
        <p className="muted">{t("channels.managedNote")}</p>
      </div>
    </section>
  );
}
