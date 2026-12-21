import json,sys,re
sys.path.insert(0, sys.argv[3])
from data import R
from mdcell import md_cell
reqs=[r for r in json.load(open(sys.argv[1])) if r[3]<=2]
missing=[r[2] for r in reqs if r[2] not in R]; extra=set(R)-{r[2] for r in reqs}
assert not missing, missing
assert not extra, extra
chap=[]; 
for r in reqs:
    if (r[0],r[1]) not in chap: chap.append((r[0],r[1]))
def cnt(ch,lvl,st): return sum(1 for r in reqs if r[0]==ch and r[3]==lvl and R[r[2]][0]==st)
oos_reasons={}
for r in reqs:
    s=R[r[2]]
    if s[0]=="O": oos_reasons.setdefault(r[0],[]).append(s[1].split(":")[0])
out=[]
out.append("""# ASVS 5.0 mapping

This page maps the controls in this repo to the [OWASP Application Security Verification Standard 5.0.0](https://github.com/OWASP/ASVS/tree/v5.0.0_release/5.0) (ASVS), using the exact requirement IDs and levels from the `v5.0.0_release` tag. **Tested** means an automated test in this repo fails if the control breaks, and CI runs that test on every pull request; **Documented** means the control is implemented in an example or explained in a chapter, but no test proves it. This is a playbook with tested examples, not an audited product: a row here says what the examples do, not what your application does.

ASVS is a project of the [OWASP Foundation](https://owasp.org/), licensed under [CC BY-SA 4.0](https://creativecommons.org/licenses/by-sa/4.0/). This page cites its requirement IDs, levels and chapter names; the requirement summaries and everything else here are this repo's own words. No endorsement by OWASP is implied.

## Coverage summary

ASVS 5.0.0 has 345 requirements: 70 at Level 1 and 183 at Level 2 (Level 3 is not mapped here). Every L1 and L2 requirement is counted once, in exactly one column. Cells read `L1 / L2`.

| Chapter | Requirements (L1 / L2) | Tested | Documented | Not covered | Out of scope | Why out of scope |
| --- | --- | --- | --- | --- | --- | --- |""")
tot={k:[0,0] for k in "TDNO"}; totreq=[0,0]
for ch,name in chap:
    n1=sum(1 for r in reqs if r[0]==ch and r[3]==1); n2=sum(1 for r in reqs if r[0]==ch and r[3]==2)
    totreq[0]+=n1; totreq[1]+=n2
    cells=[]
    for st in "TDNO":
        a,b=cnt(ch,1,st),cnt(ch,2,st); tot[st][0]+=a; tot[st][1]+=b; cells.append(f"{a} / {b}")
    reasons=sorted(set(oos_reasons.get(ch,[])))
    out.append(f"| {ch} {name} | {n1} / {n2} | " + " | ".join(cells) + f" | {', '.join(reasons) if reasons else ''} |")
out.append(f"| **Total** | **{totreq[0]} / {totreq[1]}** | " + " | ".join(f"**{tot[s][0]} / {tot[s][1]}**" for s in "TDNO") + " | |")
out.append("""
Reasons for "Out of scope": *feature not present* (the examples have no such feature, for example XML, WebSockets, OAuth or WebRTC: if you add one, the requirement applies again), *platform-managed* (Cloudflare, Vercel or Supabase does it and the examples cannot change it), *passwordless design* (the example admin signs in with magic links, so password-handling rules have nothing to act on), *no self-contained tokens in example code* (sessions are opaque IDs; Supabase verifies its own JWTs), *not applicable to these stacks* (memory-safe runtimes, Java-only APIs), and *not applicable* (a conditional requirement whose condition does not hold).

## Requirement by requirement

All Tested and Documented rows, in ASVS order. Test names are the exact `it(...)` titles (Vitest), `test(...)` titles (Node test runner) or pgTAP assertion descriptions, so you can grep for them. ZAP rule IDs refer to [`.zap/rules.tsv`](../.zap/rules.tsv), where a FAIL rule fails the `zap-baseline` job.

CI jobs: `examples` (Worker tests and typecheck), `supabase` (pgTAP), `vercel` (Vercel tests and bundle check), `privacy-audit` in [`test.yml`](../.github/workflows/test.yml); `zap-baseline` in [`dast.yml`](../.github/workflows/dast.yml); `analyze` in [`codeql.yml`](../.github/workflows/codeql.yml); `gitleaks` in [`secrets.yml`](../.github/workflows/secrets.yml); `review` in [`dependency-review.yml`](../.github/workflows/dependency-review.yml). `none` means no job checks it.

| ASVS ID | Level | Requirement | Status | Implementation | Proof | CI job |
| --- | --- | --- | --- | --- | --- | --- |""")
for r in reqs:
    s=R[r[2]]
    if s[0] in "TD":
        _,para,impl,proof,ci=s
        assert len(para.split())<=15,(r[2],para)
        out.append(f"| {r[2]} | L{r[3]} | {md_cell(para)} | {'Tested' if s[0]=='T' else 'Documented'} | {md_cell(impl)} | {md_cell(proof)} | {md_cell(ci)} |")
out.append("""
## Not covered

L1 and L2 requirements that apply to an app built on these stacks but that this repo does not address yet. Each line says why, or where to look instead.
""")
for r in reqs:
    s=R[r[2]]
    if s[0]=="N": out.append(f"- **{r[2]}** (L{r[3]}): {s[1]}")
out.append("""
## Keeping this page current

- **When you add a control**, add or update its row here in the same pull request, with the file that implements it and the exact name of the test that proves it. A row moves from Documented to Tested only when that test exists and runs in CI.
- **When you add a feature that is listed as out of scope** (file uploads served by your app, OAuth, WebSockets, passwords), move its requirements out of "Out of scope" and into the table or the "Not covered" list.
- **When you rename a test**, grep this page for the old name. A proof that no longer matches a test name is a broken row.
- **When ASVS releases a new version**, re-check the IDs against its release tag; requirement numbers change between versions.

---

[Contents](../README.md#contents) · [Threat model](threat-model.md)
""")
s="\n".join(out)
assert "—" not in s
open(sys.argv[2],"w").write(s)
print({k:v for k,v in tot.items()}, totreq)
