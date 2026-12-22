# Acknowledgements

This playbook builds on the work of many open projects and standards bodies. This page lists them, the licence each is published under (checked against the project's own LICENSE file or terms page in December 2026), and how this repo uses it.

How we use other people's work:

- **Referenced**: we link to it and describe its ideas in our own words. No text is copied.
- **IDs cited**: we cite identifiers (requirement numbers, rule IDs, RFC numbers), which are facts, not copied text.
- **Tool run**: we run the tool in CI or in tests. Its code is downloaded at run time and is not stored in this repo.
- **Dependency**: listed in a `package.json` or `requirements` file and installed from the registry under its own licence.

No third-party prose or code is vendored into this repository. The repo's own content is under the [MIT License](LICENSE). If you find a passage that looks copied without credit, please open an issue.

## Standards and guidance

| Project | Owner | Licence | How this repo uses it |
| --- | --- | --- | --- |
| [OWASP Application Security Verification Standard (ASVS) 5.0.0](https://github.com/OWASP/ASVS) | OWASP Foundation | CC BY-SA 4.0 | IDs cited. [`docs/asvs-mapping.md`](docs/asvs-mapping.md) uses the requirement IDs, levels and chapter names from the `v5.0.0_release` tag. Each requirement is summarised in our own words in 15 words or fewer (the generator in [`tools/asvs-mapping`](tools/asvs-mapping) enforces the limit); the ASVS text itself is not reproduced. The generator reads the ASVS release data at build time from a separate clone. |
| [OWASP Cheat Sheet Series](https://cheatsheetseries.owasp.org/) | OWASP Foundation | CC BY-SA 4.0 | Referenced. Chapters cite these sheets by name: Session Management, CSRF Prevention, HTTP Headers, Content Security Policy, Password Storage, Authentication, File Upload, SSRF Prevention, Logging, Secrets Management, CSV Injection, MCP Security. |
| [OWASP Top 10 for LLM Applications 2025](https://genai.owasp.org/llm-top-10/) | OWASP GenAI Security Project | CC BY-SA 4.0 | Referenced, risk names cited ([chapter 19](docs/19-more-attack-surfaces.md), [AI chat feature threats](docs/feature-threats/ai-chat.md), [chapter 23](docs/23-ai-agents-and-mcp.md)). |
| [OWASP Top 10 (2021)](https://owasp.org/Top10/) | OWASP Foundation | CC BY-SA 4.0 | Referenced, category ID cited (A10, SSRF). |
| [Standard Webhooks](https://www.standardwebhooks.com/) | Standard Webhooks contributors | Apache-2.0 | Referenced: the webhook verification approach in [chapter 08](docs/08-webhooks.md) follows the specification's ideas. No code copied. |
| NIST SP 800-63B, SP 800-38D, SP 800-38F | US National Institute of Standards and Technology | US government work | Referenced. |
| IETF RFCs (6266, 6376, 7208, 7489, 7636, 8058, 8187, 8461, 8659, 9116, 9700) | IETF | IETF Trust legal provisions | Referenced, numbers cited. |
| [Global Privacy Control](https://w3c.github.io/gpc/) | GPC specification editors (W3C) | W3C specification licence (see the spec) | Referenced and implemented in the Worker example from the specification. |
| GDPR (Regulation (EU) 2016/679) and Greek Law 3471/2006 | European Union, Hellenic Republic | Official legislation | Referenced. Not legal advice. |

## Tools run in CI or tests

| Project | Owner | Licence | How this repo uses it |
| --- | --- | --- | --- |
| [ZAP](https://github.com/zaproxy/zaproxy) (formerly OWASP ZAP; it left OWASP in 2023) via [`zaproxy/action-baseline`](https://github.com/zaproxy/action-baseline) | ZAP project, stewarded by Checkmarx since 2024 | Apache-2.0 | Tool run: baseline scan in [`dast.yml`](.github/workflows/dast.yml). Rule IDs cited in [`.zap/rules.tsv`](.zap/rules.tsv). |
| [CodeQL](https://github.com/github/codeql) via [`github/codeql-action`](https://github.com/github/codeql-action) | GitHub | Queries and action: MIT. CodeQL CLI: GitHub CodeQL Terms and Conditions (free for OSI-licensed open-source codebases) | Tool run: [`codeql.yml`](.github/workflows/codeql.yml). |
| [gitleaks](https://github.com/gitleaks/gitleaks) and [`gitleaks/gitleaks-action`](https://github.com/gitleaks/gitleaks-action) | Zachary Rice, Gitleaks LLC | gitleaks: MIT. gitleaks-action: its own end-user licence agreement (no key needed for repos owned by personal accounts; organisations need a free key) | Tool run: [`secrets.yml`](.github/workflows/secrets.yml) and the pre-commit hook. [`.gitleaks.toml`](.gitleaks.toml) extends the default rules. |
| [OpenSSF Scorecard](https://github.com/ossf/scorecard) via [`ossf/scorecard-action`](https://github.com/ossf/scorecard-action) | Open Source Security Foundation | Apache-2.0 | Tool run: [`scorecard.yml`](.github/workflows/scorecard.yml), README badge. |
| [`actions/dependency-review-action`](https://github.com/actions/dependency-review-action) | GitHub | MIT | Tool run: [`dependency-review.yml`](.github/workflows/dependency-review.yml). |
| Dependabot | GitHub | GitHub service terms | Configured in [`.github/dependabot.yml`](.github/dependabot.yml). |
| [Atheris](https://github.com/google/atheris) | Google | Apache-2.0 | Tool run: coverage-guided fuzzing in [`fuzz.yml`](.github/workflows/fuzz.yml). |
| [pgTAP](https://github.com/theory/pgtap) | David E. Wheeler | PostgreSQL Licence | Tool run: database tests through `supabase test db`. |
| [Supabase CLI](https://github.com/supabase/cli) and [`supabase/setup-cli`](https://github.com/supabase/setup-cli) | Supabase | MIT | Tool run: local Postgres for the pgTAP job. |
| [Supabase Splinter](https://github.com/supabase/splinter) | Supabase | PostgreSQL Licence | Referenced in [chapter 21](docs/21-advanced-platforms.md) as an optional CI gate. |

## Libraries used by the examples

| Project | Owner | Licence | How this repo uses it |
| --- | --- | --- | --- |
| [fast-check](https://github.com/dubzzz/fast-check) | Nicolas Dubien | MIT | Dependency: property-based tests in the Worker suite. |
| [Vitest](https://github.com/vitest-dev/vitest) | Vitest contributors | MIT | Dependency: test runner for the Worker and Vercel examples. |
| [Wrangler, `@cloudflare/vitest-pool-workers`, `workerd`](https://github.com/cloudflare/workers-sdk) | Cloudflare | Apache-2.0 (MIT or Apache-2.0 for some packages) | Dependency: local Workers runtime and D1 for tests. |
| [Playwright](https://github.com/microsoft/playwright) | Microsoft | Apache-2.0 | Dependency: real browser for the [privacy audit](examples/privacy-audit). |
| [TypeScript](https://github.com/microsoft/TypeScript) | Microsoft | Apache-2.0 | Dependency: typecheck. |

Exact versions and their licences are in each example's `package-lock.json`.

## Platforms described

Supabase, Vercel, Cloudflare, GitHub and the other providers named in the chapters are described from their public documentation, in our own words. Their names are used only to identify their products. This repo is independent and is not sponsored or endorsed by any of them.

## Trademarks

OWASP is a registered or unregistered mark of the OWASP Foundation, Inc. This project is not affiliated with, sponsored by or endorsed by the OWASP Foundation. Names of OWASP projects (ASVS, Top 10, Cheat Sheet Series) are used only to refer to those projects. Words like "aligned" or "mapped" in this repo describe our own mapping work and are not a certification.

Other product names (Supabase, Vercel, Next.js, Cloudflare, GitHub, CodeQL) are trademarks of their respective owners and are used only to identify those products.

---

[Contents](README.md#contents)
