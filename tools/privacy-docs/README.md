# Privacy docs generator

Turns [`security/data-inventory.json`](../../security/data-inventory.json) and the SQL migrations it names into:

- [`docs/privacy-generated/data-flow.md`](../../docs/privacy-generated/data-flow.md): a Mermaid diagram of browser, app, every store that holds personal data and every third party, with the fields on the arrows.
- [`docs/privacy-generated/ropa.md`](../../docs/privacy-generated/ropa.md): a draft record of processing activities under the GDPR Art. 30(1) headings (controller, purposes, categories of data subjects and data, recipients, transfers, retention, security measures).

It never invents a value: where the inventory is silent, the output says **TODO**. Fill the gap in the inventory (optional keys per entry: `dataSubjects`, `recipients`, `transfers`, `security`; top level: `controller`, `securityMeasures`; per third-party host: `transfers`) and regenerate. Engineering documentation, not legal advice.

```sh
node tools/privacy-docs/generate.mjs             # regenerate docs/privacy-generated/
node tools/privacy-docs/generate.mjs --check     # drift check, exit 1 on any problem
node --test tools/privacy-docs/test/generate.test.mjs
# your own project: --root <dir> --inventory <file> --out <dir>
```

## The drift check

`--check` parses every `CREATE TABLE` and `ALTER TABLE ... ADD/DROP/RENAME COLUMN` in the migration directories listed under `migrations` in the inventory, and fails when:

- a column whose name looks personal (email, name, ip, phone, address, user_agent, birth, location and similar) is not listed in `personalData`, and not excused in `notPersonal` with `example`, `table`, `columns` and a reason;
- the inventory lists a field, or a table, that no migration creates any more.

It matches column names, so it catches the common case (a migration adds `billing_email` and nobody updates the privacy policy), not personal data hidden in a column called `notes` or `payload`. Review free-text and JSON columns yourself.

CI: [`.github/workflows/privacy.yml`](../../.github/workflows/privacy.yml) runs the tests, the drift check, and regenerates the docs and fails if the committed copy is stale.
