/**
 * Crypto-shredding with envelope encryption (chapter 22).
 *
 *   DATA_KEK (secret store) --wraps--> one AES-256-GCM data key per user (D1 table user_keys)
 *   data key --encrypts--> that user's sensitive fields, stored as "v1.<iv>.<ciphertext>"
 *
 * To erase a user, delete their key row. Every ciphertext for that user, in the live database, in
 * exports and in backups, becomes unreadable at once. Backups only stop holding the key once the
 * backups that contain the user_keys row have expired, so keep backup retention short and known.
 *
 * The plaintext and the unwrapped data key never touch the database.
 */
import { appendAudit } from "./audit-log";
import { b64decode, b64encode } from "./crypto";
import type { Env } from "./env";

const VERSION = "v1";
const enc = new TextEncoder();
const dec = new TextDecoder();

/** Thrown when a user's key has been destroyed (or never existed): the data is gone for good. */
export class KeyShreddedError extends Error {
  constructor(userId: string) {
    super(`No data key for user ${userId}: it was shredded or never created`);
    this.name = "KeyShreddedError";
  }
}

async function kek(env: Env): Promise<CryptoKey> {
  const raw = env.DATA_KEK ? b64decode(env.DATA_KEK) : new Uint8Array();
  // Fail closed: a missing or short master key must never fall back to "no encryption".
  if (raw.length !== 32) throw new Error("DATA_KEK must be base64 of exactly 32 bytes");
  return crypto.subtle.importKey("raw", raw, { name: "AES-KW" }, false, ["wrapKey", "unwrapKey"]);
}

async function unwrap(env: Env, wrappedB64: string): Promise<CryptoKey> {
  return crypto.subtle.unwrapKey("raw", b64decode(wrappedB64), await kek(env), "AES-KW", { name: "AES-GCM" }, false, [
    "encrypt",
    "decrypt",
  ]);
}

async function existingKey(env: Env, userId: string): Promise<CryptoKey | null> {
  const row = await env.DB.prepare("SELECT wrapped_key FROM user_keys WHERE user_id = ?1").bind(userId).first<{ wrapped_key: string }>();
  return row ? unwrap(env, row.wrapped_key) : null;
}

/**
 * Returns the user's data key, creating it on first use.
 * INSERT OR IGNORE then SELECT: if two requests create a key at the same time, one insert wins and
 * both read back the winner, so a user can never end up with data under two different keys.
 */
async function keyFor(env: Env, userId: string): Promise<CryptoKey> {
  const found = await existingKey(env, userId);
  if (found) return found;
  const dataKey = (await crypto.subtle.generateKey({ name: "AES-GCM", length: 256 }, true, ["encrypt", "decrypt"])) as CryptoKey;
  const wrapped = await crypto.subtle.wrapKey("raw", dataKey, await kek(env), "AES-KW");
  await env.DB.prepare("INSERT OR IGNORE INTO user_keys (user_id, wrapped_key, created_at) VALUES (?1, ?2, ?3)")
    .bind(userId, b64encode(wrapped), Date.now())
    .run();
  const stored = await existingKey(env, userId);
  if (!stored) throw new KeyShreddedError(userId);
  return stored;
}

/** Binds each ciphertext to its owner, so a ciphertext copied into another user's row fails to decrypt. */
const aad = (userId: string) => enc.encode(`${VERSION}:${userId}`);

export async function encryptForUser(env: Env, userId: string, plaintext: string): Promise<string> {
  const key = await keyFor(env, userId);
  const iv = crypto.getRandomValues(new Uint8Array(12)); // 96-bit random IV, never reused with the same key
  const ct = await crypto.subtle.encrypt({ name: "AES-GCM", iv, additionalData: aad(userId) }, key, enc.encode(plaintext));
  return `${VERSION}.${b64encode(iv)}.${b64encode(ct)}`;
}

export async function decryptForUser(env: Env, userId: string, token: string): Promise<string> {
  const [version, ivB64, ctB64, ...rest] = token.split(".");
  if (version !== VERSION || !ivB64 || !ctB64 || rest.length) throw new Error("Unsupported ciphertext format");
  const key = await existingKey(env, userId); // never create a key on read
  if (!key) throw new KeyShreddedError(userId);
  // AES-GCM authenticates the data: any change to IV, ciphertext or owner makes this throw.
  const pt = await crypto.subtle.decrypt({ name: "AES-GCM", iv: b64decode(ivB64), additionalData: aad(userId) }, key, b64decode(ctB64));
  return dec.decode(pt);
}

/**
 * Erase a user by destroying their data key, and keep a record that it happened (who, when),
 * without any of the erased data. Returns false if there was no key to destroy.
 */
export async function shredUser(env: Env, userId: string, actor = "system"): Promise<boolean> {
  const res = await env.DB.prepare("DELETE FROM user_keys WHERE user_id = ?1").bind(userId).run();
  const shredded = res.meta.changes === 1;
  if (shredded) await appendAudit(env, { actor, action: "user.shredded", target: userId });
  return shredded;
}
