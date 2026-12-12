import { blocksClient } from "../../lib/blocks/client";

// Public (pre-auth) account surfaces: signup policy + lifecycle calls that
// don't need a session. Thin wrappers so pages stay declarative.

export async function getPublicSignupSettings(): Promise<{ emailPasswordSignUp: boolean; ssoSignUp: boolean }> {
  const record = (await blocksClient.iam.signupSettings.get()) as Record<string, unknown>;
  const data = (record.data && typeof record.data === "object" ? record.data : record) as Record<string, unknown>;
  return {
    emailPasswordSignUp: Boolean(data.emailPasswordSignUp ?? data.isEmailPasswordSignUp ?? true),
    ssoSignUp: Boolean(data.ssoSignUp ?? data.isSsoSignUp ?? false)
  };
}
