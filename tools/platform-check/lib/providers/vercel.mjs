/**
 * Vercel REST API (https://api.vercel.com), access token.
 * Endpoints and field names checked against the official OpenAPI document, https://openapi.vercel.sh/,
 * and the reference at https://vercel.com/docs/rest-api.
 */
import { need } from "../run.mjs";

const PROJECT_DOC = "https://vercel.com/docs/rest-api/reference/endpoints/projects/find-a-project-by-id-or-name";
const ENV_DOC = "https://vercel.com/docs/rest-api/reference/endpoints/projects/retrieve-the-environment-variables-of-a-project-by-id-or-name";

/** Names that look like a secret. Publishable values (anon/publishable keys, Turnstile site keys) are excluded. */
const SECRET_NAME = /(SECRET|TOKEN|PASSWORD|PASSWD|PRIVATE|API_?KEY|ACCESS_KEY|SERVICE_ROLE|CREDENTIAL|DATABASE_URL|DB_URL|SIGNING|_KEY$)/i;
const PUBLISHABLE_NAME = /(ANON_KEY|PUBLISHABLE|SITE_KEY|PUBLIC_KEY)/i;
/** Same word list as the diff guard's next-public-secret rule (docs/24-security-gates.md). */
// security-guard: allow next-public-secret -- this is the detection pattern, not a variable
const PUBLIC_SECRET_NAME = /^NEXT_PUBLIC_\w*(SECRET|SERVICE_ROLE|PRIVATE|PASSWORD|TOKEN|API_KEY|ACCESS_KEY)/i;

export const looksSecret = (key) => SECRET_NAME.test(key) && !PUBLISHABLE_NAME.test(key) && !key.startsWith("NEXT_PUBLIC_");
export const isNextPublicSecret = (key) => PUBLIC_SECRET_NAME.test(key);
/** A variable is write-only if it is a Secret (visibility) or a legacy Sensitive/Secret type. */
export const isWriteOnly = (env) => env.visibility === "secret" || env.type === "sensitive" || env.type === "secret";

function query(env) {
  return env.VERCEL_TEAM_ID ? `?teamId=${encodeURIComponent(env.VERCEL_TEAM_ID)}` : "";
}

