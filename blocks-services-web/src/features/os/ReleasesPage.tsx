import { Rocket } from "lucide-react";
import { useLocalization as useT } from "../../lib/i18n/LocalizationProvider";
import { platformInventory } from "../../lib/platform/inventory";
import { EmptyState } from "../../shared/ui/EmptyState";
import { PageHeader } from "../../shared/ui/PageHeader";
import { StatusPill } from "../../shared/ui/StatusPill";

// Blocks Release bindings and recent builds (CLI-only surface: release
// deploy/status/builds). Deploys are triggered from the terminal, not the app.
export function ReleasesPage() {
  const { t } = useT();
  const releases = platformInventory.releases;

  return (
    <section>
      <PageHeader
        title={t("releases.title")}
        subtitle={t("releases.subtitle")}
        actions={<span className="chip">{`${t("workflow.snapshot")}: ${platformInventory.generatedAt.slice(0, 10)}`}</span>}
      />

      {releases.length === 0 ? (
        <EmptyState icon={<Rocket size={28} />} title={t("releases.emptyTitle")} description={t("releases.emptyDesc")} />
      ) : (
        releases.map((release) => (
          <div key={release.repo + release.branch} className="panel">
            <div className="profile-heading" style={{ marginBottom: 8 }}>
              <h3 style={{ margin: 0, fontSize: 18 }}>{release.repo}</h3>
              <StatusPill tone={release.lastStatus === "Succeeded" ? "good" : "warn"}>{release.lastStatus}</StatusPill>
            </div>
            <div className="chips" style={{ margin: "10px 0" }}>
              <span className="chip mono">{release.branch}</span>
              <span className="chip mono">{release.deployedUrl}</span>
              <span className="chip">{t("releases.lastDeployment")}: {new Date(release.lastDeployment).toLocaleString()}</span>
            </div>
            <div className="panel-title"><Rocket size={16} /><span>{t("releases.buildsTitle")}</span></div>
            <ul className="storage-list">
              {release.recentBuilds.map((build) => (
                <li key={build.id} className="storage-row">
                  <span className="storage-open"><span className="storage-name mono">{build.id.slice(0, 8)}…</span></span>
                  <span className="muted storage-meta">{new Date(build.date).toLocaleString()}</span>
                  <span className="muted storage-meta"><StatusPill tone={build.status === "Succeeded" ? "good" : "warn"}>{build.status}</StatusPill></span>
                </li>
              ))}
            </ul>
          </div>
        ))
      )}

      <div className="panel">
        <div className="panel-title"><Rocket size={16} /><span>{t("schedules.managedTitle")}</span></div>
        <p className="muted">{t("releases.managedNote")}</p>
      </div>
    </section>
  );
}
