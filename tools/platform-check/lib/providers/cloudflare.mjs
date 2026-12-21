/**
 * Cloudflare API v4 (https://api.cloudflare.com/client/v4), API token.
 * Endpoints and field names checked against Cloudflare's published OpenAPI schema,
 * https://github.com/cloudflare/api-schemas, and the reference at https://developers.cloudflare.com/api/.
 */
import { need } from "../run.mjs";

const API = "https://developers.cloudflare.com/api/resources/";
const SETTING_DOC = `${API}zones/subresources/settings/methods/get/`;
const DNS_DOC = `${API}dns/subresources/records/methods/list/`;

/** Cloudflare wraps every response as { success, errors, messages, result }. */
const result = (b) => {
  if (b?.success === false) throw new Error("success = false");
  return b?.result;
};
const settingValue = (b) => ({ value: result(b)?.value });

/** TXT content may come back quoted, and long records split into several quoted strings. */
export function txtValue(content) {
  const s = String(content ?? "").trim();
  const parts = s.match(/"((?:[^"\\]|\\.)*)"/g);
  return parts ? parts.map((p) => p.slice(1, -1)).join("") : s;
}

/** Parses a DMARC record into its tags. */
export function dmarcTags(record) {
  const tags = {};
  for (const part of record.split(";")) {
    const [k, ...v] = part.split("=");
    if (k && v.length) tags[k.trim().toLowerCase()] = v.join("=").trim().toLowerCase();
  }
  return tags;
}

const records = (b) => {
  const r = result(b);
  return Array.isArray(r) ? r.map((x) => ({ type: x.type, name: x.name, content: x.content, data: x.data })) : null;
};

