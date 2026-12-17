import { useEffect, useRef, useState } from "react";
import { Check, Copy, History, MoreVertical, RotateCcw, Send, Settings, Sparkles, Square, X } from "lucide-react";
import { useLocalization as useT } from "../../lib/i18n/LocalizationProvider";
import { ActionButton } from "../../shared/ui/ActionButton";
import { DropdownMenu, DropdownMenuContent, DropdownMenuItem, DropdownMenuTrigger } from "../../shared/ui/dropdown-menu";
import type { ChatMessage } from "./chatApi";
import { isChatConfigured } from "./chatSettings";
import type { ChatSettings } from "./chatSettings";
import type { ChatSession } from "./chatHistory";
import { ChatHistoryView } from "./ChatHistoryView";

export type ChatPanelView = "chat" | "history";

type Props = {
  messages: ChatMessage[];
  onClose: () => void;
  onDeleteSession: (id: string) => void;
  onLoadSession: (session: ChatSession) => void;
  onNewChat: () => void;
  onOpenHistory: () => void;
  onOpenSettings: () => void;
  onBackFromHistory: () => void;
  onSend: (text: string) => void;
  onStop: () => void;
  sessions: ChatSession[];
  sessionsLoading: boolean;
  settings?: ChatSettings;
  settingsLoading: boolean;
  streaming: boolean;
  view: ChatPanelView;
};

export function ChatPanel({ messages, onClose, onDeleteSession, onLoadSession, onNewChat, onOpenHistory, onOpenSettings, onBackFromHistory, onSend, onStop, sessions, sessionsLoading, settings, settingsLoading, streaming, view }: Props) {
  const { t } = useT();
  const [draft, setDraft] = useState("");
  const scrollRef = useRef<HTMLDivElement>(null);

  // Follow the stream only while the reader is already near the bottom --
  // scrolling up to reread must not get yanked back down by the next delta.
  useEffect(() => {
    const scroller = scrollRef.current;
    if (!scroller) return;
    const nearBottom = scroller.scrollHeight - scroller.scrollTop - scroller.clientHeight < 120;
    if (nearBottom) scroller.scrollTop = scroller.scrollHeight;
  }, [messages]);

  const configured = isChatConfigured(settings);

  function submit() {
    const text = draft.trim();
    if (!text || streaming || !configured) return;
    onSend(text);
    setDraft("");
  }

  function onKeyDown(event: React.KeyboardEvent<HTMLTextAreaElement>) {
    // Enter sends; Shift+Enter inserts a newline. The isComposing guard
    // keeps IME keyboards (e.g. Avro/phonetic Bangla) from firing a send on
    // the Enter that confirms a candidate.
    if (event.key === "Enter" && !event.shiftKey && !event.nativeEvent.isComposing) {
      event.preventDefault();
      submit();
    }
  }

  if (view === "history") {
    return (
      <section aria-label={t("chat.history")} className="chat-panel" role="dialog">
        <ChatHistoryView onClose={onClose} onDelete={onDeleteSession} onLoad={onLoadSession} onBack={onBackFromHistory} sessions={sessions} loading={sessionsLoading} />
      </section>
    );
  }

  return (
    <section aria-label={t("chat.title")} className="chat-panel" role="dialog">
      <header className="chat-panel-header">
        <span className="chat-panel-title">
          <Sparkles size={15} />
          {t("chat.title")}
          {configured ? <span className="chat-model">{settings.model}</span> : null}
        </span>        <DropdownMenu>
          <DropdownMenuTrigger asChild>
            <button className="icon-button" aria-label={t("chat.menu")} title={t("chat.menu")}>
              <MoreVertical size={15} />
            </button>
          </DropdownMenuTrigger>
          {/* The shared dropdown content defaults to z-50, which sits behind
              the floating panel (z-70) -- this menu lives above it. */}
          <DropdownMenuContent align="end" className="z-[90]">
            <DropdownMenuItem onSelect={onNewChat}>
              <RotateCcw size={15} />
              {t("chat.newChat")}
            </DropdownMenuItem>
            <DropdownMenuItem onSelect={onOpenHistory}>
              <History size={15} />
              {t("chat.history")}
            </DropdownMenuItem>
            <DropdownMenuItem onSelect={onOpenSettings}>
              <Settings size={15} />
              {t("chat.settings")}
            </DropdownMenuItem>
          </DropdownMenuContent>
        </DropdownMenu>
        <button className="icon-button" onClick={onClose} aria-label={t("chat.close")} title={t("chat.close")}>
          <X size={15} />
        </button>
      </header>

      <div className="chat-messages" ref={scrollRef}>
        {messages.length === 0 ? (
          <div className="chat-empty">
            <Sparkles size={22} />
            {settingsLoading ? (
              <span className="chat-thinking">
                <span className="chat-dot" />
                <span className="chat-dot" />
                <span className="chat-dot" />
              </span>
            ) : configured ? (
              <p>{t("chat.empty")}</p>
            ) : (
              <>
                <p>{t("chat.setupTitle")}</p>
                <p className="chat-config-hint">{t("chat.setupHint")}</p>
                <ActionButton onClick={onOpenSettings}>{t("chat.configure")}</ActionButton>
              </>
            )}
          </div>
        ) : (
          messages.map((message) => {
            // GLM-style thinking models emit reasoning before any visible
            // text, and proxy mode buffers the whole answer anyway -- while
            // the assistant turn is still empty, show a breathing indicator
            // instead of a hollow bubble.
            const isPending = streaming && message.role === "assistant" && message.content === "";
            return isPending
              ? (
                <div key={message.id} className="chat-bubble assistant chat-thinking">
                  {t("chat.thinking")}
                  <span className="chat-dot" />
                  <span className="chat-dot" />
                  <span className="chat-dot" />
                </div>
              )
              : <Bubble key={message.id} message={message} />;
          })
        )}
      </div>

      <footer className="chat-composer">
        <textarea
          disabled={!configured}
          onChange={(event) => setDraft(event.target.value)}
          onKeyDown={onKeyDown}
          placeholder={configured ? t("chat.placeholder") : t("chat.setupTitle")}
          rows={2}
          value={draft}
        />
        {streaming ? (
          <button className="chat-send stop" onClick={onStop} aria-label={t("chat.stop")} title={t("chat.stop")} type="button">
            <Square size={15} />
          </button>
        ) : (
          <button className="chat-send" disabled={!draft.trim() || !configured} onClick={submit} aria-label={t("chat.send")} title={t("chat.send")} type="button">
            <Send size={15} />
          </button>
        )}
      </footer>
    </section>
  );
}

