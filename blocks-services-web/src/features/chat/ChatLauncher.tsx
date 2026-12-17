import { useCallback, useEffect, useRef, useState } from "react";
import { MessageSquare, X } from "lucide-react";
import { toast } from "sonner";
import { useLocalization as useT } from "../../lib/i18n/LocalizationProvider";
import { useChat } from "./useChat";
import type { ConfirmRequester } from "./useChat";
import { ChatPanel } from "./ChatPanel";
import type { ChatPanelView } from "./ChatPanel";
import { ChatSettingsModal } from "./ChatSettingsModal";
import { ActionButton } from "../../shared/ui/ActionButton";
import { Modal } from "../../shared/ui/Modal";
import { newChatMessageId } from "./chatApi";
import { isChatConfigured } from "./chatSettings";
import type { ChatSettings } from "./chatSettings";
import { deleteChatSession, fetchChatSessions, persistChatSession, titleFor, upsertSession } from "./chatHistory";
import type { ChatSession } from "./chatHistory";
import { fetchChatConfig, persistChatConfig } from "./chatConfigStore";

// Bottom-right AI chat launcher. Lives inside AppShell, so it renders on
// every authenticated page; the floating button survives route changes
// (AppShell never remounts) and so does the in-memory conversation.
// Both the gateway config and the conversation history live server-side in
// Blocks Data (ChatConfig + ChatSession schemas, owner-only RLS) -- nothing
// chat-related persists in this browser.
export function ChatLauncher() {
  const { t } = useT();
  const [open, setOpen] = useState(false);
  const [view, setView] = useState<ChatPanelView>("chat");
  const [settingsOpen, setSettingsOpen] = useState(false);
  const [settings, setSettings] = useState<ChatSettings | undefined>();
  const [configLoading, setConfigLoading] = useState(true);
  const [sessions, setSessions] = useState<ChatSession[]>([]);
  const [sessionsLoading, setSessionsLoading] = useState(true);
  const chat = useChat();
  const sessionIdRef = useRef(newChatMessageId());
  const recordIdRef = useRef<string | undefined>(undefined);
  const latestSessionRef = useRef<ChatSession | null>(null);
  const saveChainRef = useRef<Promise<void>>(Promise.resolve());
  // Destructive tool calls park here until the user approves or denies.
  const [pendingConfirm, setPendingConfirm] = useState<{ toolName: string; argsJson: string; resolve: (ok: boolean) => void } | null>(null);

  const requestConfirm = useCallback<ConfirmRequester>((toolName, argsJson) => {
    return new Promise<boolean>((resolve) => {
      setPendingConfirm({ toolName, argsJson, resolve });
    });
  }, []);

  function settleConfirm(approved: boolean) {
    if (!pendingConfirm) return;
    pendingConfirm.resolve(approved);
    setPendingConfirm(null);
  }

  // Load the user's own gateway config + history once; both come from
  // Blocks Data, so the panel stays "loading" until they resolve.
  useEffect(() => {
    let cancelled = false;
    fetchChatConfig()
      .then((config) => {
        if (!cancelled) setSettings(config);
      })
      .catch(() => undefined)
      .finally(() => {
        if (!cancelled) setConfigLoading(false);
      });
    fetchChatSessions()
      .then((loaded) => {
        if (!cancelled) setSessions(loaded);
      })
      .catch(() => undefined)
      .finally(() => {
        if (!cancelled) setSessionsLoading(false);
      });
    return () => {
      cancelled = true;
    };
  }, []);

  const saveSettings = useCallback((next: ChatSettings) => {
    persistChatConfig(next)
      .then((recordId) => {
        setSettings({ ...next, recordId });
        toast.success(t("chat.settings.saved"));
      })
      .catch((error) => {
        const body = (error as { body?: { code?: string; message?: string } })?.body;
        const detail = body?.message || body?.code || (error instanceof Error ? error.message : "");
        const trimmed = detail.length > 140 ? `${detail.slice(0, 140)}…` : detail;
        toast.error(trimmed ? `${t("chat.configSaveFailed")}: ${trimmed}` : t("chat.configSaveFailed"));
      });
  }, [t]);

  // Persist the current conversation once its stream settles. The queue
  // serializes saves: turn 2 always reads the recordId turn 1's create
  // resolved, so a fresh session can never create two records.
  useEffect(() => {
    if (view !== "chat" || chat.streaming) return;
    if (!chat.messages.some((message) => message.role === "user")) return;
    latestSessionRef.current = {
      id: sessionIdRef.current,
      recordId: recordIdRef.current,
      title: titleFor(chat.messages),
      updatedAt: Date.now(),
      messages: chat.messages
    };
    saveChainRef.current = saveChainRef.current.then(async () => {
      const session = latestSessionRef.current;
      if (!session) return;
      try {
        const recordId = await persistChatSession({ ...session, recordId: recordIdRef.current });
        recordIdRef.current = recordId;
        setSessions((previous) => upsertSession(previous, { ...session, recordId }));
      } catch (error) {
        const body = (error as { body?: { code?: string; message?: string } })?.body;
        const detail = body?.message || body?.code || (error instanceof Error ? error.message : "");
        const trimmed = detail.length > 140 ? `${detail.slice(0, 140)}…` : detail;
        toast.error(trimmed ? `${t("chat.historySaveFailed")}: ${trimmed}` : t("chat.historySaveFailed"));
      }
    });
  }, [chat.messages, chat.streaming, view, t]);

  const handleNewChat = useCallback(() => {
    chat.clear();
    sessionIdRef.current = newChatMessageId();
    recordIdRef.current = undefined;
    latestSessionRef.current = null;
  }, [chat]);

  const handleLoadSession = useCallback((session: ChatSession) => {
    chat.load(session.messages);
    sessionIdRef.current = session.id;
    recordIdRef.current = session.recordId;
    setView("chat");
  }, [chat]);

  const handleDeleteSession = useCallback((id: string) => {
    const target = sessions.find((entry) => entry.id === id);
    if (target?.recordId) {
      deleteChatSession(target.recordId).catch(() => toast.error(t("chat.historyDeleteFailed")));
    }
    setSessions((previous) => previous.filter((entry) => entry.id !== id));
    // Deleting the conversation that is currently open resets the composer
    // to a fresh session instead of silently re-saving the deleted one.
    if (id === sessionIdRef.current) {
      sessionIdRef.current = newChatMessageId();
      recordIdRef.current = undefined;
      latestSessionRef.current = null;
      chat.clear();
    }
  }, [sessions, chat, t]);

  return (
    <>
      {open ? (
        <ChatPanel
          messages={chat.messages}
          onClose={() => setOpen(false)}
          onDeleteSession={handleDeleteSession}
          onLoadSession={handleLoadSession}
          onNewChat={handleNewChat}
          onOpenHistory={() => setView("history")}
          onOpenSettings={() => setSettingsOpen(true)}
          onBackFromHistory={() => setView("chat")}
          onSend={(text) => {
            if (isChatConfigured(settings)) void chat.send(text, settings, requestConfirm);
          }}
          onStop={chat.stop}
          sessions={sessions}
          sessionsLoading={sessionsLoading}
          settings={settings}
          settingsLoading={configLoading}
          streaming={chat.streaming}
          view={view}
        />
      ) : null}

      <button
        className="chat-fab"
        onClick={() => setOpen((value) => !value)}
        aria-label={open ? t("chat.close") : t("chat.open")}
        aria-expanded={open}
        type="button"
      >
        {open ? <X size={22} /> : <MessageSquare size={22} />}
      </button>

      {settingsOpen ? (
        <ChatSettingsModal onClose={() => setSettingsOpen(false)} onSave={saveSettings} settings={settings} />
      ) : null}

      {pendingConfirm ? (
        <Modal onClose={() => settleConfirm(false)} title={t("chat.confirm.title")}>
          <p>{t("chat.confirm.body")}</p>
          <pre className="chat-confirm-args">
            {pendingConfirm.toolName}
            {"\n"}
            {(() => {
              try {
                const pretty = JSON.stringify(JSON.parse(pendingConfirm.argsJson), null, 2);
                return pretty.length > 400 ? `${pretty.slice(0, 400)}…` : pretty;
              } catch {
                return pendingConfirm.argsJson.slice(0, 400);
              }
            })()}
          </pre>
          <div className="modal-actions">
            <button className="icon-button" onClick={() => settleConfirm(false)} type="button">{t("chat.confirm.deny")}</button>
            <ActionButton onClick={() => settleConfirm(true)}>{t("chat.confirm.approve")}</ActionButton>
          </div>
        </Modal>
      ) : null}
    </>
  );
}
