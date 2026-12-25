# 27 · Supply chain: lockfiles, pinned actions, install scripts, SBOMs and attestations

Most of the code you ship, you didn't write. A small Worker app here pulls in 165 npm packages; the CI that builds it runs a dozen third-party actions. Any one of them can be taken over, and the attacker then runs code on your laptop, in CI next to your deploy tokens, or in your users' browsers. This chapter is about making that harder, and making it visible when it happens.

[Chapter 12](12-shipping-safely.md#dependencies-and-the-ci-supply-chain) has the short version. This is the long one, with the scripts that check it.

## What goes wrong

- **A maintainer gets phished.** On 8 September 2025 a fake "npm support" email took over the account of the maintainer of `chalk`, `debug` and 16 other packages with billions of weekly downloads. The malicious versions stole cryptocurrency in browsers and were pulled within hours. Anyone who installed in that window shipped it.
- **An install script steals your tokens.** A week later the Shai-Hulud worm spread through npm: a `postinstall` script searched the machine for npm and GitHub tokens, used them to publish infected versions of every package the victim could publish, and pushed stolen secrets to public GitHub repos. Hundreds of packages were hit; CISA issued an alert and CERT/CC recommended `npm install --ignore-scripts` where feasible.
- **A tag is moved.** In March 2025 the `tj-actions/changed-files` action was compromised and its version tags repointed at code that printed CI secrets into build logs. Workflows that pinned the action by commit SHA kept running the old code.
- **"It worked on my machine."** Without a lockfile, or with `npm install` instead of `npm ci` in CI, every build can resolve different versions than the ones you tested.
- **Nobody can say what was in the release.** A vulnerability is announced in some library; you can't tell which of your releases contain it without rebuilding each one.

## The decisions

### 1. Commit lockfiles, install with `npm ci`

The lockfile records the exact version, the download URL (`resolved`) and a hash (`integrity`) of every package. `npm ci` installs exactly that and fails if `package.json` and the lockfile disagree; `npm install` may rewrite the lockfile. Use `npm ci` everywhere a machine installs: CI, Docker builds, deploy scripts.

The hash only protects you if it is there and strong. A lockfile can contain packages with no `integrity` (hand-edited, or from old tooling), with `sha1` hashes, or resolved from a git URL or a random tarball URL that bypasses the registry entirely. **`scripts/dep-policy.mjs` fails on all of those** (section 5).

### 2. Pin GitHub Actions by full commit SHA

A tag like `@v4` is a pointer the action's owner, or whoever steals their account, can move. A 40-character commit SHA can't be moved. Every `uses:` in this repo's workflows is pinned that way, with the version in a comment so a reviewer can read it:

```yaml
- uses: actions/checkout@3d3c42e5aac5ba805825da76410c181273ba90b1 # v7.0.1
```

To pin a new action, resolve the tag yourself rather than copying a SHA from a blog post:

```sh
git ls-remote https://github.com/actions/attest refs/tags/v4.2.2 'refs/tags/v4.2.2^{}'
```

If two lines come back, the tag is annotated and the `^{}` line is the commit; use that one. Dependabot understands SHA pins and updates both the SHA and the comment. OpenSSF Scorecard's Pinned-Dependencies check verifies this.

Also: `permissions: contents: read` at the top of every workflow, more only on the job that needs it, and `persist-credentials: false` on checkout so later steps can't reuse the token.

### 3. Dependabot: grouped, and with a cooldown

[`.github/dependabot.yml`](../.github/dependabot.yml) watches every package directory, the actions, and the hash-pinned Python requirement. Two settings matter for supply chain:

- **Groups.** Dev-dependency minor and patch bumps arrive as one grouped PR, and all action bumps as another. Fewer PRs means each one actually gets read.
- **Cooldown.** `cooldown: default-days: 7` makes Dependabot wait until a release is 7 days old before proposing it. Hijacked releases like the `chalk` one are usually found and pulled within hours or days, so a week-old release has survived the period when most of them are caught. **Security updates ignore the cooldown**, so a fix for a known vulnerability still arrives at once.

Major versions are ignored on purpose: the toolchains (wrangler, vitest, workers types) move together and are upgraded by hand.

### 4. Install scripts: off in CI unless a package truly needs one

npm runs a package's `preinstall`, `install` and `postinstall` scripts during `npm ci`, with your user's permissions and your CI job's environment. That is exactly how Shai-Hulud spread. `npm ci --ignore-scripts` turns them off.

Which packages in this repo have install scripts, and whether they need them (from `hasInstallScript` in each lockfile):

| Example | Package | What its script does | Needed? |
|---|---|---|---|
| worker | `esbuild` | Checks the platform binary from `@esbuild/<platform>` and replaces the `.bin` shim with the binary | No. The binary comes from an optional dependency either way; esbuild's docs say that with scripts ignored the JS API works and the CLI goes through a JS shim with a little overhead |
| worker | `workerd` | Same pattern for the Workers runtime binary from `@cloudflare/workerd-<platform>` | No. The 118 Worker tests, typecheck, D1 migrations and `wrangler dev` all work after `npm ci --ignore-scripts` |
| worker, vercel | `fsevents` | Native macOS file watcher, optional | Never installed on Linux runners |
| privacy-audit | none | Playwright downloads browsers with an explicit `npx playwright install` step, not an install script | No |

`sharp`, pulled in through the Workers toolchain, ships prebuilt binaries as optional packages and has no install script in these lockfiles.

So `test.yml` and `dast.yml` run `npm ci --ignore-scripts` for all three examples. If a future dependency needs its script (a native module that compiles on install), the suite will fail loudly; then decide whether to allow it in CI with `npm rebuild <package>` after the install, and add it to the allowlist below with the reason.

On your own machine you can make this the default with `npm config set ignore-scripts true`. Note that this also skips `pre`/`post` hooks of your own `npm run` scripts.

### 5. Dependency policy as code

[`scripts/dep-policy.mjs`](../scripts/dep-policy.mjs) reads each example's `package-lock.json` and the rules in [`security/dependency-policy.json`](../security/dependency-policy.json). No dependencies. It runs in [`supply-chain.yml`](../.github/workflows/supply-chain.yml) on every pull request and push to `main`.

Offline, every run:

| Check | Fails when |
|---|---|
| Integrity | A package has no `integrity`, or it isn't sha512 |
| Source | `resolved` is not `https://registry.npmjs.org/...`: a git URL, a tarball on another host, plain HTTP, a local file, or missing |
| Install scripts | A package has `hasInstallScript` and is not in `installScripts.allow` with a reason of at least 10 characters |
| Allowlist hygiene | (warning) An allowlist entry no lockfile needs any more |

On a pull request it also prints **every package the PR adds or changes**, per lockfile, into the job summary. A Dependabot PR that bumps one tool can pull in twenty new transitive packages; this is the list to skim before you merge.

Online, only on pull requests that change a lockfile, and only for the packages they add or change, it asks the npm registry for each version's publish date and deprecation notice:

- **Published less than 7 days ago**: fails. The same window as the Dependabot cooldown, but this one also covers the transitive packages Dependabot's cooldown doesn't look at. If you have reviewed the release (changelog, diff, who published it), add it to `fresh.allow` with the exact version and a reason, and remove the entry once it is older than the window.
- **Package first registered less than 30 days ago**: fails, whatever the version. Reviewed exceptions go in `names.allow`.
- **Deprecated**: fails, unless the package is in `deprecated.allow` with a reason.
- **Not found, or the registry didn't answer**: fails. Unknown is never a pass.

With `--base`, a newly added name that is one typo away from a popular package (`names.popular`) fails as well.

### Before the install, not after

CI sees the lockfile when the package is already on someone's laptop. AI assistants make this worse: they suggest names that don't exist, and attackers register those names and wait ("slopsquatting"). So check first:

```sh
node scripts/check-package.mjs zod @supabase/ssr some-new-helper
```

[`check-package.mjs`](../scripts/check-package.mjs) refuses a package that doesn't exist, looks like a popular one, was registered in the last 30 days, has a version younger than 7 days, is deprecated, or has fewer than 1,000 downloads a week. `AGENTS.md` tells coding agents to run it before every install. It sends the names to the npm registry, so don't use it for private packages. A pass means none of these signals fired, not that the code is safe.

Locally:

```sh
node scripts/dep-policy.mjs                                 # offline checks
node scripts/dep-policy.mjs --base origin/main              # plus the list of new or changed packages
node scripts/dep-policy.mjs --base origin/main --online     # plus registry age and deprecation
node --test scripts/test/dep-policy.test.mjs                # with fixture lockfiles
```

`npm audit` and the [dependency review action](../.github/workflows/dependency-review.yml) cover the other half: known vulnerabilities. The policy covers what a vulnerability database can't see yet: a package that is brand new, comes from somewhere odd, or runs code on install.

### 6. SBOMs: a list of what is inside

A software bill of materials lists every component with its version, a package URL (purl) and a hash. When the next big library vulnerability lands, you search the SBOMs of your releases instead of rebuilding them.

[`scripts/sbom.mjs`](../scripts/sbom.mjs) writes CycloneDX JSON SBOMs:

- **One per npm example**, with npm's built-in `npm sbom --sbom-format cyclonedx --sbom-type application --package-lock-only`. It reads only the lockfile, so it needs no install and runs no package code. Each component carries its version, purl, license, registry URL and sha512 hash. (`npm sbom` needs a `version` in `package.json`; the script adds the release version in a temporary copy.)
- **One for the Python tool** in `tools/asvs-mapping`. Its code uses only the standard library; its only third-party package is the fuzzer, pinned by hash in `requirements-fuzz.txt`. The script writes that SBOM itself, from the pinned version and hash, and refuses a requirement without `==` and a `--hash`. That keeps a 30-package SBOM generator out of CI for a one-line input.

The SBOMs validate against the CycloneDX 1.5 JSON schema. [`sbom.yml`](../.github/workflows/sbom.yml) builds them on every push to `main` and keeps them as a workflow artifact; on a release they are attached to it ([release process](release-process.md)).

```sh
node scripts/sbom.mjs --out sbom --version 1.0.0    # writes sbom/*.cdx.json and sbom/SHA256SUMS
```

### 7. Attestations: proof of where a file came from

An SBOM says what is inside; it doesn't prove who made it. **Artifact attestations** do: on a release, the `attest` job in `sbom.yml` uses [`actions/attest`](https://github.com/actions/attest) to sign, with a short-lived Sigstore certificate bound to this repository and workflow run,

- **build provenance** (SLSA format) for the release's source archive and every SBOM: "these exact bytes were produced by this workflow, from this commit, in this repository";
- an **SBOM attestation** per SBOM, bound to the source archive it describes.

No signing key exists to leak; the certificate is issued for the run and recorded in Sigstore's public transparency log (this is a public repo). The job has `id-token: write` and `attestations: write` and nothing else that writes; uploading the files to the release is a separate job with only `contents: write`.

`actions/attest-build-provenance` and `actions/attest-sbom` still work but are now wrappers around `actions/attest`, and their READMEs point new workflows at `actions/attest`, so that is what this repo uses. Attestations are free for public repositories; private ones need GitHub Enterprise Cloud.

### Verifying a release

Download a release's archive and SBOM, then, with the [GitHub CLI](https://cli.github.com/manual/gh_attestation_verify):

```sh
# Provenance: this archive was built by this repo's workflow (the default predicate is SLSA provenance)
gh attestation verify secure-mvp-playbook-v1.0.0.tar.gz \
  --repo simxs05/secure-mvp-playbook \
  --signer-workflow simxs05/secure-mvp-playbook/.github/workflows/sbom.yml

# The SBOM file itself was produced by that workflow
gh attestation verify worker.cdx.json --repo simxs05/secure-mvp-playbook

# The SBOM attestations bound to the archive (CycloneDX predicate)
gh attestation verify secure-mvp-playbook-v1.0.0.tar.gz \
  --repo simxs05/secure-mvp-playbook \
  --predicate-type https://cyclonedx.org/bom
```

`--signer-workflow` pins the check to the one workflow allowed to sign; without it, any workflow in the repo could have produced the attestation. Add `--format json` to read the full statement. A file that fails verification, or verifies against a different repository, did not come from here.

## In this repo

- [`scripts/dep-policy.mjs`](../scripts/dep-policy.mjs), [`security/dependency-policy.json`](../security/dependency-policy.json), [`scripts/test/dep-policy.test.mjs`](../scripts/test/dep-policy.test.mjs) with [fixture lockfiles](../scripts/test/fixtures/dep-policy).
- [`scripts/sbom.mjs`](../scripts/sbom.mjs) and [`scripts/test/sbom.test.mjs`](../scripts/test/sbom.test.mjs).
- [`supply-chain.yml`](../.github/workflows/supply-chain.yml): the policy on every PR and push; registry checks on PRs that change a lockfile.
- [`sbom.yml`](../.github/workflows/sbom.yml): SBOMs on push to `main`; attestations and release assets on a published release.
- [`hygiene.yml`](../.github/workflows/hygiene.yml) and [`scripts/hygiene-issue.mjs`](../scripts/hygiene-issue.mjs): on the 1st of each month, one "Monthly security hygiene" issue with the Scorecard score, `npm audit` per example, open Dependabot PRs, how old the ZAP image digest and the atheris pin are, and the routine and secret inventory from [operations](operations.md). Try it locally with `node scripts/hygiene-issue.mjs --dry-run --offline`.
- [`.github/dependabot.yml`](../.github/dependabot.yml): groups and a 7-day cooldown.
- `npm ci --ignore-scripts` in [`test.yml`](../.github/workflows/test.yml) and [`dast.yml`](../.github/workflows/dast.yml).
- Already covered elsewhere: SHA-pinned actions and least-privilege tokens in every workflow, gitleaks over the full history ([`secrets.yml`](../.github/workflows/secrets.yml)), dependency review on PRs, OpenSSF Scorecard, and the atheris fuzzer installed with `pip --require-hashes` ([`fuzz.yml`](../.github/workflows/fuzz.yml)).

## What this still does not cover

- **A malicious package that is old enough and not yet known.** The age check buys time for the community to notice; it doesn't detect anything. Code review of new dependencies, and keeping their number small, still matter most.
- **Typosquats of packages not on the list.** Names are compared with `names.popular`, which holds about a hundred packages, and very short names are skipped. Add the packages your project depends on, and still read the review list.
- **The `security-gates.yml` evidence job** still runs plain `npm ci`. It installs the same lockfiles as `test.yml`, so switching it is a one-word change; it is left to whoever next edits that workflow.
- **Your laptop.** CI ignores install scripts; `npm install` on a developer machine still runs them unless you set `ignore-scripts` in your npm config.
- **Reproducible builds.** The examples have no build output to reproduce. The attested artifact is the source archive, which proves origin, not that a binary matches its source.
- **Runtime dependencies of the platforms**: the Workers runtime, Vercel's build image, Supabase's Postgres. You trust the provider for those.
- **Python beyond one file.** The Python SBOM covers `requirements-fuzz.txt` only, because that is all the tool has. A real Python app should use a locked, hashed requirements file and a standard SBOM tool.
- **Who can publish your own packages.** If you publish to npm, use trusted publishing from CI (OIDC, no long-lived token) and 2FA on the account ([chapter 03](03-accounts-and-2fa.md)).

## Common mistakes

- `npm install` in CI, or committing `package.json` without the lockfile.
- Pinning actions by tag "because Dependabot updates them anyway". Dependabot updates SHA pins too.
- Allowlisting an install script without reading what it does, or with a reason like "needed".
- Treating an SBOM as a security control. It is an inventory; it helps only if someone searches it when an advisory lands.
- Verifying an attestation without `--repo` or `--signer-workflow`, which proves only that *someone* on GitHub signed it.
- Moving a release tag after the fact. The attestations name a commit; a moved tag means the release no longer matches them.

## Checklist

- [ ] Lockfiles committed for every package directory; CI installs with `npm ci`
- [ ] `dep-policy` passes: every package has an sha512 integrity hash and comes from the registry
- [ ] Install scripts off in CI (`--ignore-scripts`); every exception allowlisted with a reason
- [ ] Every `uses:` pinned to a full commit SHA with a version comment; `contents: read` by default
- [ ] Dependabot covers every package directory and the actions, with a cooldown and groups
- [ ] New and changed packages in each PR read before merge
- [ ] SBOMs produced for every release and kept with it
- [ ] Release artifacts attested, and you have run `gh attestation verify` on one at least once
- [ ] The monthly hygiene issue gets closed every month

## Further reading

- [npm sbom](https://docs.npmjs.com/cli/v10/commands/npm-sbom), [npm ci](https://docs.npmjs.com/cli/v10/commands/npm-ci) (`--ignore-scripts`), [package metadata](https://github.com/npm/registry/blob/main/docs/responses/package-metadata.md) (the registry fields the age check reads)
- [Dependabot options reference](https://docs.github.com/en/code-security/dependabot/working-with-dependabot/dependabot-options-reference) (`cooldown`, `groups`)
- [Using artifact attestations](https://docs.github.com/en/actions/how-tos/secure-your-work/use-artifact-attestations/use-artifact-attestations), [`actions/attest`](https://github.com/actions/attest), [`gh attestation verify`](https://cli.github.com/manual/gh_attestation_verify)
- [CycloneDX specification](https://cyclonedx.org/specification/overview/), [SLSA](https://slsa.dev/)
- [esbuild: install scripts](https://esbuild.github.io/getting-started/)
- [CISA alert on the npm compromise, September 2025](https://www.cisa.gov/news-events/alerts/2025/09/23/widespread-supply-chain-compromise-impacting-npm-ecosystem), [CERT/CC VU#534320](https://kb.cert.org/vuls/id/534320)
- [OpenSSF Scorecard checks](https://github.com/ossf/scorecard/blob/main/docs/checks.md)

---

[← Securing an existing app](26-securing-an-existing-app.md) · [Contents](../README.md#contents)
