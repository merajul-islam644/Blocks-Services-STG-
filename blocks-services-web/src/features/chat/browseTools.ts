// web_* tools — real click/type automation through the LOCAL browse bridge
// (browse-bridge/server.js, started with `npm run browse-bridge`).
//
// Why a bridge process: Playwright drives a browser from Node; it cannot
// run inside this SPA. The bridge is a tiny loopback server owning one
// persistent, headful Chromium on the user's machine — so login-gated
// sites work too (the user logs in once in that window; the profile keeps
// every login even after web_close).
//
// Guardrails:
//  - the endpoint defaults to http://127.0.0.1:8765 (loopback = the
//    user's own machine); it is configurable, not hidden;
//  - file:// navigation is refused client-side (the bridge serves public
//    web automation, not the disk);
//  - localhost/127.0.0.1 navigation is ALLOWED here — that is the point
//    of a local driver;
//  - every bridge call carries its own 30s cap so one hung page cannot
//    stall the agent loop (the engine's AbortSignal does not reach the
//    tool dispatcher in this codebase);
//  - snapshot output is capped so one page cannot blow up the token budget;
//  - when the bridge is down or unauthorized, the tools fail with the
//    exact fix instead of a cryptic network error.

import type { ToolSpec } from "./chatTools";
import { browseBridgeConfig } from "./browseBridgeConfig";

const MAX_SNAPSHOT_CHARS = 10_000;
const BRIDGE_CALL_TIMEOUT_MS = 30_000;

async function callBridge(path: string, payload: Record<string, unknown>): Promise<Record<string, unknown>> {
  const endpoint = browseBridgeConfig.get();
  let response: Response;
  try {
    response = await fetch(`${endpoint}${path}`, {
      method: "POST",
      headers: { "Content-Type": "application/json", "x-bridge-auth": browseBridgeConfig.getToken() },
      body: JSON.stringify(payload),
      signal: AbortSignal.timeout(BRIDGE_CALL_TIMEOUT_MS)
    });
  } catch (error) {
    const detail =
      error instanceof Error && error.name === "TimeoutError" ? "timed out" : error instanceof Error ? error.message : "network error";
    throw new Error(`The browse bridge is not reachable at ${endpoint} — start it with \`npm run browse-bridge\` (${detail}).`);
  }
  const data = (await response.json().catch(() => ({}))) as Record<string, unknown>;
  if (!response.ok) {
    throw new Error(String(data?.error || `Bridge returned HTTP ${response.status}.`));
  }
  return data;
}

function refuseNonWeb(url: string): void {
  if (!/^https?:\/\//i.test(String(url || "").trim())) {
    throw new Error("Only http and https URLs can be opened in the automation browser.");
  }
}

export const WEB_TOOL_SPECS: ToolSpec[] = [
  {
    type: "function",
    function: {
      name: "web_navigate",
      description:
        "Navigate the automation browser (a real Chrome on this machine, via the local browse bridge) to a URL. Works on login-gated pages the user has already logged into in that window. Follow with web_read to see the page.",
      parameters: {
        type: "object",
        properties: { url: { type: "string", description: "Full URL including https://" } },
        required: ["url"]
      }
    }
  },
  {
    type: "function",
    function: {
      name: "web_read",
      description:
        "Read the automation browser's current page as an accessibility snapshot (headings, links, buttons with names). Read it after navigating or acting to see the result.",
      parameters: { type: "object", properties: {}, required: [] }
    }
  },
  {
    type: "function",
    function: {
      name: "web_click",
      description:
        'Click in the automation browser. Target is visible button/link TEXT (e.g. "Sign in") or a CSS selector. Read the page first to find the right target.',
      parameters: {
        type: "object",
        properties: { target: { type: "string", description: "Visible text of the element, or a CSS selector" } },
        required: ["target"]
      }
    }
  },
  {
    type: "function",
    function: {
      name: "web_type",
      description:
        "Type text into a field of the automation browser. Target is placeholder/label text or a CSS selector; optionally press Enter afterwards.",
      parameters: {
        type: "object",
        properties: {
          target: { type: "string", description: "Field placeholder/label text or CSS selector" },
          text: { type: "string", description: "Text to enter" },
          enter: { type: "boolean", description: "Press Enter after typing" }
        },
        required: ["target", "text"]
      }
    }
  },
  {
    type: "function",
    function: {
      name: "web_screenshot",
      description:
        "Capture a PNG screenshot of the automation browser's current page. The bridge saves it to a file and returns the path — this chat cannot display images, so report the file location to the user. Pair with web_read if you also need to know what is on the page.",
      parameters: {
        type: "object",
        properties: { full: { type: "boolean", description: "Capture the full scrollable page instead of just the viewport" } },
        required: []
      }
    }
  },
  {
    type: "function",
    function: {
      name: "web_close",
      description:
        "Close the automation browser window. Use when the user asks to close it, or when a browsing task is done and they want the window gone. All logins are saved in the persistent profile — the next navigation reopens it exactly as it was.",
      parameters: { type: "object", properties: {}, required: [] }
    }
  }
];

