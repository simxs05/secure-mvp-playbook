# Audit fixtures

Three tiny apps used by `tools/audit/test/audit.test.mjs`. They are not runnable products.

- `insecure-next-supabase/` and `insecure-worker/` are **deliberately insecure**. Every "secret" in them is fake and labelled as such (`FAKE`, `not-a-real-key`). Never copy code from them.
- `hardened/` shows the same features done the way the playbook recommends; the audit must report zero high findings on it.

Lines that would trip `scripts/security-diff-guard.mjs` carry a `security-guard: allow` comment, because these files are test data. The `.gitleaks.toml` allowlist covers this folder only.
