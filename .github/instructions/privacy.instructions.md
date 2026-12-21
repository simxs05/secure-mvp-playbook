---
applyTo: "**/*.html,**/layout.tsx,**/*cookie*.ts,**/*analytics*.ts,**/observability.ts,**/*export*.ts,**/*delete*.ts,**/privacy-policy.md"
---

# Privacy

Follow `AGENTS.md` section 5 and `docs/10-privacy-and-gdpr.md`, `docs/17-privacy-policy-and-terms.md`. Not legal advice.

- Every new personal-data field needs a purpose, retention period and deletion path.
- No new third-party hosts, scripts, fonts or analytics without asking; self-host fonts.
- Only strictly necessary cookies by default; honour `Sec-GPC: 1` (`examples/worker/src/gpc.ts`).
- No personal data in logs, URLs or errors (`examples/worker/src/observability.ts`).
- When cookies, storage or hosts change, run `examples/privacy-audit` and update the privacy policy from its output.