// Runs one web tool and returns the result text for the model. Never
// throws — failures come back as ERROR text so the agent loop can tell the
// model what went wrong (same contract as executeChatTool).
export async function executeWebTool(name: string, argsJson: string): Promise<string> {
  let args: Record<string, unknown> = {};
  try {
    args = argsJson ? (JSON.parse(argsJson) as Record<string, unknown>) : {};
  } catch {
    args = {};
  }
  try {
    switch (name) {
      case "web_navigate": {
        const url = String(args.url ?? "").trim();
        refuseNonWeb(url);
        const data = await callBridge("/navigate", { url });
        return `Navigated to "${String(data?.title || "(no title)")}" (${String(data?.url || url)})${
          data?.status ? ` — HTTP ${String(data.status)}` : ""
        }. Use web_read to inspect the page.`;
      }
      case "web_read": {
        const data = await callBridge("/read", {});
        let snapshot = String(data?.snapshot || "");
        if (snapshot.length > MAX_SNAPSHOT_CHARS) {
          snapshot = `${snapshot.slice(0, MAX_SNAPSHOT_CHARS)}\n[Snapshot truncated at ${MAX_SNAPSHOT_CHARS} characters]`;
        }
        return `Page "${String(data?.title || "(no title)")}" (${String(data?.url || "?")}):\n${snapshot}`;
      }
      case "web_click": {
        const target = String(args.target ?? "").trim();
        if (!target) throw new Error("A click target is required (visible text or CSS selector).");
        const data = await callBridge("/click", { target });
        return `Clicked ${String(data?.clicked || target)}. Use web_read to see the new state.`;
      }
      case "web_type": {
        const target = String(args.target ?? "").trim();
        if (!target) throw new Error("A field target is required (placeholder/label text or CSS selector).");
        const enter = args.enter === true;
        const data = await callBridge("/type", { target, text: String(args.text ?? ""), enter });
        return `Typed into ${String(data?.typed || target)}${enter ? " and pressed Enter" : ""}. Use web_read to see the result.`;
      }
      case "web_screenshot": {
        const data = await callBridge("/screenshot", { full: args.full === true });
        const kb = Math.round(Number(data?.bytes || 0) / 1024);
        return `Screenshot saved: ${String(data?.file || "(unknown path)")} (${kb} KB). This chat cannot display images — tell the user where the file is saved.`;
      }
      case "web_close": {
        const data = await callBridge("/close", {});
        return data?.closed
          ? "Automation browser closed. Logins are saved — it reopens with everything intact on the next navigation."
          : "The automation browser is not running.";
      }
      default:
        return `ERROR: unknown tool "${name}"`;
    }
  } catch (error) {
    const detail = error instanceof Error ? error.message : String(error);
    return `ERROR: ${detail.length > 500 ? `${detail.slice(0, 500)}…(truncated)` : detail}`;
  }
}
