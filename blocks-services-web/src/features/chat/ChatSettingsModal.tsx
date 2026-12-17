import { useEffect, useRef, useState } from "react";
import { useLocalization as useT } from "../../lib/i18n/LocalizationProvider";
import { ActionButton } from "../../shared/ui/ActionButton";
import { Modal } from "../../shared/ui/Modal";
import { testChatConnection } from "./chatApi";
import { browseBridgeConfig } from "./browseBridgeConfig";
import type { ChatProvider, ChatSettings } from "./chatSettings";

type Props = {
  onClose: () => void;
  onSave: (settings: ChatSettings) => void;
  settings?: ChatSettings;
};

type TestState = "idle" | "testing" | "ok" | "fail";

const MODEL_PLACEHOLDERS: Record<ChatProvider, string> = {
  openai: "gpt-4o-mini",
  anthropic: "claude-sonnet-5-5"
};

// Gateway config: API style + base URL + key + model, saved to the user's
// own ChatConfig row in Blocks Data (owner-only). Pre-fills once from the
// current settings and never writes back into the fields while open --
// typing must never be overwritten by async adoption.
export function ChatSettingsModal({ onClose, onSave, settings }: Props) {
  const { t } = useT();
  const [provider, setProvider] = useState<ChatProvider>(settings?.provider ?? "openai");
  // Base URL starts empty -- the gateway address is always typed by hand,
  // never pre-filled with a provider default, and a provider switch leaves
  // the field exactly as it is.
  const [baseUrl, setBaseUrl] = useState(settings?.baseUrl ?? "");
  const [apiKey, setApiKey] = useState(settings?.apiKey ?? "");
  const [model, setModel] = useState(settings?.model ?? "");
  // Browse-bridge pairing (optional, per-machine — stays in localStorage,
  // never rides the ChatConfig row). Blank field = forget the saved value
  // so the .env default applies again.
  const [bridgeUrl, setBridgeUrl] = useState("");
  const [bridgeToken, setBridgeToken] = useState("");
  const [testState, setTestState] = useState<TestState>("idle");
  const [testDetail, setTestDetail] = useState("");

  // Stop applying a test result after the modal is gone.
  const modalAlive = useRef(true);
  useEffect(() => {
    modalAlive.current = true;
    // Prefill the bridge pairing fields with the values currently in force
    // (saved → .env default → built-in default for the URL) so the user
    // sees what the web_* tools will actually use.
    setBridgeUrl(browseBridgeConfig.get());
    setBridgeToken(browseBridgeConfig.getToken());
    return () => {
      modalAlive.current = false;
    };
  }, []);

  function switchProvider(next: ChatProvider) {
    setProvider(next);
    resetTest();
  }

  function resetTest() {
    setTestState("idle");
    setTestDetail("");
  }

  // Tests the values currently in the fields -- not the saved ones -- so
  // "type, test, then save" works in one pass. An ok result shows a snippet
  // of the model's reply, proving the round trip actually completed.
  async function runTest() {
    setTestState("testing");
    setTestDetail("");
    try {
      const reply = await testChatConnection({ baseUrl: baseUrl.trim(), apiKey: apiKey.trim(), model: model.trim(), provider });
      if (!modalAlive.current) return;
      setTestState("ok");
      setTestDetail(reply.trim());
    } catch (error) {
      if (!modalAlive.current) return;
      setTestState("fail");
      setTestDetail(error instanceof Error && error.message ? error.message : t("chat.error.prefix"));
    }
  }

  function save() {
    // Bridge pairing: an edited value is saved, a blanked field clears the
    // saved copy so the .env default applies again. localStorage only —
    // these are per-machine and never enter the ChatConfig payload.
    const nextUrl = bridgeUrl.trim();
    if (nextUrl && nextUrl.replace(/\/+$/, "") !== browseBridgeConfig.get()) {
      browseBridgeConfig.set(nextUrl);
    } else if (!nextUrl) {
      browseBridgeConfig.forget();
    }
    const nextToken = bridgeToken.trim();
    if (nextToken && nextToken !== browseBridgeConfig.getToken()) {
      browseBridgeConfig.setToken(nextToken);
    } else if (!nextToken) {
      browseBridgeConfig.forgetToken();
    }
    onSave({ provider, baseUrl: baseUrl.trim(), apiKey: apiKey.trim(), model: model.trim(), recordId: settings?.recordId });
    onClose();
  }

  const ready = Boolean(baseUrl.trim() && apiKey.trim() && model.trim());

  return (
    <Modal onClose={onClose} title={t("chat.settings.title")}>
      <div className="form-field">
        <span>{t("chat.settings.provider")}</span>
        <select onChange={(event) => switchProvider(event.target.value as ChatProvider)} value={provider}>
          <option value="openai">{t("chat.settings.providerOpenAI")}</option>
          <option value="anthropic">{t("chat.settings.providerAnthropic")}</option>
        </select>
      </div>
      <div className="form-field">
        <span>{t("chat.settings.baseUrl")}</span>
        <input onChange={(event) => setBaseUrl(event.target.value)} placeholder={provider === "anthropic" ? "https://api.anthropic.com" : "https://your-gateway.example.com/v1"} value={baseUrl} />
        <p className="chat-field-hint">
          {provider === "anthropic" ? t("chat.settings.baseUrlHintAnthropic") : t("chat.settings.baseUrlHint")}
        </p>
      </div>
      <div className="form-field">
        <span>{t("chat.settings.apiKey")}</span>
        <input autoComplete="off" onChange={(event) => setApiKey(event.target.value)} type="password" value={apiKey} />
        <p className="chat-field-hint">{t("chat.settings.apiKeyHint")}</p>
      </div>
      <div className="form-field">
        <span>{t("chat.settings.model")}</span>
        <input onChange={(event) => setModel(event.target.value)} placeholder={MODEL_PLACEHOLDERS[provider]} value={model} />
      </div>

      <div className="form-field">
        <span>{t("chat.settings.bridgeUrl")}</span>
        <input autoComplete="off" onChange={(event) => setBridgeUrl(event.target.value)} placeholder="http://127.0.0.1:8765" value={bridgeUrl} />
        <p className="chat-field-hint">{t("chat.settings.bridgeUrlHint")}</p>
      </div>
      <div className="form-field">
        <span>{t("chat.settings.bridgeToken")}</span>
        <input autoComplete="off" onChange={(event) => setBridgeToken(event.target.value)} type="password" value={bridgeToken} />
        <p className="chat-field-hint">{t("chat.settings.bridgeTokenHint")}</p>
      </div>

      <div className="chat-test-row">
        <button className="secondary-button" disabled={!ready || testState === "testing"} onClick={() => void runTest()} type="button">
          {testState === "testing" ? t("chat.test.testing") : t("chat.test.run")}
        </button>
        {testState === "ok" ? (
          <span className="chat-test-result ok">
            ✓ {t("chat.test.ok")}
            {testDetail ? ` — "${testDetail.length > 60 ? `${testDetail.slice(0, 60)}…` : testDetail}"` : ""}
          </span>
        ) : null}
        {testState === "fail" ? (
          <span className="chat-test-result fail">✕ {testDetail}</span>
        ) : null}
      </div>

      <div className="modal-actions">
        <button className="icon-button" onClick={onClose} type="button">{t("common.cancel")}</button>
        <ActionButton disabled={!ready} onClick={save}>{t("chat.settings.save")}</ActionButton>
      </div>
    </Modal>
  );
}
