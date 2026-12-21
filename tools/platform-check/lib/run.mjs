/**
 * Runs one provider: fetch its sources (GET only, through lib/http.mjs), then evaluate its checks.
 *
 * A check is pass, fail or unknown. Unknown is never counted as pass: it means the credentials were not
 * set, the token lacked a permission, the API returned an error, or a field was missing from the response.
 */
import { createClient, ReadOnlyViolation } from "./http.mjs";

export const STATUSES = Object.freeze(["pass", "fail", "unknown"]);
export const SEVERITIES = Object.freeze(["high", "medium", "low", "note"]);

export class ConfigError extends Error {
  constructor(message) {
    super(message);
    this.name = "ConfigError";
  }
}

/** Thrown inside evaluate() when a field the check needs is not in the response. */
export class MissingField extends Error {
  constructor(name) {
    super(`field "${name}" was not in the API response`);
    this.name = "MissingField";
  }
}

/** Returns obj[name], or throws MissingField if it is undefined or null. */
export function need(obj, name) {
  const v = obj?.[name];
  if (v === undefined || v === null) throw new MissingField(name);
  return v;
}

function result(provider, check, status, actual) {
  return {
    provider,
    id: check.id,
    title: check.title,
    severity: check.severity,
    status,
    expected: check.expected,
    actual: String(actual ?? ""),
    fix: check.fix,
    chapter: check.chapter,
    doc: check.doc,
  };
}

/**
 * @param {object} provider  definition from lib/providers/*.mjs
 * @param {Record<string,string|undefined>} env
 * @param {Function} [fetchImpl]
 * @returns {Promise<object[]>} one result per check
 */
export async function runProvider(provider, env, fetchImpl = globalThis.fetch) {
  const required = provider.credentials;
  const present = required.filter((k) => env[k]);
  if (present.length === 0) {
    return provider.checks.map((c) => result(provider.name, c, "unknown", `skipped: ${required.join(" and ")} not set`));
  }
  if (present.length < required.length) {
    const missing = required.filter((k) => !env[k]);
    throw new ConfigError(`${provider.name}: ${missing.join(", ")} not set (needed together with ${present.join(", ")})`);
  }
  const invalid = provider.validate?.(env);
  if (invalid) throw new ConfigError(`${provider.name}: ${invalid}`);

  const client = createClient({ baseUrl: provider.baseUrl, token: env[required[0]], fetchImpl });
  const data = {};
  const errors = {};
  for (const source of provider.sources) {
    const dep = (source.after ?? []).find((k) => k in errors);
    if (dep) {
      errors[source.key] = errors[dep];
      continue;
    }
    const path = source.path(env, data);
    if (path == null) {
      errors[source.key] = source.notConfigured ?? "not configured";
      continue;
    }
    try {
      const body = await client.getJson(path);
      // pick() keeps only the fields the checks read. Some responses carry secrets (auth config has
      // SMTP and OAuth secrets, PostgREST config has the JWT secret, env lists carry plain values),
      // so the full body is dropped here and never stored, logged or printed.
      data[source.key] = source.pick(body);
    } catch (e) {
      if (e instanceof ReadOnlyViolation) throw e;
      errors[source.key] = client.redact(e?.message ?? String(e));
    }
  }

  return provider.checks.map((check) => {
    const missing = check.needs.find((k) => k in errors);
    if (missing) return result(provider.name, check, "unknown", errors[missing]);
    try {
      const { status, actual } = check.evaluate(data, env);
      if (!STATUSES.includes(status)) throw new Error(`bad status ${status}`);
      return result(provider.name, check, status, actual);
    } catch (e) {
      const why = e instanceof MissingField ? e.message : "unexpected response shape";
      return result(provider.name, check, "unknown", why);
    }
  });
}
