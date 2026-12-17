import { Mail, SendHorizonal } from "lucide-react";
import { useState } from "react";
import { useMutation } from "@tanstack/react-query";
import { toast } from "sonner";
import { blocksClient } from "../../lib/blocks/client";
import { useLocalization as useT } from "../../lib/i18n/LocalizationProvider";
import { useCurrentUser } from "../profile/useCurrentUser";
import { PageHeader } from "../../shared/ui/PageHeader";
import { Skeleton } from "../../shared/ui/Skeleton";

// Mail: the SDK exposes send (mail.send / sendToAny); server config, templates
// and mailbox history are CLI-only (blocks-mail skill). This page wires the
// send surface to a real template — daily-status — and states the split.
export function MailPage() {
  const { t } = useT();
  const me = useCurrentUser();
  const email = me.data?.data?.email;
  const [sending, setSending] = useState(false);

  const sendTest = useMutation({
    mutationFn: async () => {
      await blocksClient.mail.send({
        to: [String(email)],
        purpose: "daily-status",
        language: "en-US",
        bodyDataContext: {
          date: new Date().toISOString().slice(0, 10),
          project: "Blocks Services",
          summary: t("mail.testSummary")
        }
      } as Parameters<typeof blocksClient.mail.send>[0]);
    },
    onSuccess: () => { toast.success(t("mail.sentToast")); },
    onError: (err: unknown) => toast.error(err instanceof Error ? err.message : t("common.error"))
  });

  function onSend() {
    setSending(true);
    sendTest.mutate(undefined, { onSettled: () => setSending(false) });
  }

  return (
    <section>
      <PageHeader title={t("mail.title")} subtitle={t("mail.subtitle")} />

      <div className="panel">
        <div className="panel-title"><SendHorizonal size={16} /><span>{t("mail.sendTitle")}</span></div>
        {me.isLoading ? (
          <Skeleton className="skeleton-line" />
        ) : (
          <>
            <p className="muted" style={{ marginTop: 0 }}>{t("mail.sendNote")} <strong>{email}</strong></p>
            <button className="primary-button" disabled={sending || !email} onClick={onSend}>
              {sending ? t("mail.sending") : t("mail.sendButton")}
            </button>
          </>
        )}
      </div>

      <div className="panel">
        <div className="panel-title"><Mail size={16} /><span>{t("mail.configTitle")}</span></div>
        <p className="muted">{t("mail.configNote")}</p>
      </div>

      <div className="panel">
        <div className="panel-title"><Mail size={16} /><span>{t("schedules.managedTitle")}</span></div>
        <p className="muted">{t("mail.managedNote")}</p>
      </div>
    </section>
  );
}
