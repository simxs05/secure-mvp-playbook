# 12 · Shipping changes safely


- Every schema change is a numbered migration, tested on a copy before production.
- Typecheck and tests gate every deploy, including tests that one customer can never see another customer's data.
- Staged deploys: send a small share of traffic to the new version first, with a one-line rollback ready.
- Moving a live app to new infrastructure: full backup, a parity test comparing old and new responses, then cut over with the old version still runnable.
- Dependencies pinned and scanned; a baseline web scan (e.g. OWASP ZAP) before launch.

---

[← Backups and recovery](11-backups.md) · [Contents](../README.md#contents) · [Monitoring and incidents →](13-monitoring-and-incidents.md)