// One rendered message. Tool activity renders as a compact chip without
// the time/copy meta row -- it is process trace, not conversation content.
function Bubble({ message }: { message: ChatMessage }) {
  const { t } = useT();
  const [copied, setCopied] = useState(false);

  if (message.role === "tool" || message.role === "progress") {
    return (
      <div className="chat-bubble tool">{message.content}</div>
    );
  }

  async function copy() {
    try {
      await navigator.clipboard.writeText(message.content);
      setCopied(true);
      window.setTimeout(() => setCopied(false), 1500);
    } catch {
      // Clipboard blocked (non-secure context / permission denied) -- the
      // text is selectable anyway, so a silent no-op beats an error toast.
    }
  }

  const time = new Date(message.time).toLocaleTimeString([], { hour: "2-digit", minute: "2-digit" });

  return (
    <div className={`chat-bubble ${message.role}`}>
      <div className="chat-bubble-text">{message.role === "error" ? `${t("chat.error.prefix")}: ${message.content}` : message.content}</div>
      <div className="chat-meta">
        <span className="chat-time">{time}</span>
        <button
          className="chat-copy"
          onClick={() => void copy()}
          aria-label={copied ? t("chat.copied") : t("chat.copy")}
          title={copied ? t("chat.copied") : t("chat.copy")}
          type="button"
        >
          {copied ? <Check size={12} /> : <Copy size={12} />}
        </button>
      </div>
    </div>
  );
}
