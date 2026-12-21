# Prompt library

Copy-paste prompts for people who build with ChatGPT, Claude.ai or another chat assistant **without** a coding agent that can read this repo. If you use Claude Code, Cursor, Copilot or Codex inside your project, follow [`docs/ai-workflow.md`](../docs/ai-workflow.md) instead: the agent reads [`AGENTS.md`](../AGENTS.md) and the skills by itself.

| Prompt | Use it when |
|---|---|
| [new-project.md](new-project.md) | You are starting a product and want the secure defaults from day one |
| [add-feature.md](add-feature.md) | You are adding a feature (invites, uploads, payments, AI chat...) |
| [audit-existing-app.md](audit-existing-app.md) | You have an app already and want to know what is wrong with it |
| [secure-existing-app.md](secure-existing-app.md) | You have an app already and want to fix it step by step, with the audit tool's report and a test per fix |
| [pre-launch.md](pre-launch.md) | You are about to go live or ship a big release |

## How to use them

1. Open the prompt file and copy everything inside the `text` block.
2. Replace the parts in `<angle brackets>`.
3. Paste the files it asks for into the chat (or attach them). **Never paste secrets**: remove API keys, passwords, tokens and `.env` values first. If one slipped in, rotate it.
4. Read the answer before acting on it. Ask the assistant to show you where each claim comes from in your code.

Chat assistants usually cannot run your project's tests. Whatever they tell you, run the tests yourself (`npm test`, `supabase test db`) and paste the output back. Passing tests prove the cases they test, nothing more.

The prompts link to raw files in this repo so the assistant can read the rules. If your assistant cannot open links, paste the linked file instead.
