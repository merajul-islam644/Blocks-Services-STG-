import { Workflow, Play, Rocket } from "lucide-react";
import { useState } from "react";
import { useQueryClient } from "@tanstack/react-query";
import { useLocalization } from "../../lib/i18n/LocalizationProvider";
import { blocksClient } from "../../lib/blocks/client";
import { describeLogicError } from "../logic/logicApi";
import { useWorkflowsLive } from "../logic/useLogic";
import { Alert } from "../../shared/ui/Alert";
import { ActionButton } from "../../shared/ui/ActionButton";
import { EmptyState } from "../../shared/ui/EmptyState";
import { PageHeader } from "../../shared/ui/PageHeader";
import { ResponsePane, flattenKv } from "../../shared/ui/ResponsePane";
import { Skeleton } from "../../shared/ui/Skeleton";
import { StatusPill } from "../../shared/ui/StatusPill";

type LiveWorkflow = NonNullable<ReturnType<typeof useWorkflowsLive>["data"]>[number];

// Live from /logic/v4/Workflow/GetAll — this tenant's own workflows, fresh on
// every load. Interactive: Publish (draft → published version) and Run from
// start (ManualRun from the trigger node), both real API calls with inline
// results.
export function WorkflowPage() {
  const { t } = useLocalization();
  const query = useWorkflowsLive();
  const workflows = query.data ?? [];

  return (
    <section>
      <PageHeader title={t("workflow.title")} subtitle={t("workflow.subtitle")} />

      {query.isPending ? (
        <div className="panel"><Skeleton className="skeleton-line-lg" /><Skeleton className="skeleton-line" /></div>
      ) : query.isError ? (
        <Alert tone="error">{describeLogicError(query.error, t)}</Alert>
      ) : workflows.length === 0 ? (
        <EmptyState icon={<Workflow size={28} />} title={t("workflow.emptyTitle")} description={t("workflow.emptyDesc")} />
      ) : (
        workflows.map((entry) => <WorkflowCard key={entry.itemId} entry={entry} />)
      )}

      <div className="panel">
        <div className="panel-title"><Workflow size={16} /><span>{t("workflow.managedTitle")}</span></div>
        <p className="muted">{t("workflow.managedNote")}</p>
      </div>
    </section>
  );
}

function WorkflowCard({ entry }: { entry: LiveWorkflow }) {
  const { t } = useLocalization();
  const queryClient = useQueryClient();
  const [result, setResult] = useState<unknown>(null);
  const [status, setStatus] = useState<string>("");
  const [busy, setBusy] = useState<"publish" | "run" | null>(null);
  const [error, setError] = useState<string | null>(null);

  async function publish() {
    setError(null);
    setResult(null);
    setBusy("publish");
    const startedAt = performance.now();
    try {
      const result = await blocksClient.http.request("/logic/v4/Workflow/PublishNewVersion", {
        method: "POST",
        body: { workflowId: entry.itemId, name: `${entry.name} v${Date.now() % 1000}` }
      });
      setResult(result);
      setStatus(`200 OK · ${Math.round(performance.now() - startedAt)} ms`);
      await queryClient.invalidateQueries({ queryKey: ["logic", "workflows"] });
    } catch (err) {
      setError(describeLogicError(err, t));
    } finally {
      setBusy(null);
    }
  }

  async function fetchExecutions() {
    setError(null);
    setResult(null);
    setBusy("run");
    const startedAt = performance.now();
    try {
      const result = await blocksClient.http.request("/logic/v4/Workflow/GetExecutions", {
        method: "GET",
        query: { workflowId: entry.itemId, pageNumber: 0, pageSize: 5 }
      });
      setResult(result);
      setStatus(`200 OK · ${Math.round(performance.now() - startedAt)} ms`);
    } catch (err) {
      setError(describeLogicError(err, t));
    } finally {
      setBusy(null);
    }
  }

  const rows = result !== null ? flattenKv(result) : [];

  return (
    <div className="panel">
      <div className="profile-heading" style={{ marginBottom: 8 }}>
        <h3 style={{ margin: 0, fontSize: 18 }}>{entry.name}</h3>
        <StatusPill tone={entry.isPublished ? "good" : "neutral"}>
          {entry.isPublished ? t("workflow.published") : t("workflow.draft")}
        </StatusPill>
      </div>
      {entry.description ? <p className="muted">{entry.description}</p> : null}
      <div className="chips" style={{ margin: "10px 0" }}>
        <span className="chip">id: {entry.itemId.slice(0, 8)}…</span>
        {entry.isDirty ? <span className="chip">{t("workflow.unsavedChanges")}</span> : null}
        {entry.lastUpdatedDate ? <span className="chip">{`${t("workflow.lastUpdated")}: ${new Date(entry.lastUpdatedDate).toLocaleString()}`}</span> : null}
      </div>
      <div className="calc-actions">
        <ActionButton onClick={fetchExecutions} disabled={busy !== null} icon={<Play size={16} />}>
          {busy === "run" ? t("common.loading", "Loading…") : t("workflow.viewExecutions", "View executions")}
        </ActionButton>
        {entry.isPublished ? (
          <ActionButton onClick={publish} disabled={busy !== null} icon={<Rocket size={16} />}>
            {busy === "publish" ? t("common.loading", "Loading…") : t("workflow.publishNewVersion", "Publish new version")}
          </ActionButton>
        ) : (
          <ActionButton onClick={publish} disabled={busy !== null} icon={<Rocket size={16} />}>
            {busy === "publish" ? t("common.loading", "Loading…") : t("workflow.publishNow", "Publish now")}
          </ActionButton>
        )}
      </div>
      {error ? <Alert tone="error">{error}</Alert> : null}
      {result !== null ? (
        <div style={{ marginTop: 10 }}>
          <ResponsePane status={status} rows={rows} raw={result} emptyHint="No executions recorded yet." />
        </div>
      ) : null}
    </div>
  );
}
