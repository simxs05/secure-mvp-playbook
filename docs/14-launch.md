# 14 · Launch

Launch is not a moment, it's a ramp. The goal is to find problems while they are still small.

## Gates before any real user

Work through the [launch checklist](../checklists/launch-checklist.md). Every box is either ticked, or written down as an accepted risk with an owner and a date. Nothing is "we'll see".

Then three external checks, all free:

1. **Headers:** run your domain through a header scanner (e.g. securityheaders.com) and Mozilla's HTTP Observatory.
2. **Baseline scan:** run the ZAP baseline scan (formerly OWASP ZAP) against a staging copy. If staging is on Vercel, scan the production build in a local container instead: its [fair use guidelines](https://vercel.com/docs/limits/fair-use-guidelines#never-fair-use) list penetration testing and unauthorised load tests as never fair use.
3. **Email:** confirm SPF, DKIM and DMARC pass on a real message to Gmail and Outlook before you send to anyone.

Also check the settings no test sees: run [`tools/platform-check`](../tools/platform-check/platform-check.mjs) against your Supabase, Vercel and Cloudflare projects and [`tools/runtime-canary`](../tools/runtime-canary/canary.mjs) against the deployed staging URL ([chapter 25](25-platform-and-runtime-checks.md)).

Expecting a crowd? Do the load test and the launch-day plan in [chapter 31](31-scaling-and-load-testing.md#8-launch-day), and the cleanup in [chapter 36](36-accessibility-and-search.md#pre-launch-cleanup).

## The ramp

1. **Internal:** the team uses it for real for a few days. Mock mode off, real email, real limits.
2. **Friendly users:** 10 to 50 people who will tell you when something is off.
3. **Small share of real traffic,** watching the alerts from [chapter 13](13-monitoring-and-incidents.md).
4. **Everyone.**

For a newsletter or email product, warm up sending: start with your most engaged contacts in small batches and grow volume over days, not minutes.

## The first week

- Read the audit log and the alerts daily.
- Check spend daily, and set the hard stops in [chapter 32](32-reliability-and-spending-limits.md) before you launch.
- Answer every access or deletion request properly; it is also a test of your process.
- Write down every surprise. The second version of this checklist is built from that list.

---

[← Monitoring and incidents](13-monitoring-and-incidents.md) · [Contents](../README.md#contents) · [Supabase and Postgres →](15-supabase.md)
