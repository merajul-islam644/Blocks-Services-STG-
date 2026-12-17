// Chat keyring — the silent half of the zero-knowledge pattern (the
// SecureVault reference derives its key from a vault PASSWORD; this app's
// requirement was no second password and no unlock step, so the secret is
// the browser itself).
//
// On first use a random non-extractable AES-GCM-256 key is generated and
// persisted in IndexedDB (chatKeyVault) as a key OBJECT — the raw bytes
// never exist anywhere readable. Every later encrypt/decrypt reuses that
// key, so:
//   - the SAME browser decrypts its own envelopes transparently,
//   - a DIFFERENT browser cannot (the envelope was wrapped with a key that
//     lives in the first browser's IndexedDB) — the stored API key must be
//     re-entered once there. That per-browser binding is the deliberate
//     trade-off that replaces the password.
//
// Private-mode browsers that block IndexedDB degrade to a per-tab memory
// key: saving still works, but the envelope only decrypts in this tab.

import { chatKeyVault } from "./chatKeyVault";

const KEY_ID = "chat:aigateway:v1";

let heldKey: CryptoKey | null = null;
let ensureInFlight: Promise<CryptoKey> | null = null;

async function generateKey(): Promise<CryptoKey> {
  // extractable: false — the raw bytes can never be read out of the key.
  return crypto.subtle.generateKey({ name: "AES-GCM", length: 256 }, false, ["encrypt", "decrypt"]);
}

// The one key this browser uses for every chat-config envelope. Generated
// once, persisted once, held in memory afterwards. Single-flight so
// concurrent saves during startup share one generation.
export function ensureChatKey(): Promise<CryptoKey> {
  if (heldKey) return Promise.resolve(heldKey);
  if (!ensureInFlight) {
    ensureInFlight = (async () => {
      const stored = await chatKeyVault.get(KEY_ID).catch(() => null);
      const key = stored ?? (await generateKey());
      if (!stored) {
        try {
          await chatKeyVault.put(KEY_ID, key);
        } catch {
          // Not persisted (private mode, storage blocked) — the in-memory
          // key still works for this tab; envelopes it writes will only
          // decrypt here.
        }
      }
      heldKey = key;
      return key;
    })().finally(() => {
      ensureInFlight = null;
    });
  }
  return ensureInFlight;
}
