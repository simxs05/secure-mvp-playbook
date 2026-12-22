# 01 · Principles

Most small products are not breached by a clever exploit. They are breached by an API key pasted into a frontend bundle, an admin account with a reused password and no 2FA, a signup form that someone scripts into a spam cannon, or a Friday migration with no way back. These failures are boring, and they are exactly the ones an MVP is most likely to have, because the team is small and moving fast.

This playbook is built on five rules. Every later chapter is one of these rules applied to a specific part of the stack.

## 1. Secure defaults beat later fixes

A default is the behaviour you get when nobody made a decision. In an MVP, most behaviour is default behaviour, so defaults decide your security.

- The example Worker starts in **mock mode**: no email leaves the system, the bot check accepts only a test token, and outgoing messages are written to an `outbox` table you can inspect. To send anything real you must set `MODE = "live"` on purpose. See [`src/email.ts`](../examples/worker/src/email.ts).
- Mock mode itself refuses to run unless `ALLOW_MOCK = "true"` is set, and those dev values live only in `.dev.vars` (copied from `.dev.vars.example`), never in `wrangler.toml`. The committed config is production-shaped: `MODE = "live"` and no `APP_ORIGIN`, and live mode refuses to run without an `https` `APP_ORIGIN`. So a plain `wrangler deploy` fails loudly with a `503` instead of running in mock mode or with links pointing at localhost. See the first lines of [`src/index.ts`](../examples/worker/src/index.ts).

**Why it matters:** the dangerous state is "half configured". A system that fails closed when it is misconfigured is safer than one that keeps working with a weaker setting.

## 2. Least privilege, with an expiry

Every credential should be able to do one job, for a limited time.

- One API key per job: a send-only email key cannot read your contact list if it leaks.
- Deploy tokens scoped to one account and the permissions a deploy needs, with a TTL.
- Admin access through short-lived magic links instead of long-lived passwords where you can.

**Trade-off:** more keys means more rotation work. It is still the right trade, because the blast radius of a leak drops from "everything" to "one function".

## 3. Every risky action is reversible

You will make mistakes. The question is how expensive they are.

- Backups you have actually restored, not just scheduled.
- Deploys you can roll back with one command.
- Migrations that are tested on a copy and are backward compatible with the version still running.

## 4. Write the privacy policy from the backend

Under GDPR Art. 13 you must tell people what you collect, why, for how long and who processes it. If your policy comes from a template, it is almost certainly wrong about your own system. Write it last, by reading your schema and your integrations, and update it whenever either changes. See [chapter 10](10-privacy-and-gdpr.md).

## 5. Boring is a feature

Every extra service is another login, another key, another breach notification you might receive. Prefer one edge platform, one database, one email provider. Static pages where you can, a small API where you must.

## How to read the rest

Each chapter has the same shape: **what goes wrong**, **the decisions** and why, **in this repo** (the code and the tests that prove it), **common mistakes**, and a short **checklist**. The [threat model](threat-model.md) maps attacks to chapters.

---

[Contents](../README.md#contents) · [Scope and stack →](02-scope-and-stack.md)
