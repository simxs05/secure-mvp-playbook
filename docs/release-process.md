# Release process

How this playbook is versioned and released, and what a release gives you. The changes themselves are in [CHANGELOG.md](../CHANGELOG.md).

## What a version number means here

A playbook has no API, but people build on it: they copy the gates into their CI, point their agents at invariant ids, and link to chapters. The version says whether an update can break that.

| Bump | When | Examples |
|---|---|---|
| **Major** (`v2.0.0`) | A change that can break a project that copied or wired in the gates | An invariant id in [`security/invariants.json`](../security/invariants.json) renamed, removed or given a different meaning; a diff-guard rule id removed or renamed; a gate script's flags or exit codes changed; a rule made stricter in a way that fails code that passed before; a chapter number reused for a different topic |
| **Minor** (`v1.1.0`) | Something new that doesn't break what exists | A new chapter, tool, script, workflow, invariant, diff-guard rule that only adds coverage, skill or example; new ASVS rows moved from Documented to Tested |
| **Patch** (`v1.0.1`) | Fixes | Wrong or outdated text, broken links, a bug in an example or a script that doesn't change its interface, dependency bumps, test fixes |

Invariant ids are the contract. They are never reused: a retired id stays retired (`check-invariants.mjs` enforces this), so an old evidence report never means something new.

Chapter numbers are stable too. A new chapter gets the next number; a chapter that goes away leaves its number unused.

## Cutting a release

1. **Update the changelog.** Move everything under `## [Unreleased]` into a new `## [x.y.z] - YYYY-MM-DD` section, sort it into Added, Changed, Deprecated, Removed, Fixed and Security, and add the compare link at the bottom. Say clearly in the section if it is a major release and what a reader has to change.
2. **Check that `main` is green**: test, security-gates, supply-chain, dast, fuzz, codeql and secrets. Don't tag a red commit.
3. **Tag the commit on `main` and push the tag:**
   ```sh
   git switch main && git pull --ff-only
   git tag -a v1.0.0 -m "v1.0.0"
   git push origin v1.0.0
   ```
4. **Publish a GitHub release for the tag** (Releases, Draft a new release, pick the tag, paste the changelog section, Publish). Or with the CLI:
   ```sh
   gh release create v1.0.0 --verify-tag --title v1.0.0 --notes-file notes.md
   ```
   Publishing is what starts the release jobs in [`sbom.yml`](../.github/workflows/sbom.yml).

Tags look like `vMAJOR.MINOR.PATCH`. `scripts/sbom.mjs` refuses anything else as an SBOM version, so a mistyped tag fails the workflow instead of producing SBOMs with a wrong version.

## What the release workflow attaches

When a release is published, [`sbom.yml`](../.github/workflows/sbom.yml) runs three jobs, each with only the permissions it needs:

| Job | Permissions | What it does |
|---|---|---|
| `sbom` | `contents: read` | Runs the SBOM script's tests, writes one CycloneDX SBOM per example and one for the Python tool, and makes `secure-mvp-playbook-vX.Y.Z.tar.gz` with `git archive` from the tagged commit. Uploads them as a workflow artifact. |
| `attest` | `contents: read`, `id-token: write`, `attestations: write` | Signs one **build provenance** (SLSA) attestation covering the archive and every SBOM, and one **SBOM attestation** per SBOM bound to the archive, with [`actions/attest`](https://github.com/actions/attest). Signing uses a short-lived Sigstore certificate tied to this workflow run; no key is stored anywhere. |
| `release-assets` | `contents: write` | Attaches the archive, the four `*.cdx.json` SBOMs and `SHA256SUMS` to the release with `gh release upload`. |

The release ends up with:

- `secure-mvp-playbook-vX.Y.Z.tar.gz`: the source at the tag.
- `worker.cdx.json`, `vercel.cdx.json`, `privacy-audit.cdx.json`: every npm package in each example's lockfile, with version, purl, license and sha512 hash.
- `asvs-mapping.cdx.json`: the Python tool's one third-party package (atheris, fuzzing only), with its SHA-256 hash.
- `SHA256SUMS`: checksums of the SBOM files.

The attestations are not files on the release; they are stored by GitHub and listed on the repository's Attestations page. [Chapter 27](27-supply-chain.md#verifying-a-release) shows how to verify them with `gh attestation verify`.

Pushes to `main` and manual runs make the SBOMs too (version `0.0.0-main.<commit>`) and keep them as a 30-day workflow artifact, without attestations.

## If something goes wrong

- **The attest job failed**: nothing was attached yet, because `release-assets` waits for it. Fix the cause and re-run the failed jobs from the Actions tab.
- **An asset upload failed half-way**: delete the assets that did upload from the release page and re-run `release-assets`. The workflow does not overwrite existing assets on purpose.
- **A release went out with a mistake**: don't move the tag. Publish a patch release with the fix; a tag that points at different code on different days defeats the attestations.

---

[Supply chain](27-supply-chain.md) · [Contents](../README.md#contents)
