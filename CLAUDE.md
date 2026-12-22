# Claude Code notes

@AGENTS.md

AGENTS.md is the source of truth; follow its method for every change. Claude-specific:

- Skills in `.claude/skills/`: `secure-scaffold`, `threat-model`, `feature-to-threat-tests`, `security-diff-review`, `tenant-isolation-audit`, `privacy-review`, `ai-feature-security`, `dependency-upgrade`, `pre-release-gate`, `incident-response`, `secure-existing-app`.
- The full loop with prompts and an opt-in hooks setup (`.claude/settings.example.json`) is in `docs/ai-workflow.md`.
- Use `secure-existing-app` to audit and harden an app that already exists (it runs `tools/audit/audit.mjs`, then fixes one finding per PR, test first).
- Use `security-diff-review` before finishing any change, `pre-release-gate` before a deploy, and `incident-response` when an alert fires.
