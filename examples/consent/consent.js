/**
 * Dependency-free cookie consent for pages that really need non-essential cookies or trackers.
 * Rules it enforces (see README.md):
 * - Nothing non-essential runs before opt-in. Gated scripts are written as
 *   <script type="text/plain" data-consent="analytics" data-src="https://..."></script>
 *   and are only turned into real scripts after the visitor accepts that category.
 * - "Reject all" and "Accept all" sit side by side on the first layer, same size, same weight, one click each.
 * - Categories are off by default. There is no "legitimate interest" switch.
 * - The choice is stored first party (localStorage) with a timestamp and the policy version.
 *   A new policy version asks again. The stored record is your proof of consent on this device;
 *   keep a server-side log too if you need to prove it later.
 * - A "Cookie settings" link is always on the page, so withdrawing is as easy as consenting.
 * - Global Privacy Control (navigator.globalPrivacyControl === true) is treated as "Reject all".
 */
export const STORAGE_KEY = "consent.v1";

/** Read the stored record, or null if it is missing, broken, or for another policy version. */
export function readConsent(storage, policyVersion) {
  let record;
  try { record = JSON.parse(storage.getItem(STORAGE_KEY) ?? "null"); } catch { return null; }
  if (!record || typeof record !== "object" || record.version !== policyVersion) return null;
  if (typeof record.categories !== "object" || record.categories === null) return null;
  return record;
}

/** Build a record. Only categories set to exactly true are on; anything unknown is off. */
export function makeRecord(categories, choices, policyVersion, source, now = new Date()) {
  const out = {};
  for (const c of categories) out[c] = choices[c] === true;
  return { version: policyVersion, timestamp: now.toISOString(), source, categories: out };
}

/** Turn the gated placeholders for allowed categories into real scripts. Returns how many were loaded. */
export function activateScripts(doc, allowed) {
  let n = 0;
  for (const ph of doc.querySelectorAll('script[type="text/plain"][data-consent]')) {
    if (allowed[ph.dataset.consent] !== true || ph.dataset.activated) continue;
    const s = doc.createElement("script");
    if (ph.dataset.src) s.src = ph.dataset.src; else s.textContent = ph.textContent;
    s.dataset.consent = ph.dataset.consent;
    ph.dataset.activated = "1";
    ph.after(s);
    n++;
  }
  return n;
}

/**
 * The Domain values a cookie visible on `hostname` may have been set with: the host itself and each parent
 * domain (www.shop.example.co.uk -> shop.example.co.uk, example.co.uk, co.uk), never a bare top-level label.
 * Analytics tags usually set their cookies on the parent domain (Google Analytics' cookie_domain "auto" puts
 * _ga on example.com when the page is www.example.com), so deleting on the current host alone leaves them.
 * A parent that is a public suffix (co.uk) is harmless to include: browsers refuse a Domain= of a public
 * suffix, so that write does nothing. `extra` is a Domain to always include (data-cookie-domain).
 */
export function cookieDomains(hostname, extra = "") {
  const out = [];
  const host = String(hostname).toLowerCase().replace(/\.$/, "");
  if (host && !/^[\d.]+$/.test(host) && !host.includes(":")) {
    const labels = host.split(".");
    for (let i = 0; i < labels.length - 1; i++) out.push(labels.slice(i).join("."));
  } else if (host) out.push(host);
  const add = String(extra).toLowerCase().replace(/^\./, "");
  if (/^[a-z0-9.-]+$/.test(add) && !out.includes(add)) out.push(add);
  return out;
}

/**
 * Expire cookies that a category's scripts set (listed in data-cookies="a b c" on its placeholder).
 * Each name is expired as a host-only cookie and on every domain from cookieDomains(), so a cookie set on
 * the parent domain is removed too. Set data-cookie-domain="example.com" on the placeholder if a tag is
 * configured with an explicit cookie domain. Cookies set with a path other than "/" need their own entry.
 */
export function clearCookies(doc, denied) {
  for (const ph of doc.querySelectorAll("script[data-consent][data-cookies]")) {
    if (denied[ph.dataset.consent] !== true) continue;
    const domains = cookieDomains(doc.location.hostname, ph.dataset.cookieDomain ?? "");
    for (const name of ph.dataset.cookies.split(/\s+/).filter(Boolean)) {
      if (!/^[A-Za-z0-9_.-]+$/.test(name)) continue;
      doc.cookie = `${name}=; max-age=0; path=/`;
      for (const domain of domains) doc.cookie = `${name}=; max-age=0; path=/; domain=${domain}`;
    }
  }
}

export function initConsent({ doc = document, win = window, storage = window.localStorage } = {}) {
  const policyVersion = doc.querySelector('meta[name="consent-policy-version"]')?.content ?? "1";
  const banner = doc.getElementById("consent-banner");
  const form = doc.getElementById("consent-form");
  const categories = [...form.querySelectorAll("input[type=checkbox][name]")].map((i) => i.name);
  const gpc = win.navigator.globalPrivacyControl === true;

  const apply = (record) => {
    const denied = {};
    for (const c of categories) denied[c] = record.categories[c] !== true;
    clearCookies(doc, denied);
    activateScripts(doc, record.categories);
  };
  const save = (choices, source) => {
    const previous = readConsent(storage, policyVersion);
    const record = makeRecord(categories, gpc ? {} : choices, policyVersion, gpc ? "gpc" : source);
    storage.setItem(STORAGE_KEY, JSON.stringify(record));
    banner.hidden = true;
    // A script that already ran cannot be unloaded: reload so a withdrawal takes effect at once.
    const withdrew = previous && categories.some((c) => previous.categories[c] && !record.categories[c]);
    if (withdrew) { clearCookies(doc, Object.fromEntries(categories.map((c) => [c, true]))); win.location.reload(); return; }
    apply(record);
  };
  const all = (value) => Object.fromEntries(categories.map((c) => [c, value]));
  const show = () => {
    const current = readConsent(storage, policyVersion);
    for (const c of categories) {
      const box = form.elements[c];
      box.checked = current?.categories[c] === true; // never pre-ticked
      box.disabled = gpc;
    }
    doc.getElementById("consent-gpc").hidden = !gpc;
    banner.hidden = false;
  };

  doc.getElementById("consent-accept").addEventListener("click", () => save(all(true), "accept-all"));
  doc.getElementById("consent-reject").addEventListener("click", () => save(all(false), "reject-all"));
  form.addEventListener("submit", (e) => {
    e.preventDefault();
    save(Object.fromEntries(categories.map((c) => [c, form.elements[c].checked])), "custom");
  });
  for (const link of doc.querySelectorAll("[data-consent-settings]")) {
    link.addEventListener("click", (e) => { e.preventDefault(); show(); });
  }

  if (gpc) {
    // The browser already said no. Record it, load nothing, and don't nag with a banner.
    const record = makeRecord(categories, {}, policyVersion, "gpc");
    storage.setItem(STORAGE_KEY, JSON.stringify(record));
    apply(record);
    return;
  }
  const record = readConsent(storage, policyVersion);
  if (record) apply(record); else show();
}
