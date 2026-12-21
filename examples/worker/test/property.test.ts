/**
 * Property-based tests (fuzzing) with fast-check: thousands of generated inputs per property,
 * so the guarantees hold for inputs nobody thought to write by hand.
 */
import { describe, expect, it } from "vitest";
import fc from "fast-check";
import { redact, redactString } from "../src/observability";
import { checkCsrf } from "../src/csrf";
import { timingSafeEqual, b64encode, b64decode } from "../src/crypto";
import { isHoneypotPath } from "../src/honeytoken";

const ORIGIN = "https://app.example.com";

describe("property: log redaction never leaks", () => {
  it("emails embedded anywhere in a string are removed", () => {
    fc.assert(
      fc.property(fc.string(), fc.emailAddress(), fc.string(), (pre, email, post) => {
        expect(redactString(`${pre} ${email} ${post}`)).not.toContain(email);
      }),
      { numRuns: 500 },
    );
  });

  it("values under sensitive keys never survive, at any nesting depth", () => {
    const secret = fc.string({ minLength: 12 }).map((s) => `s3cr3t-${s}`);
    fc.assert(
      fc.property(secret, fc.constantFrom("password", "secret", "apiKey", "token", "authorization", "cookie"), (value, key) => {
        const out = JSON.stringify(redact({ a: { b: [{ [key]: value }] } }));
        expect(out).not.toContain(value);
      }),
      { numRuns: 300 },
    );
  });

  it("redact never throws on arbitrary JSON-like input", () => {
    fc.assert(fc.property(fc.jsonValue(), (v) => { expect(() => redact(v)).not.toThrow(); }), { numRuns: 500 });
  });
});

describe("property: CSRF check", () => {
  it("rejects every state-changing request from another origin, whatever the token", () => {
    fc.assert(
      fc.property(fc.webUrl(), fc.constantFrom("POST", "PUT", "PATCH", "DELETE"), fc.string({ minLength: 1 }), (url, method, token) => {
        const origin = new URL(url).origin;
        fc.pre(origin !== ORIGIN);
        const req = new Request(`${ORIGIN}/api/x`, {
          method,
          headers: { Origin: origin, "Sec-Fetch-Site": "cross-site", "X-CSRF-Token": token },
        });
        expect(checkCsrf(req, ORIGIN, token)).toBe(false);
      }),
      { numRuns: 300 },
    );
  });
});

describe("property: crypto helpers", () => {
  it("timingSafeEqual agrees with === for all strings", () => {
    fc.assert(fc.property(fc.string(), fc.string(), (a, b) => { expect(timingSafeEqual(a, b)).toBe(a === b); }), { numRuns: 1000 });
  });

  it("base64 round-trips any bytes", () => {
    fc.assert(fc.property(fc.uint8Array({ maxLength: 512 }), (bytes) => {
      expect(Array.from(b64decode(b64encode(bytes)))).toEqual(Array.from(bytes));
    }), { numRuns: 500 });
  });
});

describe("property: honeypot matching", () => {
  it("never flags normal application paths", () => {
    const seg = fc.stringMatching(/^[a-z0-9-]{1,12}$/);
    fc.assert(
      fc.property(fc.array(seg, { minLength: 1, maxLength: 4 }), (parts) => {
        fc.pre(!["wp-admin", "wp-login.php", "phpmyadmin", ".env", ".git", "admin", "internal"].some((p) => parts.includes(p)));
        expect(isHoneypotPath(`/app/${parts.join("/")}`)).toBe(false);
      }),
      { numRuns: 300 },
    );
  });
});
