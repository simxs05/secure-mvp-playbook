import { describe, expect, it, vi } from "vitest";
import { randomToken, sha256Hex, timingSafeEqual } from "../src/crypto";
import { checkCsrf } from "../src/csrf";
import { sessionCookie } from "../src/session";
import { verifyWebhook } from "../src/webhook-verify";

const ORIGIN = "https://app.example.com";

describe("crypto", () => {
  it("makes unique 256-bit base64url tokens", () => {
    const a = randomToken(), b = randomToken();
    expect(a).not.toBe(b);
    expect(a).toMatch(/^[A-Za-z0-9_-]{43}$/);
  });
  it("hashes deterministically", async () => {
    expect(await sha256Hex("abc")).toBe("ba7816bf8f01cfea414140de5dae2223b00361a396177a9cb410ff61f20015ad");
  });
  it("compares in constant time", () => {
    expect(timingSafeEqual("same", "same")).toBe(true);
    expect(timingSafeEqual("same", "sam")).toBe(false);
  });
  it("treats strings of different lengths as different, even when the extra characters are NUL", () => {
    // The byte loop pads the shorter input with 0, so only the length term can tell these apart.
    expect(timingSafeEqual("abc", "abc\u0000")).toBe(false);
    expect(timingSafeEqual("", "\u0000")).toBe(false);
  });
  it("draws tokens from crypto.getRandomValues (a CSPRNG), never Math.random", () => {
    // ASVS 5.0 6.5.3 and 11.5.1. Length and uniqueness can't tell a CSPRNG from Math.random, so the
    // generator is replaced with a known one: the token must be built from exactly its bytes.
    const rng = vi.spyOn(crypto, "getRandomValues").mockImplementation(((a: Uint8Array) => a.fill(0xab)) as never);
    const weak = vi.spyOn(Math, "random");
    try {
      const expected = btoa(String.fromCharCode(...new Uint8Array(32).fill(0xab))).replace(/\+/g, "-").replace(/\//g, "_").replace(/=+$/, "");
      expect(randomToken()).toBe(expected);
      expect(rng).toHaveBeenCalledTimes(1);
      expect(weak).not.toHaveBeenCalled();
    } finally {
      rng.mockRestore();
      weak.mockRestore();
    }
    expect(randomToken()).not.toBe(randomToken()); // the real generator is back
  });
});

describe("session cookie", () => {
  it("uses the __Host- prefix and strict flags", () => {
    const c = sessionCookie("x");
    for (const part of ["__Host-sid=x", "Path=/", "Secure", "HttpOnly", "SameSite=Strict"]) expect(c).toContain(part);
    expect(c).not.toContain("Domain");
  });
});

describe("csrf", () => {
  const req = (h: Record<string, string>, method = "POST") => new Request(`${ORIGIN}/api`, { method, headers: h });
  it("allows same-origin with a valid token", () => {
    expect(checkCsrf(req({ "Sec-Fetch-Site": "same-origin", "X-CSRF-Token": "t1" }), ORIGIN, "t1")).toBe(true);
  });
  it("blocks cross-site requests even with a token", () => {
    expect(checkCsrf(req({ "Sec-Fetch-Site": "cross-site", "X-CSRF-Token": "t1" }), ORIGIN, "t1")).toBe(false);
  });
  it("falls back to Origin when Fetch Metadata is missing", () => {
    expect(checkCsrf(req({ Origin: "https://evil.example", "X-CSRF-Token": "t1" }), ORIGIN, "t1")).toBe(false);
  });
  it("blocks a wrong token", () => {
    expect(checkCsrf(req({ "Sec-Fetch-Site": "same-origin", "X-CSRF-Token": "nope" }), ORIGIN, "t1")).toBe(false);
  });
  it("lets safe methods through", () => {
    expect(checkCsrf(req({}, "GET"), ORIGIN, null)).toBe(true);
  });
});

describe("webhook signature", () => {
  const secretBytes = new Uint8Array(24).fill(7);
  const secret = "whsec_" + btoa(String.fromCharCode(...secretBytes));
  const body = JSON.stringify({ type: "email.delivered", id: "evt_1" });
  const now = 1_700_000_000;

  async function sign(id: string, ts: number, payload: string) {
    const key = await crypto.subtle.importKey("raw", secretBytes, { name: "HMAC", hash: "SHA-256" }, false, ["sign"]);
    const mac = await crypto.subtle.sign("HMAC", key, new TextEncoder().encode(`${id}.${ts}.${payload}`));
    return "v1," + btoa(String.fromCharCode(...new Uint8Array(mac)));
  }
  const headers = (sig: string, ts = now) => new Headers({ "svix-id": "msg_1", "svix-timestamp": String(ts), "svix-signature": sig });

  it("accepts a valid signature", async () => {
    expect(await verifyWebhook(body, headers(await sign("msg_1", now, body)), secret, now)).toBe(true);
  });
  it("accepts when one of several rotated signatures matches", async () => {
    expect(await verifyWebhook(body, headers(`v1,AAAA ${await sign("msg_1", now, body)}`), secret, now)).toBe(true);
  });
  it("rejects a tampered body", async () => {
    expect(await verifyWebhook(body + " ", headers(await sign("msg_1", now, body)), secret, now)).toBe(false);
  });
  it("rejects replays outside the 5-minute window", async () => {
    const old = now - 600;
    expect(await verifyWebhook(body, headers(await sign("msg_1", old, body), old), secret, now)).toBe(false);
  });
  it("rejects missing headers", async () => {
    expect(await verifyWebhook(body, new Headers(), secret, now)).toBe(false);
  });
  it("accepts the previous secret while a rotation is in progress, and only then", async () => {
    const next = "whsec_" + btoa(String.fromCharCode(...new Uint8Array(24).fill(9)));
    const sig = await sign("msg_1", now, body); // signed by a sender that still uses the old secret
    expect(await verifyWebhook(body, headers(sig), [next, secret], now)).toBe(true);
    expect(await verifyWebhook(body, headers(sig), [next, undefined], now)).toBe(false);
    expect(await verifyWebhook(body, headers(sig), [], now)).toBe(false); // nothing configured: fail closed
  });
});
