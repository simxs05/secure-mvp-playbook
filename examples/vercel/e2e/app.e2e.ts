// Browser tests against the real production build: the unit tests check the helpers, these check that
// Next.js and the browser agree with them.
import { expect, test } from "@playwright/test";

const nonceOf = (csp: string | undefined) => /'nonce-([^']+)'/.exec(csp ?? "")?.[1];

test("the page hydrates under the strict CSP, with no violations", async ({ page }) => {
  const violations: string[] = [];
  page.on("console", (m) => {
    if (/content security policy/i.test(m.text())) violations.push(m.text());
  });
  await page.goto("/");
  await page.getByRole("button").click();
  await expect(page.getByRole("button")).toHaveText("Clicked 1 times");
  expect(violations).toEqual([]);
});

test("every script carries the response's nonce, and the nonce changes per request", async ({ page, request }) => {
  const nonces = new Set<string>();
  for (let i = 0; i < 2; i++) {
    const res = await request.get("/");
    const nonce = nonceOf(res.headers()["content-security-policy"]);
    expect(nonce).toBeTruthy();
    // Parsed by the browser, not a regex; DOMParser does not run the scripts.
    const found = await page.evaluate(
      (html) => [...new DOMParser().parseFromString(html, "text/html").scripts].map((s) => s.getAttribute("nonce")),
      await res.text(),
    );
    expect(found.length).toBeGreaterThan(0);
    expect(new Set(found)).toEqual(new Set([nonce]));
    nonces.add(nonce!);
  }
  expect(nonces.size).toBe(2);
});

test("an injected inline script without the nonce does not run", async ({ page }) => {
  // Put the script in the HTML itself, as a stored XSS would, and keep the real response headers.
  await page.route("**/login", async (route) => {
    const res = await route.fetch();
    await route.fulfill({ response: res, body: (await res.text()).replace("</body>", "<script>window.pwned = true</script></body>") });
  });
  await page.goto("/login");
  await expect(page.getByRole("heading")).toHaveText("Sign in");
  expect(await page.content()).toContain("window.pwned");
  expect(await page.evaluate(() => (window as unknown as { pwned?: boolean }).pwned)).toBeUndefined();
});

test("a signed-out visitor is redirected from pages and gets JSON 401 from APIs", async ({ request }) => {
  const page = await request.get("/dashboard", { maxRedirects: 0 });
  expect(page.status()).toBe(307);
  expect(page.headers()["location"]).toMatch(/\/login\?next=%2Fdashboard$/);
  const api = await request.get("/api/users", { maxRedirects: 0 });
  expect(api.status()).toBe(401);
  expect(await api.json()).toEqual({ error: "unauthorized" });
});

test("a hostile ?next= never becomes a link off the site", async ({ page }) => {
  for (const [next, href] of [["https://evil.example", "/"], ["//evil.example", "/"], ["/settings", "/settings"]]) {
    await page.goto(`/login?next=${encodeURIComponent(next)}`);
    await expect(page.getByRole("link")).toHaveAttribute("href", href);
  }
});

test("security headers reach the browser and the framework is not announced", async ({ request }) => {
  const h = (await request.get("/")).headers();
  expect(h["strict-transport-security"]).toContain("max-age=63072000");
  expect(h["x-content-type-options"]).toBe("nosniff");
  expect(h["x-frame-options"]).toBe("DENY");
  expect(h["x-powered-by"]).toBeUndefined();
});

test("the cron route runs only with the secret", async ({ request }) => {
  expect((await request.get("/api/cron/cleanup")).status()).toBe(401);
  const ok = await request.get("/api/cron/cleanup", { headers: { authorization: `Bearer ${"e2e-only-".padEnd(40, "x")}` } });
  expect(ok.status()).toBe(200);
});
