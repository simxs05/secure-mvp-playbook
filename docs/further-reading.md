# Further reading

Sources worth reading next to this playbook. Each line says, in our own words, why it matters and which chapter it complements. Everything here is a link: no text from these sources is copied into this repo. Licences were checked in December 2026; see [ACKNOWLEDGEMENTS.md](../ACKNOWLEDGEMENTS.md) for the projects this repo actually uses and [inspiration-backlog.md](inspiration-backlog.md) for ideas we may build next.

## Web application security

- [OWASP Cheat Sheet Series](https://cheatsheetseries.owasp.org/): short, focused guides per topic (sessions, CSRF, uploads, SSRF, logging, mass assignment, subdomain takeover). The first place to check a detail. Complements [05](05-csrf-and-headers.md), [07](07-forms-and-abuse.md) and [19](19-more-attack-surfaces.md).
- [OWASP Authorization Testing Automation Cheat Sheet](https://cheatsheetseries.owasp.org/cheatsheets/Authorization_Testing_Automation_Cheat_Sheet.html): describes driving access-control tests from one declared matrix of roles and endpoints. Complements [15](15-supabase.md) and the [team invites](feature-threats/team-invites.md) and [admin panel](feature-threats/admin-panel.md) feature threats.
- [OWASP ASVS](https://github.com/OWASP/ASVS): the requirement catalogue behind the [ASVS 5.0 mapping](asvs-mapping.md). Read the requirement itself whenever a row here is only a one-line summary.
- [OWASP Web Security Testing Guide (WSTG)](https://owasp.org/www-project-web-security-testing-guide/): how a tester checks each control, with stable test IDs. Useful when you turn a Documented ASVS row into a Tested one. Complements [24](24-security-gates.md).
- [PortSwigger Web Security Academy](https://portswigger.net/web-security): free hands-on labs for each vulnerability class. The fastest way to see why a rule in this playbook exists. Complements [05](05-csrf-and-headers.md) and [19](19-more-attack-surfaces.md).
- [Hacksplaining](https://www.hacksplaining.com/lessons): short interactive lessons for people new to security. A gentle start before chapter [01](01-principles.md).
- [MDN Web Docs: Web security](https://developer.mozilla.org/en-US/docs/Web/Security): reference for headers, cookies, CSP, Trusted Types, SRI and same-origin rules. Complements [05](05-csrf-and-headers.md) and [22](22-advanced-techniques.md).
- [MDN HTTP Observatory](https://developer.mozilla.org/en-US/observatory): grades a site's response headers and explains each failing test. Run it at launch alongside a header scanner. Complements [14](14-launch.md).
- [Google: Building Secure and Reliable Systems](https://google.github.io/building-secure-and-reliable-systems/) (free online book): design for least privilege, recovery and safe changes at any scale; the chapters on access, recovery and code review travel well to small teams. Complements [11](11-backups.md) and [12](12-shipping-safely.md).

## Platform docs

- [Supabase: Securing your data and Row Level Security](https://supabase.com/docs/guides/database/postgres/row-level-security): the source of truth for how RLS, roles and keys behave on Supabase. Complements [15](15-supabase.md).
- [Supabase: Production checklist](https://supabase.com/docs/guides/deployment/going-into-prod): the vendor's own pre-launch list. Complements [14](14-launch.md) and [15](15-supabase.md).
- [Supabase Splinter](https://github.com/supabase/splinter): the open-source linter behind the Security Advisor. Complements [21](21-advanced-platforms.md), which already suggests it as a CI gate.
- [Cloudflare Workers security model](https://developers.cloudflare.com/workers/reference/security-model/) and [WAF rate limiting rules](https://developers.cloudflare.com/waf/rate-limiting-rules/): how isolates work and how to put limits at the edge. Complements [07](07-forms-and-abuse.md) and [21](21-advanced-platforms.md).
- [Cloudflare Turnstile docs](https://developers.cloudflare.com/turnstile/): server-side token validation rules for the bot check used in the Worker example. Complements [07](07-forms-and-abuse.md).
- [Vercel security docs](https://vercel.com/docs/security): firewall, deployment protection and secure compute settings that live in the dashboard, outside code. Complements [16](16-vercel.md).
- [GitHub Docs: Security hardening for GitHub Actions](https://docs.github.com/en/actions/security-for-github-actions/security-guides/security-hardening-for-github-actions): token permissions, pinning, untrusted input and OIDC. Complements [12](12-shipping-safely.md).

## Supply chain

- [OpenSSF Scorecard](https://github.com/ossf/scorecard): automated checks of a repo's security posture; this repo runs it. Read the check descriptions to understand each score. Complements [12](12-shipping-safely.md).
- [OpenSSF Concise Guide for Developing More Secure Software](https://best.openssf.org/Concise-Guide-for-Developing-More-Secure-Software): a one-page list of habits for any developer. A good companion to the [launch checklist](../checklists/launch-checklist.md).
- [OpenSSF Concise Guide for Evaluating Open Source Software](https://best.openssf.org/Concise-Guide-for-Evaluating-Open-Source-Software): questions to ask before adding a dependency. Complements the `dependency-upgrade` skill and [12](12-shipping-safely.md).
- [OpenSSF npm best practices guide](https://github.com/ossf/package-manager-best-practices/blob/main/published/npm.md): lockfiles, `npm ci`, install scripts, scopes and registry signatures. Complements [06](06-secrets-and-keys.md) and [12](12-shipping-safely.md).
- [OWASP NPM Security Cheat Sheet](https://cheatsheetseries.owasp.org/cheatsheets/NPM_Security_Cheat_Sheet.html) and [CI/CD Security Cheat Sheet](https://cheatsheetseries.owasp.org/cheatsheets/CI_CD_Security_Cheat_Sheet.html): the same ground from the OWASP side. Complements [12](12-shipping-safely.md).
- [SLSA](https://slsa.dev/): levels for build integrity and provenance, so you can prove what you deployed came from your repo. Complements [12](12-shipping-safely.md).
- [zizmor](https://github.com/zizmorcore/zizmor): static analysis for GitHub Actions workflows (template injection, risky triggers, excess permissions). Complements [12](12-shipping-safely.md) and [24](24-security-gates.md).
- [GitHub Security Lab](https://securitylab.github.com/): research and write-ups, including the series on keeping Actions workflows safe from untrusted pull requests. Complements [12](12-shipping-safely.md).

## AI, LLM and agents

- [OWASP Top 10 for LLM Applications](https://genai.owasp.org/llm-top-10/): the standard list of risks for apps that call a model. Complements [09](09-ai-features.md) and the [AI chat](feature-threats/ai-chat.md) feature threat.
- [OWASP Top 10 for Agentic Applications 2026](https://genai.owasp.org/top-10-for-agentic-applications-2026/): risks specific to agents that plan and call tools (goal hijack, tool misuse, memory poisoning). Complements [23](23-ai-agents-and-mcp.md).
- [OWASP MCP Top 10](https://github.com/OWASP/www-project-mcp-top-10) and the [MCP Security Cheat Sheet](https://cheatsheetseries.owasp.org/cheatsheets/MCP_Security_Cheat_Sheet.html): risks and controls for Model Context Protocol servers and clients. Complements [23](23-ai-agents-and-mcp.md).
- [OWASP LLM Prompt Injection Prevention Cheat Sheet](https://cheatsheetseries.owasp.org/cheatsheets/LLM_Prompt_Injection_Prevention_Cheat_Sheet.html) and [Secure Coding with AI Cheat Sheet](https://cheatsheetseries.owasp.org/cheatsheets/Secure_Coding_with_AI_Cheat_Sheet.html): practical controls for features and for your own coding workflow. Complements [09](09-ai-features.md) and [ai-workflow](ai-workflow.md).
- [OpenSSF Security-Focused Guide for AI Code Assistant Instructions](https://best.openssf.org/Security-Focused-Guide-for-AI-Code-Assistant-Instructions): what to put in an agent's instruction file, including checks for hallucinated package names. Complements [AGENTS.md](../AGENTS.md) and [ai-workflow](ai-workflow.md).
- [promptfoo](https://github.com/promptfoo/promptfoo) and [garak](https://github.com/NVIDIA/garak): open-source tools that probe an LLM feature for injection, leakage and jailbreaks. Complements [09](09-ai-features.md).

## Privacy

- [EDPB Guidelines 4/2019 on data protection by design and by default](https://www.edpb.europa.eu/our-work-tools/our-documents/guidelines/guidelines-42019-article-25-data-protection-design-and_en): what regulators expect Article 25 to look like in practice. Complements [10](10-privacy-and-gdpr.md).
- [EDPB Guidelines 03/2022 on deceptive design patterns](https://www.edpb.europa.eu/our-work-tools/our-documents/guidelines/guidelines-032022-deceptive-design-patterns-social-media_en): examples of manipulative sign-up, consent and account-deletion flows to avoid. Complements [10](10-privacy-and-gdpr.md) and [17](17-privacy-policy-and-terms.md).
- [EDPB Guidelines 2/2023 on the technical scope of Art. 5(3) ePrivacy](https://www.edpb.europa.eu/our-work-tools/our-documents/guidelines/guidelines-22023-technical-scope-art-53-eprivacy-directive_en): why pixels, local storage and fingerprinting count as "cookies" in law. Complements the [privacy audit](../examples/privacy-audit) and [17](17-privacy-policy-and-terms.md).
- [ICO: UK GDPR guidance and resources](https://ico.org.uk/for-organisations/uk-gdpr-guidance-and-resources/), including DPIA guidance and privacy in the product lifecycle: clear, practical regulator guidance in plain English. Complements [10](10-privacy-and-gdpr.md).
- [CNIL GDPR developer guide](https://lincnil.github.io/Guide-RGPD-du-developpeur/) ([English](https://lincnil.github.io/GDPR-Developer-Guide/)): a regulator's guide written for developers, one sheet per task (analytics, retention, user rights, security). Complements [10](10-privacy-and-gdpr.md).
- [LINDDUN](https://linddun.org/): a privacy threat modelling method (linking, identifying, detecting, unawareness and more), the privacy counterpart to STRIDE. Complements the [threat model](threat-model.md).
- [Plausible data policy](https://plausible.io/data-policy): a readable example of cookieless, aggregate analytics and how it avoids storing raw IPs. Complements [10](10-privacy-and-gdpr.md).
- [Privacy Guides](https://www.privacyguides.org/): independent reviews of privacy-respecting tools; handy when picking vendors for your own team. Complements [03](03-accounts-and-2fa.md).

## Testing

- [Trail of Bits Testing Handbook](https://appsec.guide/): how to set up CodeQL, Semgrep and fuzzers properly, including CI and writing custom rules. Complements [24](24-security-gates.md).
- [Wycheproof](https://github.com/C2SP/wycheproof): test vectors that catch known mistakes in crypto code (AES-GCM, HMAC, signatures). Complements [22](22-advanced-techniques.md).
- [ZAP documentation](https://www.zaproxy.org/docs/) (formerly OWASP ZAP): the baseline and full scan options behind this repo's DAST job. Complements [12](12-shipping-safely.md).
- [fast-check](https://fast-check.dev/) and [Atheris](https://github.com/google/atheris): property-based testing for TypeScript and coverage-guided fuzzing for Python, both used here. Complements [24](24-security-gates.md).
- [Stryker Mutator](https://stryker-mutator.io/): mutation testing, which shows whether your security tests would notice if a check were deleted. Complements [24](24-security-gates.md).

## Curated lists

- [awesome-security](https://github.com/sbilly/awesome-security): a broad index of security tools and resources, for when nothing above fits.

---

[Contents](../README.md#contents)
