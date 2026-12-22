# Security policy

## Reporting a vulnerability

Please report vulnerabilities privately through GitHub: **Security → Report a vulnerability** on this repository ([direct link](https://github.com/simxs05/secure-mvp-playbook/security/advisories/new)). Don't open a public issue or pull request for a security problem.

Include what you found, where (file and line, or chapter), how to reproduce it, and the impact you expect.

## What to expect

This is a free, open-source project maintained by one person in their spare time. There is no security team, no service level and no guarantee of any kind (see the [MIT license](LICENSE): the project is provided "as is", without warranty).

On a best-effort basis, I aim to:

- acknowledge your report when I see it, usually within a few days;
- look into it and tell you what I plan to do;
- agree a disclosure date with you, and credit you in the advisory unless you prefer not to be named.

If you don't hear back within a reasonable time, a polite follow-up on the same report is welcome.

## Scope

In scope: the example code under `examples/`, the CI workflows, and guidance in `docs/` and `templates/` that would lead a reader to build something insecure.

Out of scope: vulnerabilities in third-party platforms or dependencies themselves (report those upstream), and issues that need a compromised developer machine or CI account.

## Supported versions

Only the latest commit on `main` is supported. The examples are reference code for learning: review and adapt them before using them in production.
