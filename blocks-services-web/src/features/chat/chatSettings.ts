// Chat gateway configuration. Stored per signed-in user in the ChatConfig
// Data schema (owner-only RLS) -- not in localStorage, so the same config
// follows the user across browsers and devices.
export type ChatProvider = "openai" | "anthropic";

export type ChatSettings = {
  provider: ChatProvider;
  baseUrl: string;
  apiKey: string;
  model: string;
  /** Data Gateway ItemId once the config row exists */
  recordId?: string;
};

export function isChatConfigured(settings: ChatSettings | undefined): settings is ChatSettings {
  return Boolean(settings && settings.baseUrl.trim() && settings.apiKey.trim() && settings.model.trim());
}
