# Security policy

## Reporting a vulnerability

Please report vulnerabilities privately through GitHub: **Security → Report a vulnerability** on this repository ([direct link](https://github.com/simxs05/secure-mvp-playbook/security/advisories/new)). Don't open a public issue or pull request for a security problem.

Include what you found, where (file and line, or chapter), how to reproduce it, and the impact you expect.

## What to expect

- Acknowledgement within 3 working days.
- An assessment and a plan within 10 working days.
- A fix, or a documented decision, within 90 days of the report. We'll agree a disclosure date with you and credit you in the advisory unless you prefer not to be named.

## Scope

In scope: the example code under `examples/`, the CI workflows, and guidance in `docs/` and `templates/` that would lead a reader to build something insecure.

Out of scope: vulnerabilities in third-party platforms or dependencies themselves (report those upstream), and issues that need a compromised developer machine or CI account.

## Supported versions

Only the latest commit on `main` is supported. The examples are reference code for learning: review and adapt them before using them in production.
