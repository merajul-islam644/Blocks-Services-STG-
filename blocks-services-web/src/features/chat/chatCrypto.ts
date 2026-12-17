// Field-level envelope encryption for the chat API key — the persistence
// boundary. Ported from the SecureVault reference (src/lib/vaultCrypto.js):
// the apiKey NEVER reaches the Blocks Data Gateway as plaintext — it is
// wrapped in an AES-GCM-256 envelope with a browser-local keyring key (see
// chatKeyring) and unwrapped in memory when a request is about to fire.
//
// Envelope format: `enc:v1:<base64(iv)>.<base64(ciphertext)>`
// The prefix makes envelopes self-describing:
//   - values without it are legacy plaintext (decrypt passthrough), so
//     ChatConfig rows saved before this change keep working and get wrapped
//     on their next save,
//   - encryptField skips already-wrapped values (idempotent re-saves),
//   - a mismatched key fails GCM authentication and rejects.

export const ENVELOPE_PREFIX = "enc:v1:";
const IV_BYTES = 12;

function toBase64(bytes: Uint8Array): string {
  let binary = "";
  for (const byte of bytes) binary += String.fromCharCode(byte);
  return btoa(binary);
}

function fromBase64(b64: string): Uint8Array<ArrayBuffer> {
  const binary = atob(b64);
  const bytes = new Uint8Array(new ArrayBuffer(binary.length));
  for (let i = 0; i < binary.length; i += 1) bytes[i] = binary.charCodeAt(i);
  return bytes;
}

export function isEnvelope(value: unknown): boolean {
  return typeof value === "string" && value.startsWith(ENVELOPE_PREFIX);
}

// Wrap a plaintext value, or pass through:
//   - empty string  -> stays empty (nothing to protect),
//   - an envelope   -> returned unchanged (idempotent re-saves).
export async function encryptField(key: CryptoKey, plaintext: string): Promise<string> {
  const value = plaintext ?? "";
  if (value === "") return "";
  if (isEnvelope(value)) return value;
  const iv = crypto.getRandomValues(new Uint8Array(IV_BYTES));
  const ciphertext = await crypto.subtle.encrypt({ name: "AES-GCM", iv }, key, new TextEncoder().encode(value));
  return `${ENVELOPE_PREFIX}${toBase64(iv)}.${toBase64(new Uint8Array(ciphertext))}`;
}

// Unwrap an envelope with the keyring key, or pass through:
//   - empty string / null -> '',
//   - a legacy plaintext value (no envelope prefix) -> unchanged.
// A mismatched key fails GCM authentication and rejects — the caller treats
// that as "this browser cannot read the stored key".
export async function decryptField(key: CryptoKey, value: string | null | undefined): Promise<string> {
  if (value == null || value === "") return "";
  if (!isEnvelope(value)) return value;
  const body = value.slice(ENVELOPE_PREFIX.length);
  const dot = body.indexOf(".");
  if (dot === -1) throw new Error("Malformed chat key envelope: missing IV separator");
  const iv = fromBase64(body.slice(0, dot));
  const ciphertext = fromBase64(body.slice(dot + 1));
  const plaintext = await crypto.subtle.decrypt({ name: "AES-GCM", iv }, key, ciphertext);
  return new TextDecoder().decode(plaintext);
}
