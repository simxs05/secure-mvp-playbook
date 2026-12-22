import assert from "node:assert/strict";
import { describe, it } from "node:test";
import { ALLOWED_HOSTS, ApiError, assertReadOnly, createClient, ReadOnlyViolation, redact } from "../lib/http.mjs";

const TOKEN = "sbp_secret_token_value_abcdef0123456789";

function recordingFetch(response = { ok: true }) {
  const calls = [];
  const fn = async (url, init) => {
    calls.push({ url, init });
    return new Response(JSON.stringify(response.body ?? {}), { status: response.status ?? 200 });
  };
  fn.calls = calls;
  return fn;
}

describe("read-only guard", () => {
  it("allows GET only", () => {
    assert.equal(assertReadOnly("GET"), "GET");
    assert.equal(assertReadOnly(undefined), "GET");
    for (const m of ["POST", "PUT", "PATCH", "DELETE", "post", "HEAD", "OPTIONS", "TRACE"]) {
      assert.throws(() => assertReadOnly(m), ReadOnlyViolation, m);
    }
  });

  it("refuses a non-GET request before fetch is ever called", async () => {
    const f = recordingFetch();
    const client = createClient({ baseUrl: "https://api.supabase.com", token: TOKEN, fetchImpl: f });
    for (const method of ["POST", "PATCH", "PUT", "DELETE"]) {
      await assert.rejects(client.request("/v1/projects", { method }), ReadOnlyViolation);
    }
    await assert.rejects(client.request("/v1/projects", { body: "{}" }), ReadOnlyViolation);
    assert.equal(f.calls.length, 0);
  });

  it("sends GET with the bearer token, JSON accept header and redirects disabled", async () => {
    const f = recordingFetch({ body: { ok: 1 } });
    const client = createClient({ baseUrl: "https://api.vercel.com", token: TOKEN, fetchImpl: f });
    assert.deepEqual(await client.getJson("/v9/projects/x"), { ok: 1 });
    assert.equal(f.calls[0].init.method, "GET");
    assert.equal(f.calls[0].init.headers.Authorization, `Bearer ${TOKEN}`);
    assert.equal(f.calls[0].init.redirect, "error");
    assert.equal(f.calls[0].init.body, undefined);
  });
});

describe("token destination", () => {
  it("only sends tokens to the three provider API hosts over https", () => {
    assert.deepEqual([...ALLOWED_HOSTS].sort(), ["api.cloudflare.com", "api.supabase.com", "api.vercel.com"]);
    for (const baseUrl of ["http://api.supabase.com", "https://evil.example", "https://api.supabase.com.evil.example"]) {
      assert.throws(() => createClient({ baseUrl, token: TOKEN, fetchImpl: recordingFetch() }), /refusing/);
    }
  });

  it("refuses a path that points at another host", async () => {
    const f = recordingFetch();
    const client = createClient({ baseUrl: "https://api.cloudflare.com", token: TOKEN, fetchImpl: f });
    await assert.rejects(client.request("https://evil.example/x"), /another host/);
    await assert.rejects(client.request("//evil.example/x"), /another host/);
    assert.equal(f.calls.length, 0);
  });
});

describe("token redaction", () => {
  it("redacts the token and any bearer header from text", () => {
    assert.equal(redact(`a ${TOKEN} b`, [TOKEN]), "a [REDACTED] b");
    assert.equal(redact("Authorization: Bearer abc.def-ghi", []), "Authorization: Bearer [REDACTED]");
    assert.equal(redact("short", ["abc"]), "short", "very short values are not treated as secrets");
  });

  it("keeps the token out of API error messages, even when the provider echoes it", async () => {
    const f = recordingFetch({ status: 403, body: { message: `token ${TOKEN} lacks permission` } });
    const client = createClient({ baseUrl: "https://api.supabase.com", token: TOKEN, fetchImpl: f });
    const err = await client.getJson("/v1/projects/x/config/auth").catch((e) => e);
    assert.ok(err instanceof ApiError);
    assert.equal(err.status, 403);
    assert.match(err.message, /returned 403/);
    assert.ok(!err.message.includes(TOKEN), err.message);
    assert.match(err.message, /\[REDACTED\]/);
  });

  it("keeps the token out of network error messages", async () => {
    const f = async () => {
      throw new Error(`connect failed with Bearer ${TOKEN}`);
    };
    const client = createClient({ baseUrl: "https://api.supabase.com", token: TOKEN, fetchImpl: f });
    const err = await client.getJson("/v1/x").catch((e) => e);
    assert.ok(!err.message.includes(TOKEN), err.message);
  });

  it("never puts the response body into an error message", async () => {
    const f = recordingFetch({ status: 500, body: { smtp_pass: "body-secret-value", unrelated: true } });
    const client = createClient({ baseUrl: "https://api.supabase.com", token: TOKEN, fetchImpl: f });
    const err = await client.getJson("/v1/x").catch((e) => e);
    assert.ok(!err.message.includes("body-secret-value"));
  });
});