export const cloudflare = {
  name: "cloudflare",
  baseUrl: "https://api.cloudflare.com",
  credentials: ["CLOUDFLARE_API_TOKEN", "CLOUDFLARE_ZONE_ID"],
  validate(env) {
    if (!/^[0-9a-f]{32}$/.test(env.CLOUDFLARE_ZONE_ID)) return "CLOUDFLARE_ZONE_ID must be 32 lowercase hex characters";
    if (env.CLOUDFLARE_ACCOUNT_ID && !/^[0-9a-f]{32}$/.test(env.CLOUDFLARE_ACCOUNT_ID)) return "CLOUDFLARE_ACCOUNT_ID must be 32 lowercase hex characters";
    if (env.CLOUDFLARE_WORKER_NAME && !/^[a-z0-9_-]{1,63}$/.test(env.CLOUDFLARE_WORKER_NAME)) return "CLOUDFLARE_WORKER_NAME has unexpected characters";
    return null;
  },
  sources: [
    { key: "zone", path: (e) => `/client/v4/zones/${e.CLOUDFLARE_ZONE_ID}`, pick: (b) => ({ name: result(b)?.name }) },
    { key: "ssl", path: (e) => `/client/v4/zones/${e.CLOUDFLARE_ZONE_ID}/settings/ssl`, pick: settingValue },
    { key: "always_use_https", path: (e) => `/client/v4/zones/${e.CLOUDFLARE_ZONE_ID}/settings/always_use_https`, pick: settingValue },
    { key: "min_tls_version", path: (e) => `/client/v4/zones/${e.CLOUDFLARE_ZONE_ID}/settings/min_tls_version`, pick: settingValue },
    { key: "security_header", path: (e) => `/client/v4/zones/${e.CLOUDFLARE_ZONE_ID}/settings/security_header`, pick: settingValue },
    { key: "browser_check", path: (e) => `/client/v4/zones/${e.CLOUDFLARE_ZONE_ID}/settings/browser_check`, pick: settingValue },
    { key: "dnssec", path: (e) => `/client/v4/zones/${e.CLOUDFLARE_ZONE_ID}/dnssec`, pick: (b) => ({ status: result(b)?.status }) },
    {
      key: "dmarc",
      after: ["zone"],
      path: (e, d) => (d.zone?.name ? `/client/v4/zones/${e.CLOUDFLARE_ZONE_ID}/dns_records?type=TXT&name=${encodeURIComponent(`_dmarc.${d.zone.name}`)}` : null),
      notConfigured: "zone name not returned",
      pick: records,
    },
    {
      key: "apex_txt",
      after: ["zone"],
      path: (e, d) => (d.zone?.name ? `/client/v4/zones/${e.CLOUDFLARE_ZONE_ID}/dns_records?type=TXT&name=${encodeURIComponent(d.zone.name)}` : null),
      notConfigured: "zone name not returned",
      pick: records,
    },
    {
      key: "caa",
      after: ["zone"],
      path: (e, d) => (d.zone?.name ? `/client/v4/zones/${e.CLOUDFLARE_ZONE_ID}/dns_records?type=CAA&name=${encodeURIComponent(d.zone.name)}` : null),
      notConfigured: "zone name not returned",
      pick: records,
    },
    {
      key: "workers_dev",
      path: (e) =>
        e.CLOUDFLARE_ACCOUNT_ID && e.CLOUDFLARE_WORKER_NAME
          ? `/client/v4/accounts/${e.CLOUDFLARE_ACCOUNT_ID}/workers/scripts/${encodeURIComponent(e.CLOUDFLARE_WORKER_NAME)}/subdomain`
          : null,
      notConfigured: "not checked: set CLOUDFLARE_ACCOUNT_ID and CLOUDFLARE_WORKER_NAME (token needs Workers Scripts Read)",
      pick: (b) => ({ enabled: result(b)?.enabled, previews_enabled: result(b)?.previews_enabled }),
    },
  ],
  checks: [
    {
      id: "cloudflare.ssl-strict",
      title: "SSL/TLS encryption mode is Full (strict)",
      severity: "high",
      expected: "ssl = strict",
      chapter: "docs/18-domains-dns-and-email.md",
      fix: "SSL/TLS > Overview: choose Full (strict). Flexible sends traffic to your origin in clear text; Full does not check the origin certificate.",
      doc: SETTING_DOC,
      needs: ["ssl"],
      evaluate: ({ ssl }) => {
        const v = need(ssl, "value");
        return { status: v === "strict" ? "pass" : "fail", actual: `ssl = ${v}` };
      },
    },
    {
      id: "cloudflare.always-use-https",
      title: "Always Use HTTPS is on",
      severity: "medium",
      expected: "always_use_https = on",
      chapter: "docs/05-csrf-and-headers.md",
      fix: "SSL/TLS > Edge Certificates: turn on Always Use HTTPS so http:// requests get a 301 to https://.",
      doc: SETTING_DOC,
      needs: ["always_use_https"],
      evaluate: ({ always_use_https }) => {
        const v = need(always_use_https, "value");
        return { status: v === "on" ? "pass" : "fail", actual: `always_use_https = ${v}` };
      },
    },
    {
      id: "cloudflare.min-tls-1-2",
      title: "Minimum TLS version is 1.2 or higher",
      severity: "medium",
      expected: "min_tls_version = 1.2 or 1.3",
      chapter: "docs/05-csrf-and-headers.md",
      fix: "SSL/TLS > Edge Certificates: set Minimum TLS Version to TLS 1.2.",
      doc: SETTING_DOC,
      needs: ["min_tls_version"],
      evaluate: ({ min_tls_version }) => {
        const v = need(min_tls_version, "value");
        return { status: v === "1.2" || v === "1.3" ? "pass" : "fail", actual: `min_tls_version = ${v}` };
      },
    },
    {
      id: "cloudflare.hsts",
      title: "HSTS is set at the edge with max-age of at least 180 days",
      severity: "low",
      expected: "security_header.strict_transport_security.enabled = true, max_age >= 15552000",
      chapter: "docs/05-csrf-and-headers.md",
      fix: "SSL/TLS > Edge Certificates > HSTS, or send Strict-Transport-Security from your code as the example Worker does (headers.ts). The runtime canary checks the header users actually get.",
      doc: SETTING_DOC,
      needs: ["security_header"],
      evaluate: ({ security_header }) => {
        const hsts = need(need(security_header, "value"), "strict_transport_security");
        const ok = hsts.enabled === true && Number(hsts.max_age) >= 15_552_000;
        return { status: ok ? "pass" : "fail", actual: `enabled = ${hsts.enabled}, max_age = ${hsts.max_age}, include_subdomains = ${hsts.include_subdomains}` };
      },
    },
    {
      id: "cloudflare.browser-integrity-check",
      title: "Browser Integrity Check is on",
      severity: "low",
      expected: "browser_check = on",
      chapter: "docs/21-advanced-platforms.md",
      fix: "Security > Settings: turn on Browser Integrity Check (add a skip rule for machine endpoints such as webhooks if it challenges them).",
      doc: SETTING_DOC,
      needs: ["browser_check"],
      evaluate: ({ browser_check }) => {
        const v = need(browser_check, "value");
        return { status: v === "on" ? "pass" : "fail", actual: `browser_check = ${v}` };
      },
    },
    {
      id: "cloudflare.dnssec",
      title: "DNSSEC is active",
      severity: "medium",
      expected: "dnssec status = active",
      chapter: "docs/18-domains-dns-and-email.md",
      fix: "DNS > Settings: enable DNSSEC and add the DS record at your registrar (automatic with Cloudflare Registrar). Chapter 18.",
      doc: `${API}dns/subresources/dnssec/methods/get/`,
      needs: ["dnssec"],
      evaluate: ({ dnssec }) => {
        const v = need(dnssec, "status");
        return { status: v === "active" ? "pass" : "fail", actual: `dnssec = ${v}` };
      },
    },
    {
      id: "cloudflare.dmarc",
      title: "DMARC is published with p=quarantine or p=reject",
      severity: "high",
      expected: "one TXT at _dmarc.<zone> starting v=DMARC1 with p=quarantine or p=reject",
      chapter: "docs/18-domains-dns-and-email.md",
      fix: "Publish DMARC: start at p=none with rua reports, then move to quarantine and reject. Domains that send no mail: p=reject now. Chapter 18; chapter 21, section 23.",
      doc: DNS_DOC,
      needs: ["dmarc"],
      evaluate: ({ dmarc }) => {
        if (!Array.isArray(dmarc)) throw new Error("not a list");
        const recs = dmarc.map((r) => txtValue(r.content)).filter((t) => /^v=DMARC1\b/i.test(t));
        if (recs.length === 0) return { status: "fail", actual: "no DMARC record" };
        if (recs.length > 1) return { status: "fail", actual: `${recs.length} DMARC records (receivers ignore all of them)` };
        const p = dmarcTags(recs[0]).p ?? "missing";
        return { status: p === "quarantine" || p === "reject" ? "pass" : "fail", actual: `p=${p}` };
      },
    },
    {
      id: "cloudflare.spf",
      title: "One SPF record that ends in -all or ~all",
      severity: "medium",
      expected: "exactly one apex TXT starting v=spf1 and ending in -all or ~all",
      chapter: "docs/18-domains-dns-and-email.md",
      fix: "Publish one SPF record listing your senders and ending in -all or ~all. Domains that send no mail: v=spf1 -all. Chapter 18.",
      doc: DNS_DOC,
      needs: ["apex_txt"],
      evaluate: ({ apex_txt }) => {
        if (!Array.isArray(apex_txt)) throw new Error("not a list");
        const spf = apex_txt.map((r) => txtValue(r.content)).filter((t) => /^v=spf1(\s|$)/i.test(t));
        if (spf.length === 0) return { status: "fail", actual: "no SPF record" };
        if (spf.length > 1) return { status: "fail", actual: `${spf.length} SPF records (a permanent error for receivers)` };
        const ok = /\s[-~]all\s*$/i.test(spf[0]);
        return { status: ok ? "pass" : "fail", actual: spf[0].slice(0, 200) };
      },
    },
    {
      id: "cloudflare.caa",
      title: "CAA records limit which CAs may issue certificates",
      severity: "medium",
      expected: "at least one CAA record at the zone apex",
      chapter: "docs/18-domains-dns-and-email.md",
      fix: 'Add CAA records (RFC 8659) for the CAs you use, e.g. 0 issue "letsencrypt.org" plus the ones Cloudflare needs for your edge certificates. Chapter 18.',
      doc: DNS_DOC,
      needs: ["caa"],
      evaluate: ({ caa }) => {
        if (!Array.isArray(caa)) throw new Error("not a list");
        return { status: caa.length ? "pass" : "fail", actual: `${caa.length} CAA record(s)` };
      },
    },
    {
      id: "cloudflare.workers-dev-off",
      title: "The Worker is not reachable on workers.dev, previews included",
      severity: "medium",
      expected: "subdomain enabled = false and previews_enabled = false",
      chapter: "docs/21-advanced-platforms.md",
      fix: "Set workers_dev = false and preview_urls = false in the Wrangler config and redeploy, so your custom domain's WAF rules and Access policies can't be bypassed. Chapter 21, section 18.",
      doc: `${API}workers/subresources/scripts/subresources/subdomain/methods/get/`,
      needs: ["workers_dev"],
      evaluate: ({ workers_dev }) => {
        const enabled = need(workers_dev, "enabled");
        const previews = workers_dev.previews_enabled;
        return { status: enabled === false && previews !== true ? "pass" : "fail", actual: `enabled = ${enabled}, previews_enabled = ${previews}` };
      },
    },
  ],
};
