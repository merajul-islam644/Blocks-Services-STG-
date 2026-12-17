import { useCallback, useRef, useState } from "react";
import { historyFor, newChatMessageId, runAgentTurn } from "./chatApi";
import type { ChatMessage } from "./chatApi";
import { chatToolSpecs, executeChatTool, isDestructiveTool, toolChipLabel } from "./chatTools";
import type { ChatSettings } from "./chatSettings";

export type ConfirmRequester = (toolName: string, argsJson: string) => Promise<boolean>;

// In-memory conversation -- the transcript is persisted server-side by the
// launcher after each turn; this hook owns the live turn. State updates are
// pure map()/concat() calls; nothing is appended inside a setState updater
// (the classic StrictMode double-append trap around the Stop path).
export function useChat() {
  const [messages, setMessages] = useState<ChatMessage[]>([]);
  const [streaming, setStreaming] = useState(false);
  const abortRef = useRef<AbortController | null>(null);
  // The reply renders as consecutive SEGMENTS: each agent round's text is
  // its own bubble, with tool chips sitting BETWEEN them in true
  // chronological order. segmentRef holds the id deltas currently append
  // to; every onToolStart rotates it, so post-tool text lands in a fresh
  // bubble BELOW the chip (one shared bubble read as "answer first, tools
  // after" — the opposite of what actually happened).
  const segmentRef = useRef(newChatMessageId());

  const send = useCallback(async (text: string, settings: ChatSettings, requestConfirm?: ConfirmRequester) => {
    const prompt = text.trim();
    if (!prompt || streaming) return;

    const userMessage: ChatMessage = { id: newChatMessageId(), role: "user", content: prompt, time: Date.now() };
    const firstSegment = newChatMessageId();
    segmentRef.current = firstSegment;
    // Optimistic assistant placeholder keeps strict turn alternation in the
    // wire history even before the first delta lands. Its timestamp updates
    // on every delta, so when the stream settles it reads as the reply's
    // arrival time, not the send time.
    setMessages((previous) => [...previous, userMessage, { id: firstSegment, role: "assistant", content: "", time: Date.now() }]);

    const controller = new AbortController();
    abortRef.current = controller;
    setStreaming(true);

    // History snapshot taken after the optimistic append, so the wire sees
    // the user turn exactly once.
    const history = historyFor([...messages, userMessage]);

    try {
      await runAgentTurn(
        settings,
        history,
        chatToolSpecs,
        executeChatTool,
        isDestructiveTool,
        {
          onDelta: (delta) => {
            setMessages((previous) => previous.map((message) => (message.id === segmentRef.current ? { ...message, content: message.content + delta, time: Date.now() } : message)));
          },
          onToolStart: (toolName, argsJson) => {
            // Rotate OUTSIDE the updater (the StrictMode double-invoke trap):
            // the next delta opens a fresh segment after this chip. Empty
            // segments are pruned HERE (not only at settle) so a tool-only
            // round's hollow placeholder cannot linger above the chip and
            // show a second "Thinking…" next to the live one below it.
            const chip: ChatMessage = { id: newChatMessageId(), role: "tool", content: toolChipLabel(toolName, argsJson), time: Date.now() };
            const nextSegment = newChatMessageId();
            segmentRef.current = nextSegment;
            setMessages((previous) => [
              ...previous.filter((message) => !(message.role === "assistant" && message.content === "")),
              chip,
              { id: nextSegment, role: "assistant", content: "", time: Date.now() }
            ]);
          },
          // Long-running batch tools (catalog_run_all_safe) stream one
          // updating progress row — which endpoint is firing right now —
          // instead of sitting silent for minutes.
          onProgress: (text) => {
            setMessages((previous) => {
              const last = previous[previous.length - 1];
              if (last && last.role === "progress") {
                return [...previous.slice(0, -1), { ...last, content: text, time: Date.now() }];
              }
              return [...previous, { id: newChatMessageId(), role: "progress", content: text, time: Date.now() }];
            });
          },
          requestConfirmation: async (toolName, argsJson) => (requestConfirm ? await requestConfirm(toolName, argsJson) : false)
        },
        controller.signal
      );
      // Settled: drop every segment that stayed empty -- the pre-delta
      // placeholder, tool-round segments that never got text. Keeps the
      // transcript free of hollow bubbles either way.
      setMessages((previous) => previous.filter((message) => !(message.role === "assistant" && message.content === "")));
    } catch (error) {
      const aborted = controller.signal.aborted;
      setMessages((previous) => {
        const withoutEmptySegments = previous.filter((message) => !(message.role === "assistant" && message.content === ""));
        if (aborted) return withoutEmptySegments;
        const detail = error instanceof Error && error.message ? error.message : "Unknown error";
        return [...withoutEmptySegments, { id: newChatMessageId(), role: "error", content: detail, time: Date.now() }];
      });
    } finally {
      abortRef.current = null;
      setStreaming(false);
    }
  }, [messages, streaming]);

  const stop = useCallback(() => {
    abortRef.current?.abort();
  }, []);

  const clear = useCallback(() => {
    abortRef.current?.abort();
    setMessages([]);
  }, []);

  // Replace the whole transcript (history restore). Aborts any in-flight
  // stream first so a late delta cannot append into the loaded conversation.
  const load = useCallback((loaded: ChatMessage[]) => {
    abortRef.current?.abort();
    setMessages(loaded);
  }, []);

  return { clear, load, messages, send, stop, streaming };
}
