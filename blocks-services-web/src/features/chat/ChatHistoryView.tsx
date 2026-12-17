import { ArrowLeft, MessageSquare, Trash2, X } from "lucide-react";
import { useLocalization as useT } from "../../lib/i18n/LocalizationProvider";
import type { ChatSession } from "./chatHistory";

type Props = {
  loading?: boolean;
  onClose: () => void;
  onDelete: (id: string) => void;
  onLoad: (session: ChatSession) => void;
  onBack: () => void;
  sessions: ChatSession[];
};

// The history "page" inside the chat panel: saved conversations, newest
// first, one click to restore one. Rows are plain buttons; delete is a
// nested control that must not trigger the row's load.
export function ChatHistoryView({ loading = false, onClose, onDelete, onLoad, onBack, sessions }: Props) {
  const { t } = useT();
  const ordered = [...sessions].sort((a, b) => b.updatedAt - a.updatedAt);

  return (
    <>
      <header className="chat-panel-header">
        <button className="icon-button" onClick={onBack} aria-label={t("chat.back")} title={t("chat.back")}>
          <ArrowLeft size={15} />
        </button>
        <span className="chat-panel-title">{t("chat.history")}</span>
        <button className="icon-button" onClick={onClose} aria-label={t("chat.close")} title={t("chat.close")}>
          <X size={15} />
        </button>
      </header>

      <div className="chat-history-list">
        {loading ? (
          <div className="chat-history-empty">
            <span className="chat-thinking">
              <span className="chat-dot" />
              <span className="chat-dot" />
              <span className="chat-dot" />
            </span>
          </div>
        ) : ordered.length === 0 ? (
          <div className="chat-history-empty">
            <MessageSquare size={22} />
            <p>{t("chat.historyEmpty")}</p>
          </div>
        ) : (
          ordered.map((session) => (
            <div key={session.id} className="chat-history-row">
              <button className="chat-history-main" onClick={() => onLoad(session)} type="button">
                <span className="chat-history-title">{session.title}</span>
                <span className="chat-history-meta">
                  {new Date(session.updatedAt).toLocaleString([], { day: "numeric", month: "short", hour: "2-digit", minute: "2-digit" })}
                  {" · "}
                  {session.messages.filter((message) => message.role !== "error").length} {t("chat.messages")}
                </span>
              </button>
              <button
                className="chat-history-delete"
                onClick={() => onDelete(session.id)}
                aria-label={t("chat.delete")}
                title={t("chat.delete")}
                type="button"
              >
                <Trash2 size={14} />
              </button>
            </div>
          ))
        )}
      </div>
    </>
  );
}