export const vercel = {
  name: "vercel",
  baseUrl: "https://api.vercel.com",
  credentials: ["VERCEL_TOKEN", "VERCEL_PROJECT_ID"],
  validate(env) {
    if (!/^[A-Za-z0-9._-]{1,100}$/.test(env.VERCEL_PROJECT_ID)) return "VERCEL_PROJECT_ID must be a project id or name";
    if (env.VERCEL_TEAM_ID && !/^[A-Za-z0-9_-]{1,100}$/.test(env.VERCEL_TEAM_ID)) return "VERCEL_TEAM_ID has unexpected characters";
    return null;
  },
  sources: [
    {
      key: "project",
      path: (env) => `/v9/projects/${encodeURIComponent(env.VERCEL_PROJECT_ID)}${query(env)}`,
      pick: (b) => ({
        ssoProtection: b.ssoProtection,
        passwordProtection: b.passwordProtection,
        gitForkProtection: b.gitForkProtection,
        skewProtectionMaxAge: b.skewProtectionMaxAge,
        security: b.security
          ? { firewallEnabled: b.security.firewallEnabled, attackModeEnabled: b.security.attackModeEnabled }
          : b.security,
      }),
    },
    {
      key: "envs",
      path: (env) => `/v10/projects/${encodeURIComponent(env.VERCEL_PROJECT_ID)}/env${query(env)}`,
      // The response includes `value` (in clear text for plain variables). Only names and types are kept.
      pick: (b) => {
        const list = Array.isArray(b) ? b : b.envs;
        if (!Array.isArray(list)) return null;
        return {
          partial: Boolean(b.pagination?.next),
          envs: list.map((e) => ({ key: e.key, type: e.type, visibility: e.visibility, target: e.target })),
        };
      },
    },
  ],
  checks: [
    {
      id: "vercel.env.secrets-write-only",
      title: "Secret-looking environment variables are Secret (write-only)",
      severity: "high",
      expected: "every variable whose name looks like a secret has visibility secret or type sensitive",
      chapter: "docs/21-advanced-platforms.md",
      fix: "Recreate each listed variable as a Secret (you cannot convert in place) and rotate the value. Chapter 21, section 13; chapter 16, section 5.",
      doc: ENV_DOC,
      needs: ["envs"],
      evaluate: ({ envs }) => {
        if (!envs) throw new Error("no env list");
        const bad = envs.envs.filter((e) => e.type !== "system" && looksSecret(String(e.key)) && !isWriteOnly(e)).map((e) => `${e.key} (${e.type})`);
        const note = envs.partial ? " (first page only)" : "";
        return { status: bad.length ? "fail" : "pass", actual: bad.length ? `readable: ${bad.join(", ")}${note}` : `${envs.envs.length} variable(s) checked${note}` };
      },
    },
    {
      id: "vercel.env.no-public-secret-names",
      title: "No NEXT_PUBLIC_ variable is named like a secret",
      severity: "high",
      expected: "no NEXT_PUBLIC_ name containing SECRET, SERVICE_ROLE, PRIVATE, PASSWORD, TOKEN, API_KEY or ACCESS_KEY",
      chapter: "docs/16-vercel.md",
      fix: "NEXT_PUBLIC_ values are compiled into the browser bundle. Rename to a server-only name, rotate the value, and redeploy. Chapter 16, section 5.",
      doc: ENV_DOC,
      needs: ["envs"],
      evaluate: ({ envs }) => {
        if (!envs) throw new Error("no env list");
        const bad = [...new Set(envs.envs.map((e) => String(e.key)).filter(isNextPublicSecret))];
        return { status: bad.length ? "fail" : "pass", actual: bad.length ? bad.join(", ") : "none" };
      },
    },
    {
      id: "vercel.deployment-protection",
      title: "Preview deployments are protected",
      severity: "high",
      expected: "ssoProtection (Vercel Authentication) or passwordProtection is set",
      chapter: "docs/16-vercel.md",
      fix: "Project Settings > Deployment Protection: turn on Vercel Authentication for previews at least. Chapter 16, section 6; chapter 21, section 15.",
      doc: PROJECT_DOC,
      needs: ["project"],
      evaluate: ({ project }) => {
        // Every deploymentType value the API defines (all, all_except_custom_domains, preview,
        // prod_deployment_urls_and_all_previews) covers preview deployments.
        const sso = project.ssoProtection?.deploymentType;
        const pw = project.passwordProtection?.deploymentType;
        const on = Boolean(sso || pw);
        return { status: on ? "pass" : "fail", actual: on ? `ssoProtection = ${sso ?? "off"}, passwordProtection = ${pw ?? "off"}` : "no deployment protection" };
      },
    },
    {
      id: "vercel.firewall-enabled",
      title: "The Vercel Firewall is enabled for the project",
      severity: "medium",
      expected: "security.firewallEnabled = true",
      chapter: "docs/21-advanced-platforms.md",
      fix: "Project > Firewall: enable it and add the custom rules from chapter 21, section 12 (block /wp-admin, /.env, /.git; rate limit /api/*).",
      doc: PROJECT_DOC,
      needs: ["project"],
      evaluate: ({ project }) => {
        const v = need(need(project, "security"), "firewallEnabled");
        return { status: v === true ? "pass" : "fail", actual: `security.firewallEnabled = ${v}` };
      },
    },
    {
      id: "vercel.attack-challenge-mode",
      title: "Attack Challenge Mode state (information only)",
      severity: "note",
      expected: "known; normally off, switched on during an attack",
      chapter: "docs/21-advanced-platforms.md",
      fix: "Keep the switch in the incident runbook (chapter 13). If it is on and there is no attack, turn it off: it challenges every visitor.",
      doc: PROJECT_DOC,
      needs: ["project"],
      evaluate: ({ project }) => {
        const v = need(project, "security").attackModeEnabled;
        return { status: "pass", actual: `security.attackModeEnabled = ${v ?? false}` };
      },
    },
    {
      id: "vercel.git-fork-protection",
      title: "Pull requests from forks need approval before they deploy",
      severity: "medium",
      expected: "gitForkProtection = true",
      chapter: "docs/16-vercel.md",
      fix: "Project Settings > Git: turn on the setting that requires authorization for deployments from forks, so a fork's code never runs with your preview secrets.",
      doc: PROJECT_DOC,
      needs: ["project"],
      evaluate: ({ project }) => {
        const v = need(project, "gitForkProtection");
        return { status: v === true ? "pass" : "fail", actual: `gitForkProtection = ${v}` };
      },
    },
    {
      id: "vercel.skew-protection",
      title: "Skew Protection is on",
      severity: "low",
      expected: "skewProtectionMaxAge > 0",
      chapter: "docs/21-advanced-platforms.md",
      fix: "Project Settings > Advanced: enable Skew Protection so old tabs can't reach new server code with old inputs. Chapter 21, section 16.",
      doc: PROJECT_DOC,
      needs: ["project"],
      evaluate: ({ project }) => {
        const v = project.skewProtectionMaxAge;
        return { status: typeof v === "number" && v > 0 ? "pass" : "fail", actual: `skewProtectionMaxAge = ${v ?? "not set"}` };
      },
    },
  ],
};
