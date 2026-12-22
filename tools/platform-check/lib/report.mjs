/**
 * Output formats: a plain-text table, JSON, and SARIF 2.1.0 for GitHub code scanning.
 */

export const TOOL_NAME = "platform-check";
export const INFO_URI = "https://github.com/simxs05/secure-mvp-playbook/blob/main/docs/25-platform-and-runtime-checks.md";

export function summarize(results) {
  const count = (s) => results.filter((r) => r.status === s).length;
  return { total: results.length, pass: count("pass"), fail: count("fail"), unknown: count("unknown") };
}

function pad(s, n) {
  s = String(s);
  return s.length > n ? `${s.slice(0, n - 1)}…` : s.padEnd(n);
}

export function toTable(results) {
  const lines = [];
  lines.push(`${pad("STATUS", 8)} ${pad("SEVERITY", 8)} ${pad("CHECK", 44)} ACTUAL`);
  for (const r of results) {
    lines.push(`${pad(r.status.toUpperCase(), 8)} ${pad(r.severity, 8)} ${pad(r.id, 44)} ${r.actual}`);
    if (r.status === "fail") lines.push(`${" ".repeat(18)}expected: ${r.expected}\n${" ".repeat(18)}fix: ${r.fix}`);
  }
  const s = summarize(results);
  lines.push("", `${s.pass} pass, ${s.fail} fail, ${s.unknown} unknown (unknown is never a pass)`);
  return lines.join("\n");
}

export function toJson(results, meta = {}) {
  return JSON.stringify({ tool: TOOL_NAME, generatedAt: new Date().toISOString(), ...meta, summary: summarize(results), results }, null, 2);
}

const LEVEL = { high: "error", medium: "warning", low: "note", note: "note" };
const SECURITY_SEVERITY = { high: "8.0", medium: "5.0", low: "3.0", note: "0.0" };

/**
 * SARIF 2.1.0. Failures become results at the check's severity; unknowns become "note" results so a
 * check that could not run is visible too. Passing checks produce no result. Each result points at the
 * playbook chapter that explains the setting, because platform settings have no source file.
 */
export function toSarif(results) {
  const seen = new Map();
  for (const r of results) {
    if (seen.has(r.id)) continue;
    seen.set(r.id, {
      id: r.id,
      name: r.id.replace(/[^A-Za-z0-9]+(.)?/g, (_, c) => (c ? c.toUpperCase() : "")),
      shortDescription: { text: r.title },
      fullDescription: { text: `Expected: ${r.expected}` },
      help: { text: r.fix, markdown: `${r.fix}\n\nAPI reference: ${r.doc}` },
      helpUri: r.doc,
      defaultConfiguration: { level: LEVEL[r.severity] ?? "warning" },
      properties: { tags: ["security", r.provider], "security-severity": SECURITY_SEVERITY[r.severity] ?? "5.0" },
    });
  }
  const rules = [...seen.values()];
  const index = new Map(rules.map((r, i) => [r.id, i]));
  const out = results
    .filter((r) => r.status !== "pass")
    .map((r) => ({
      ruleId: r.id,
      ruleIndex: index.get(r.id),
      level: r.status === "fail" ? (LEVEL[r.severity] ?? "warning") : "note",
      message: {
        text:
          r.status === "fail"
            ? `${r.title}: failed. Actual: ${r.actual}. Expected: ${r.expected}. Fix: ${r.fix}`
            : `${r.title}: could not be verified (${r.actual}). Unknown is not a pass.`,
      },
      locations: [{ physicalLocation: { artifactLocation: { uri: r.chapter ?? "docs/25-platform-and-runtime-checks.md" }, region: { startLine: 1 } } }],
      partialFingerprints: { platformCheck: `${r.id}:${r.status}` },
    }));
  return JSON.stringify(
    {
      $schema: "https://json.schemastore.org/sarif-2.1.0.json",
      version: "2.1.0",
      runs: [{ tool: { driver: { name: TOOL_NAME, informationUri: INFO_URI, rules } }, results: out }],
    },
    null,
    2,
  );
}
