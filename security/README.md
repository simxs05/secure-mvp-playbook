# security/

Machine-readable security rules for this repo. The full explanation is in [chapter 24](../docs/24-security-gates.md).

| File | What it is | Checked by |
| --- | --- | --- |
| [`invariants.json`](invariants.json) | 29 security invariants. Each has an id, title, rationale, severity, ASVS 5.0 ids (only ones listed in [`docs/asvs-mapping.md`](../docs/asvs-mapping.md)) and `evidence`: the suite, file and exact title of each test that fails if the rule breaks | [`scripts/check-invariants.mjs`](../scripts/check-invariants.mjs) (tests exist and are not skipped), [`scripts/security-evidence.mjs`](../scripts/security-evidence.mjs) (tests ran and passed), [`scripts/security-diff-guard.mjs`](../scripts/security-diff-guard.mjs) (entries are not removed) |
| [`data-inventory.json`](data-inventory.json) | Every personal-data field in the examples with purpose, retention, suggested lawful basis and where it is stored, plus the allowed third-party hosts | [`examples/privacy-audit`](../examples/privacy-audit) with `--inventory` (fails on any browser-side host not listed) |

## Rules for changing these files

- **Never edit them to make a failing check pass.** Fix the cause, or stop and ask ([AGENTS.md](../AGENTS.md)).
- **Adding an invariant:** write a test that fails when the control is removed, then add an entry with the next free id and the exact test title. Run `node scripts/check-invariants.mjs`.
- **Retiring an invariant:** move its id to a top-level `"retired": [{ "id": "...", "reason": "..." }]` list. Ids are never reused. The diff guard blocks the removal unless the reason contains `security-guard: allow invariant-removed -- <why>`, which a reviewer then has to accept.
- **Renaming a test** that an invariant cites: update the title here in the same change, or `check-invariants` fails.
- **A new table, column or third-party host:** add it to `data-inventory.json` and to the privacy policy ([chapter 17](../docs/17-privacy-policy-and-terms.md)).

## Field reference: invariants.json

| Field | Required | Notes |
| --- | --- | --- |
| `suites.<name>.dir` | yes | Folder that evidence files of this suite must sit in |
| `invariants[].id` | yes | `SEC-` plus three digits, unique, never reused |
| `invariants[].title`, `rationale` | yes | Plain English: what must hold and why it matters |
| `invariants[].severity` | yes | `critical`, `high`, `medium` or `low` |
| `invariants[].asvs` | yes | ASVS 5.0 ids from `docs/asvs-mapping.md` |
| `invariants[].evidence[]` | yes | `{ suite, file, test }`; `test` is the exact `it(...)`/`test(...)` title or pgTAP description |
| `retired[]` | no | `{ id, reason }` for invariants that were removed on purpose |
