# Claude Code notes

@AGENTS.md

AGENTS.md is the source of truth; follow its method for every change. Claude-specific:

- Skills in `.claude/skills/`: `threat-model`, `feature-to-threat-tests`, `security-diff-review`, `tenant-isolation-audit`, `privacy-review`, `ai-feature-security`, `pre-release-gate`.
- Use `security-diff-review` before finishing any change, and `pre-release-gate` before a deploy.
