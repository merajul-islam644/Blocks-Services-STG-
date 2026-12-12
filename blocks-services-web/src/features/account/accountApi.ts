import { blocksClient } from "../../lib/blocks/client";

// Account self-service surface (blocks-iam-account skill): the signed-in user
// acting on their own account. All calls go through the shared client.

export async function changePassword(input: { oldPassword: string; newPassword: string }): Promise<void> {
  await blocksClient.auth.changePassword({
    oldPassword: input.oldPassword,
    newPassword: input.newPassword
  });
}

export async function updateOwnProfile(patch: { firstName?: string; lastName?: string }): Promise<void> {
  await blocksClient.iam.updateMe(patch);
}

// "Sign out everywhere": invalidates every session for the account. The
// caller must clear app-owned session state afterwards (auth.logoutAllSession
// wraps that) — see auth.ts.
export async function logoutAllSessions(): Promise<void> {
  await blocksClient.auth.logoutAll({});
}

// ---------- MFA self-service (blocks-iam-mfa skill) ----------

export type MfaPolicy = {
  enabled: boolean;
  allowedMethods: number[];
  requireMfaForAllUsers: boolean;
  allowUserOptOut: boolean;
  allowBackupCodes: boolean;
  backupCodesCount: number;
};

// Read shape uses names (enabled/allowedMethods); write shape uses numbers
// (enableMfa/userMfaType) — see the skill's read-vs-write asymmetry note.
export async function getMfaPolicy(): Promise<MfaPolicy> {
  const record = (await blocksClient.mfa.config()) as Record<string, unknown>;
  const methods = Array.isArray(record.allowedMethods) ? record.allowedMethods : [];
  return {
    enabled: Boolean(record.enabled),
    allowedMethods: methods.map((entry) => Number(entry)).filter((entry) => Number.isFinite(entry)),
    requireMfaForAllUsers: Boolean(record.requireMfaForAllUsers),
    allowUserOptOut: Boolean(record.allowUserOptOut),
    allowBackupCodes: Boolean(record.allowBackupCodes),
    backupCodesCount: Number(record.backupCodesCount ?? 0)
  };
}

export type TotpSetup = Record<string, unknown>;

export async function startTotpSetup(): Promise<TotpSetup> {
  const response = await blocksClient.mfa.totp.setup();
  return (response && typeof response === "object" ? response : {}) as TotpSetup;
}

export async function verifyTotpSetup(code: string): Promise<void> {
  await blocksClient.mfa.totp.verifySetup({ code });
}

export async function generateOtp(mfaType: number): Promise<string> {
  const response = (await blocksClient.mfa.generate({ mfaType })) as Record<string, unknown>;
  const mfaId = response?.mfaId;
  if (typeof mfaId !== "string" || !mfaId) throw new Error("IAM did not return an mfaId for the OTP challenge.");
  return mfaId;
}

export async function resendOtp(mfaId: string, mfaType: number): Promise<void> {
  await blocksClient.mfa.resend({ mfaId, sendPhoneNumberAsEmailDomain: undefined });
  void mfaType;
}

export async function verifyOtp(input: { mfaId: string; verificationCode: string; authType: number }): Promise<void> {
  await blocksClient.mfa.verify({
    mfaId: input.mfaId,
    verificationCode: input.verificationCode,
    authType: input.authType
  });
}

export async function setActiveMfaMethod(mfaType: 1 | 2): Promise<void> {
  await blocksClient.mfa.setMethod({ mfaType });
}

export async function disableOwnMfa(): Promise<void> {
  await blocksClient.mfa.disable();
}

export async function backupCodesRemaining(): Promise<number> {
  const response = (await blocksClient.mfa.backupCodes.list()) as Record<string, unknown>;
  const remaining = response?.remaining;
  return typeof remaining === "number" ? remaining : 0;
}

// One-time display: the response is the only place the codes exist in plaintext.
export async function generateBackupCodes(): Promise<string[]> {
  const response = (await blocksClient.mfa.backupCodes.generate()) as Record<string, unknown>;
  const keys = ["codes", "backupCodes", "recoveryCodes"];
  for (const key of keys) {
    const value = response?.[key];
    if (Array.isArray(value)) return value.map((entry) => String(entry));
  }
  return [];
}

// ---------- public account flows (no session required) ----------

export async function signupUser(input: { email: string; password: string; firstName?: string; lastName?: string }): Promise<void> {
  await blocksClient.auth.signup({
    email: input.email,
    password: input.password,
    firstName: input.firstName,
    lastName: input.lastName
  });
}

export async function recoverPassword(email: string): Promise<void> {
  await blocksClient.auth.recover({ email });
}

export async function resetPasswordWithCode(code: string, password: string): Promise<void> {
  await blocksClient.auth.resetPassword({ code, password });
}

export async function validateActivationCode(code: string): Promise<boolean> {
  const response = (await blocksClient.auth.validateActivation({ code })) as Record<string, unknown>;
  const valid = response?.valid ?? response?.isValid ?? response?.isSuccess;
  return valid !== false;
}

export async function activateWithCode(input: { code: string; password: string; firstName?: string; lastName?: string }): Promise<void> {
  await blocksClient.auth.activate({
    code: input.code,
    password: input.password,
    firstName: input.firstName,
    lastName: input.lastName
  });
}

export async function resendActivationCode(email: string): Promise<void> {
  await blocksClient.auth.resendActivation({ email });
}

export type LoginOption = Record<string, unknown>;

export async function getLoginOptions(): Promise<LoginOption[]> {
  const response = await blocksClient.auth.loginOptions();
  return Array.isArray(response) ? response.map((entry) => asRecordLite(entry)) : [];
}

function asRecordLite(value: unknown): Record<string, unknown> {
  return (value && typeof value === "object" ? value : {}) as Record<string, unknown>;
}
