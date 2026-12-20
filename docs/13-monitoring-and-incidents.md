# 13 · Monitoring and incidents

Template: [`templates/INCIDENT-RESPONSE.md`](../templates/INCIDENT-RESPONSE.md).

- An append-only audit log of admin actions: logins, exports, deletions, sends, permission changes.
- Alerts for the unusual: logins at odd hours, many failed logins, webhook signature failures, a failed backup, a sign-up spike.
- A one-page incident plan in the repo: who to call, how to lock all admin accounts, kill all sessions, pause sending and rotate keys within minutes.

---

[← Shipping changes safely](12-shipping-safely.md) · [Contents](../README.md#contents) · [Launch →](14-launch.md)
