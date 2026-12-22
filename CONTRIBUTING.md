# Contributing

Thanks for helping. This is a playbook with tested examples, so every change keeps that promise: claims are verified against primary sources, and controls are proven by tests.

## Before you start
- **Security issue in the examples?** Do not open a public issue. Use GitHub's private vulnerability reporting ([SECURITY.md](SECURITY.md)).
- **Bigger change?** Open an issue first so we can agree on the approach.

## How to make a change
1. Fork, create a branch, and read [AGENTS.md](AGENTS.md) (it applies to people too): threat pre-analysis, failing threat tests first, then the change.
2. Run the suites you touched (each example's README has the commands) plus the gates:
   ```sh
   node --test scripts/test/*.test.mjs tests/adversarial/run.test.mjs tools/*/test/*.test.mjs
   node scripts/check-invariants.mjs
   node scripts/security-diff-guard.mjs --base origin/main
   ```
3. Never weaken a control, a test, an invariant or a gate to make CI pass. If a gate is wrong, say why in the PR.
4. Cite primary sources (official docs, standards, statutes) for factual claims, in your own words. Do not paste text from other projects unless its licence allows it (see [ACKNOWLEDGEMENTS.md](ACKNOWLEDGEMENTS.md)).
5. Update the docs, the [ASVS mapping](docs/asvs-mapping.md) and the [changelog](CHANGELOG.md) in the same PR.

## Style
Plain, short sentences. No marketing, no em dashes. No affiliate or tracking links ([DISCLOSURE.md](DISCLOSURE.md)).

By contributing you agree your contribution is licensed under the [MIT licence](LICENSE).
