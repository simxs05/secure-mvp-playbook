/**
 * App Store Server Notifications V2 endpoint (docs/37, section 6). Anyone can POST here, so the body is
 * size-capped BEFORE it is parsed, and nothing is stored until the signature has been verified.
 */
import { readLimitedText } from "./body";

/** Our limit, not a documented Apple maximum: compare it with the real sizes in your logs. */
export const MAX_NOTIFICATION_BYTES = 256 * 1024;

interface Verified { notificationUUID?: string; data?: { signedTransactionInfo?: string } }
export interface NotificationDeps {
  /** SignedDataVerifier from @apple/app-store-server-library, or a test double. Both methods throw on a bad signature. */
  verifier: {
    verifyAndDecodeNotification(payload: string): Promise<Verified>;
    verifyAndDecodeTransaction(payload: string): Promise<{ originalTransactionId?: string }>;
  };
  /** One transaction: insert notificationUUID (unique) and queue the sync job. */
  saveOnceAndQueue(uuid: string, originalTransactionId?: string): Promise<void>;
}

export async function appleNotification(req: Request, deps: NotificationDeps): Promise<Response> {
  const text = await readLimitedText(req, MAX_NOTIFICATION_BYTES);
  if (text === null) return new Response("too large", { status: 413 });
  let uuid: string;
  let transactionId: string | undefined;
  try {
    const { signedPayload } = JSON.parse(text) as { signedPayload?: unknown };
    if (typeof signedPayload !== "string" || !signedPayload) return new Response("invalid", { status: 400 });
    const note = await deps.verifier.verifyAndDecodeNotification(signedPayload);
    if (!note.notificationUUID) return new Response("invalid", { status: 400 });
    uuid = note.notificationUUID;
    const signedTx = note.data?.signedTransactionInfo;
    if (signedTx) transactionId = (await deps.verifier.verifyAndDecodeTransaction(signedTx)).originalTransactionId;
  } catch {
    return new Response("invalid", { status: 400 }); // Apple retries on 4xx and 5xx
  }
  await deps.saveOnceAndQueue(uuid, transactionId); // a failure here becomes a 500, and Apple tries again
  return new Response(null, { status: 200 });
}
