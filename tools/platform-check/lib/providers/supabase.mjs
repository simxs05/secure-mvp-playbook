/**
 * Supabase Management API (https://api.supabase.com), personal access token.
 * Endpoints and field names checked against the official OpenAPI document,
 * https://api.supabase.com/api/v1-json, and the reference at https://supabase.com/docs/reference/api.
 */
import { need } from "../run.mjs";

const REF = "https://supabase.com/docs/reference/api/";
const isLoopback = (host) => host === "localhost" || host === "127.0.0.1" || host === "[::1]";

/** Splits Supabase's comma-separated uri_allow_list and returns the entries that are too broad. */
export function broadRedirects(list) {
  const bad = [];
  for (const raw of String(list ?? "").split(",").map((s) => s.trim()).filter(Boolean)) {
    const m = raw.match(/^([a-z][a-z0-9+.-]*):\/\/([^/?#]*)/i);
    if (!m) {
      if (raw.includes("*")) bad.push(raw);
      continue; // custom schemes for mobile deep links, e.g. com.example.app:/callback
    }
    const [, scheme, host] = m;
    if (host.includes("*")) bad.push(raw); // wildcard in the host: any matching subdomain can receive tokens
    else if (scheme.toLowerCase() === "http" && !isLoopback(host.replace(/:\d+$/, ""))) bad.push(raw);
  }
  return bad;
}

export const supabase = {
  name: "supabase",
  baseUrl: "https://api.supabase.com",
  credentials: ["SUPABASE_ACCESS_TOKEN", "SUPABASE_PROJECT_REF"],
  validate(env) {
    // The OpenAPI document defines a project ref as exactly 20 lowercase letters.
    if (!/^[a-z]{20}$/.test(env.SUPABASE_PROJECT_REF)) return "SUPABASE_PROJECT_REF must be 20 lowercase letters";
    return null;
  },
  sources: [
    {
      key: "auth",
      path: (env) => `/v1/projects/${env.SUPABASE_PROJECT_REF}/config/auth`,
      pick: (b) => ({
        password_hibp_enabled: b.password_hibp_enabled,
        password_min_length: b.password_min_length,
        external_email_enabled: b.external_email_enabled,
        mailer_autoconfirm: b.mailer_autoconfirm,
        jwt_exp: b.jwt_exp,
        mfa_totp_enroll_enabled: b.mfa_totp_enroll_enabled,
        mfa_totp_verify_enabled: b.mfa_totp_verify_enabled,
        mfa_web_authn_enroll_enabled: b.mfa_web_authn_enroll_enabled,
        mfa_web_authn_verify_enabled: b.mfa_web_authn_verify_enabled,
        site_url: b.site_url,
        uri_allow_list: b.uri_allow_list,
        refresh_token_rotation_enabled: b.refresh_token_rotation_enabled,
        external_anonymous_users_enabled: b.external_anonymous_users_enabled,
        mailer_secure_email_change_enabled: b.mailer_secure_email_change_enabled,
        security_captcha_enabled: b.security_captcha_enabled,
      }),
    },
    {
      key: "network",
      path: (env) => `/v1/projects/${env.SUPABASE_PROJECT_REF}/network-restrictions`,
      pick: (b) => ({ entitlement: b.entitlement, status: b.status, config: b.config }),
    },
    {
      key: "ssl",
      path: (env) => `/v1/projects/${env.SUPABASE_PROJECT_REF}/ssl-enforcement`,
      pick: (b) => ({ currentConfig: b.currentConfig, appliedSuccessfully: b.appliedSuccessfully }),
    },
    {
      key: "backups",
      path: (env) => `/v1/projects/${env.SUPABASE_PROJECT_REF}/database/backups`,
      pick: (b) => ({
        pitr_enabled: b.pitr_enabled,
        backups: Array.isArray(b.backups) ? b.backups.map((x) => ({ status: x.status, inserted_at: x.inserted_at })) : b.backups,
      }),
    },
    {
      key: "postgrest",
      path: (env) => `/v1/projects/${env.SUPABASE_PROJECT_REF}/postgrest`,
      pick: (b) => ({ db_schema: b.db_schema }), // the response also holds jwt_secret: never kept
    },
    {
      key: "buckets",
      path: (env) => `/v1/projects/${env.SUPABASE_PROJECT_REF}/storage/buckets`,
      pick: (b) => (Array.isArray(b) ? b.map((x) => ({ name: x.name, public: x.public })) : null),
    },
    {
      key: "advisors",
      path: (env) => `/v1/projects/${env.SUPABASE_PROJECT_REF}/advisors/security`,
      pick: (b) => ({ lints: Array.isArray(b.lints) ? b.lints.map((l) => ({ name: l.name, level: l.level })) : b.lints }),
    },
  ],
  checks: [
    {
      id: "supabase.auth.leaked-password-protection",
      title: "Leaked password protection is on",
      severity: "medium",
      expected: "password_hibp_enabled = true",
      chapter: "docs/21-advanced-platforms.md",
      fix: "Authentication > Providers > Email: turn on leaked password protection (paid plans). Chapter 21, section 4.",
      doc: `${REF}v1-get-auth-service-config`,
      needs: ["auth"],
      evaluate: ({ auth }) => {
        const v = need(auth, "password_hibp_enabled");
        return { status: v === true ? "pass" : "fail", actual: `password_hibp_enabled = ${v}` };
      },
    },
    {
      id: "supabase.auth.password-min-length",
      title: "Minimum password length is at least 8",
      severity: "medium",
      expected: "password_min_length >= 8",
      chapter: "docs/21-advanced-platforms.md",
      fix: "Authentication > Providers > Email: set the minimum password length to 8 or more (ASVS 5.0 6.2.1). Chapter 21, section 4.",
      doc: `${REF}v1-get-auth-service-config`,
      needs: ["auth"],
      evaluate: ({ auth }) => {
        const v = need(auth, "password_min_length");
        return { status: v >= 8 ? "pass" : "fail", actual: `password_min_length = ${v}` };
      },
    },
    {
      id: "supabase.auth.email-confirmation",
      title: "Email sign-ups must confirm their address",
      severity: "medium",
      expected: "mailer_autoconfirm = false (or email sign-in disabled)",
      chapter: "docs/21-advanced-platforms.md",
      fix: "Authentication > Providers > Email: turn on Confirm email. Chapter 21, section 4.",
      doc: `${REF}v1-get-auth-service-config`,
      needs: ["auth"],
      evaluate: ({ auth }) => {
        if (auth.external_email_enabled === false) return { status: "pass", actual: "email sign-in disabled" };
        const v = need(auth, "mailer_autoconfirm");
        return { status: v === false ? "pass" : "fail", actual: `mailer_autoconfirm = ${v}` };
      },
    },
    {
      id: "supabase.auth.jwt-expiry",
      title: "Access tokens expire within an hour",
      severity: "medium",
      expected: "jwt_exp <= 3600 seconds",
      chapter: "docs/15-supabase.md",
      fix: "Project Settings > JWT: set the access token expiry to 3600 seconds or less. Chapter 15, section 4.",
      doc: `${REF}v1-get-auth-service-config`,
      needs: ["auth"],
      evaluate: ({ auth }) => {
        const v = need(auth, "jwt_exp");
        return { status: v > 0 && v <= 3600 ? "pass" : "fail", actual: `jwt_exp = ${v}` };
      },
    },
    {
      id: "supabase.auth.mfa-available",
      title: "An MFA factor (TOTP or WebAuthn) can be enrolled and verified",
      severity: "medium",
      expected: "mfa_totp_enroll_enabled and mfa_totp_verify_enabled, or the WebAuthn pair, = true",
      chapter: "docs/21-advanced-platforms.md",
      fix: "Authentication > Multi-Factor: enable TOTP, then require aal2 in RLS for staff (chapter 21, section 2).",
      doc: `${REF}v1-get-auth-service-config`,
      needs: ["auth"],
      evaluate: ({ auth }) => {
        const totp = auth.mfa_totp_enroll_enabled === true && auth.mfa_totp_verify_enabled === true;
        const webauthn = auth.mfa_web_authn_enroll_enabled === true && auth.mfa_web_authn_verify_enabled === true;
        if (!totp && !webauthn && auth.mfa_totp_enroll_enabled === undefined) need(auth, "mfa_totp_enroll_enabled");
        return {
          status: totp || webauthn ? "pass" : "fail",
          actual: `totp enroll/verify = ${auth.mfa_totp_enroll_enabled}/${auth.mfa_totp_verify_enabled}, webauthn = ${auth.mfa_web_authn_enroll_enabled}/${auth.mfa_web_authn_verify_enabled}`,
        };
      },
    },
    {
      id: "supabase.auth.site-url",
      title: "Site URL is a valid https origin",
      severity: "high",
      expected: "site_url parses as an https:// URL that is not localhost",
      chapter: "docs/15-supabase.md",
      fix: "Authentication > URL Configuration: set the Site URL to your production https origin and check it character by character. Chapter 15, section 4.",
      doc: `${REF}v1-get-auth-service-config`,
      needs: ["auth"],
      evaluate: ({ auth }) => {
        const v = need(auth, "site_url");
        let ok = false;
        try {
          const u = new URL(v);
          ok = u.protocol === "https:" && !isLoopback(u.hostname);
        } catch {
          ok = false;
        }
        return { status: ok ? "pass" : "fail", actual: `site_url = ${v}` };
      },
    },
    {
      id: "supabase.auth.redirect-allow-list",
      title: "Redirect allow list has no wildcard hosts and no plain http",
      severity: "high",
      expected: "every uri_allow_list entry names an exact https host (http only for localhost)",
      chapter: "docs/15-supabase.md",
      fix: "Authentication > URL Configuration: replace wildcard hosts with exact origins (with and without the trailing slash). Chapter 15, section 4; chapter 16, section 6.",
      doc: `${REF}v1-get-auth-service-config`,
      needs: ["auth"],
      evaluate: ({ auth }) => {
        const list = auth.uri_allow_list ?? "";
        const bad = broadRedirects(list);
        const n = String(list).split(",").filter((s) => s.trim()).length;
        return { status: bad.length ? "fail" : "pass", actual: bad.length ? `too broad: ${bad.join(", ")}` : `${n} exact entr${n === 1 ? "y" : "ies"}` };
      },
    },
    {
      id: "supabase.auth.refresh-token-rotation",
      title: "Refresh token rotation is on",
      severity: "medium",
      expected: "refresh_token_rotation_enabled = true",
      chapter: "docs/21-advanced-platforms.md",
      fix: "Authentication > Sessions: turn on refresh token rotation with a short reuse interval. Chapter 21, section 4.",
      doc: `${REF}v1-get-auth-service-config`,
      needs: ["auth"],
      evaluate: ({ auth }) => {
        const v = need(auth, "refresh_token_rotation_enabled");
        return { status: v === true ? "pass" : "fail", actual: `refresh_token_rotation_enabled = ${v}` };
      },
    },
    {
      id: "supabase.auth.anonymous-sign-ins-off",
      title: "Anonymous sign-ins are off",
      severity: "low",
      expected: "external_anonymous_users_enabled = false (unless the product uses them)",
      chapter: "docs/21-advanced-platforms.md",
      fix: "Authentication > Providers: disable anonymous sign-ins and every method you don't use. Chapter 21, section 4.",
      doc: `${REF}v1-get-auth-service-config`,
      needs: ["auth"],
      evaluate: ({ auth }) => {
        const v = need(auth, "external_anonymous_users_enabled");
        return { status: v === false ? "pass" : "fail", actual: `external_anonymous_users_enabled = ${v}` };
      },
    },
    {
      id: "supabase.auth.secure-email-change",
      title: "Email changes are confirmed on both addresses",
      severity: "low",
      expected: "mailer_secure_email_change_enabled = true",
      chapter: "docs/15-supabase.md",
      fix: "Authentication > Providers > Email: turn on Secure email change (double_confirm_changes). Chapter 15, section 4.",
      doc: `${REF}v1-get-auth-service-config`,
      needs: ["auth"],
      evaluate: ({ auth }) => {
        const v = need(auth, "mailer_secure_email_change_enabled");
        return { status: v === true ? "pass" : "fail", actual: `mailer_secure_email_change_enabled = ${v}` };
      },
    },
    {
      id: "supabase.auth.captcha",
      title: "CAPTCHA protects sign-up, sign-in and password reset",
      severity: "low",
      expected: "security_captcha_enabled = true",
      chapter: "docs/21-advanced-platforms.md",
      fix: "Authentication > Attack Protection: enable CAPTCHA (Turnstile or hCaptcha). Chapter 21, section 4.",
      doc: `${REF}v1-get-auth-service-config`,
      needs: ["auth"],
      evaluate: ({ auth }) => {
        const v = need(auth, "security_captcha_enabled");
        return { status: v === true ? "pass" : "fail", actual: `security_captcha_enabled = ${v}` };
      },
    },
    {
      id: "supabase.db.network-restrictions",
      title: "Direct database access is limited to known IP ranges",
      severity: "medium",
      expected: "dbAllowedCidrs and dbAllowedCidrsV6 set, without 0.0.0.0/0 or ::/0",
      chapter: "docs/21-advanced-platforms.md",
      fix: "Database > Network Restrictions: allow only your server and CI ranges. Chapter 21, section 5.",
      doc: `${REF}v1-get-network-restrictions`,
      needs: ["network"],
      evaluate: ({ network }) => {
        if (network.entitlement === "disallowed") return { status: "unknown", actual: "network restrictions are not available on this plan" };
        const cfg = need(network, "config");
        const v4 = cfg.dbAllowedCidrs ?? [];
        const v6 = cfg.dbAllowedCidrsV6 ?? [];
        const open = v4.includes("0.0.0.0/0") || v6.includes("::/0") || (v4.length === 0 && v6.length === 0);
        return { status: open ? "fail" : "pass", actual: `IPv4 ${JSON.stringify(v4)}, IPv6 ${JSON.stringify(v6)}, status ${network.status}` };
      },
    },
    {
      id: "supabase.db.ssl-enforced",
      title: "SSL is enforced for database connections",
      severity: "high",
      expected: "currentConfig.database = true",
      chapter: "docs/21-advanced-platforms.md",
      fix: "Database > Settings > SSL Configuration: turn on Enforce SSL. Chapter 21, section 5.",
      doc: `${REF}v1-get-ssl-enforcement-config`,
      needs: ["ssl"],
      evaluate: ({ ssl }) => {
        const v = need(need(ssl, "currentConfig"), "database");
        return { status: v === true ? "pass" : "fail", actual: `currentConfig.database = ${v}` };
      },
    },
    {
      id: "supabase.db.pitr",
      title: "Point-in-time recovery is on",
      severity: "low",
      expected: "pitr_enabled = true (paid add-on)",
      chapter: "docs/21-advanced-platforms.md",
      fix: "Database > Backups: enable PITR for production, or run your own encrypted backups (chapter 11). Chapter 21, section 9.",
      doc: `${REF}v1-list-all-backups`,
      needs: ["backups"],
      evaluate: ({ backups }) => {
        const v = need(backups, "pitr_enabled");
        return { status: v === true ? "pass" : "fail", actual: `pitr_enabled = ${v}` };
      },
    },
    {
      id: "supabase.db.recent-backup",
      title: "A completed backup exists from the last 7 days",
      severity: "medium",
      expected: "a backup with status COMPLETED and inserted_at within 7 days (or PITR on)",
      chapter: "docs/11-backups.md",
      fix: "Check the plan's backup schedule; on plans without platform backups, run the encrypted backup job from chapter 11 and do a restore drill.",
      doc: `${REF}v1-list-all-backups`,
      needs: ["backups"],
      evaluate: ({ backups }, env) => {
        if (backups.pitr_enabled === true) return { status: "pass", actual: "PITR enabled" };
        const list = need(backups, "backups");
        const now = Number(env.PLATFORM_CHECK_NOW ?? Date.now());
        const done = list.filter((b) => b.status === "COMPLETED").map((b) => Date.parse(b.inserted_at)).filter(Number.isFinite);
        const newest = done.length ? Math.max(...done) : null;
        const ok = newest !== null && now - newest <= 7 * 86_400_000;
        return { status: ok ? "pass" : "fail", actual: newest ? `newest completed backup ${new Date(newest).toISOString()}` : "no completed backups listed" };
      },
    },
    {
      id: "supabase.api.graphql-not-exposed",
      title: "The GraphQL schema is not exposed by the Data API",
      severity: "low",
      expected: "db_schema does not include graphql_public (unless you use GraphQL)",
      chapter: "docs/21-advanced-platforms.md",
      fix: "Project Settings > Data API: remove graphql_public from the exposed schemas, or disable pg_graphql. Chapter 21, section 5.",
      doc: `${REF}v1-get-postgrest-service-config`,
      needs: ["postgrest"],
      evaluate: ({ postgrest }) => {
        const schemas = String(need(postgrest, "db_schema")).split(",").map((s) => s.trim());
        return { status: schemas.includes("graphql_public") ? "fail" : "pass", actual: `db_schema = ${schemas.join(",")}` };
      },
    },
    {
      id: "supabase.storage.no-public-buckets",
      title: "No storage bucket is public",
      severity: "high",
      expected: "every bucket has public = false",
      chapter: "docs/15-supabase.md",
      fix: "Storage: make the bucket private and serve files through short-lived signed URLs. Chapter 15, section 6; chapter 21, section 8.",
      doc: `${REF}v1-list-all-buckets`,
      needs: ["buckets"],
      evaluate: ({ buckets }) => {
        if (!Array.isArray(buckets)) throw new Error("not a list");
        const pub = buckets.filter((b) => b.public !== false).map((b) => b.name);
        return { status: pub.length ? "fail" : "pass", actual: pub.length ? `public: ${pub.join(", ")}` : `${buckets.length} bucket(s), all private` };
      },
    },
    {
      id: "supabase.advisors.no-security-errors",
      title: "The Security Advisor reports no ERROR-level findings",
      severity: "high",
      expected: "no lint with level ERROR",
      chapter: "docs/21-advanced-platforms.md",
      fix: "Open Advisors > Security Advisor in the dashboard and fix each ERROR (RLS disabled, exposed auth.users, security definer views...). Chapter 21, section 7. The endpoint is marked experimental by Supabase.",
      doc: `${REF}v1-get-security-advisors`,
      needs: ["advisors"],
      evaluate: ({ advisors }) => {
        const lints = need(advisors, "lints");
        const errs = lints.filter((l) => l.level === "ERROR");
        const warns = lints.filter((l) => l.level === "WARN").length;
        const names = [...new Set(errs.map((l) => l.name))].join(", ");
        return { status: errs.length ? "fail" : "pass", actual: `${errs.length} ERROR${names ? ` (${names})` : ""}, ${warns} WARN` };
      },
    },
  ],
};
