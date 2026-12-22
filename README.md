# org-security-baseline

The organization's security baseline for code written by AI coding agents (Claude Code and Cursor) and by people: **OWASP ASVS 5.0.0, level L2 by default**.

It works in three layers. Each one catches what the previous one misses:

1. **Guidance.** The agent knows the rules while it writes:
   - Claude Code: the `asvs-baseline` plugin with the `secure-coding` skill. Each repository's `.claude/settings.json` offers it to whoever opens the repository, so developers install nothing by hand.
   - Cursor: the generated `.cursor/rules/asvs-*.mdc` files.
   - Any other agent: the `AGENTS.md` block.
2. **Local review.** In Claude Code, when the agent ends a turn in which it wrote code, the plugin's `Stop` hook has a separate reviewer agent check those files against the ASVS rules and hands any findings back to it. Nothing has to be installed.
3. **CI check and accountability.** The reusable `asvs-baseline` CI workflow runs Semgrep, gitleaks, OSV-Scanner and a drift check on every pull request, whoever or whatever wrote the code. It never blocks a merge: a red check is the warning, and merging with it red is recorded as an accepted risk (see [Accepting a risk](#accepting-a-risk)).

## Contents

| Path | What it is |
|---|---|
| `plugins/asvs-baseline/skills/secure-coding/` | Write-time guidance: `SKILL.md` (procedure), `rules/core.md` (stack-independent rules per ASVS chapter, the single source for Cursor too), `packs/` (Next.js + Supabase, LLM features) |
| `plugins/asvs-baseline/skills/agent-asvs/` | ASVS 5.0 auditor. A vendored copy (MIT, pinned commit in `VENDORED.md`) whose `reference/` holds the official requirement text |
| `plugins/asvs-baseline/hooks/hooks.json` | Stop hook: a reviewer agent checks the files Claude wrote in the turn |
| `plugins/asvs-baseline/semgrep/rules/` | Baseline Semgrep rules, each with a test file, copied into each application for CI |
| `.claude-plugin/marketplace.json` | The marketplace `security-baseline` |
| `templates/repo/` | What `install-into-repo.mjs` puts in each application repository |
| `scripts/install-into-repo.mjs` | Installs, updates or checks the baseline in one repository |
| `scripts/check-asvs-refs.mjs` | Fails if any cited ASVS ID is not in ASVS 5.0.0 |
| `.github/workflows/asvs-baseline.yml` | Reusable CI workflow called by every application repository |
| `.github/workflows/self-test.yml` | CI for this repository |

## Adopting it

### Organization (once)

1. Host this repository on GitHub under your organization (below, `<owner>/org-security-baseline`) and tag the release `v1`. Nothing in it names an owner: the installer reads it from this checkout's `origin` remote.
2. If the repository is private, go to its **Settings → Actions → General → Access** and allow access from repositories in the organization, so that they can call the reusable workflow. Members already have read access, which Claude Code uses to fetch the plugin. A public repository needs neither step. No token or secret is needed: CI never fetches files from this repository.

### Each application repository

```sh
node scripts/install-into-repo.mjs ../my-app            # packs detected from package.json
node scripts/install-into-repo.mjs ../my-app --packs nextjs-supabase,llm-features --level L2
node scripts/install-into-repo.mjs ../my-app --check    # exit 1 if the installed files drifted
node scripts/install-into-repo.mjs ../my-app --source <owner>/org-security-baseline   # only when this checkout has no GitHub origin
```

Besides the Cursor rules, `AGENTS.md` block and CI workflow, the installer adds this baseline's marketplace to the application's `.claude/settings.json` and enables the `asvs-baseline` plugin there, keeping every other setting. When someone opens the repository in Claude Code and trusts it, Claude Code offers to install the plugin.

To force the plugin on every machine regardless of the repository, add the same `extraKnownMarketplaces` and `enabledPlugins` entries to Claude Code managed settings (admin console or `managed-settings.json`; see the [Claude Code docs](https://code.claude.com/docs/en/settings)). The baseline does not need it.

Then, on a feature branch of the application:
1. Review and commit the generated files.
2. Fill in `docs/security/asvs/README.md` (owner, scope, N/A requirements).

Existing repositories may have findings on the first run:
- A **leaked secret** must be rotated first. Then add its fingerprint to `.gitleaksignore`, or set `gitleaks-full-history: false` to scan only new commits.
- A **vulnerable dependency** is fixed within the documented time frames. Each exception goes in `osv-scanner.toml` with a reason and an `ignoreUntil` date.

## Accepting a risk

The `security` checks never block a merge. When one fails on a pull request:

1. The pull request gets one comment listing the failed checks, with a link to the findings. It says that merging accepts the risk and how to give a reason: comment `/accept-risk <reason>`. The comment turns green when the checks pass again.
2. If the pull request is merged while a check is red or still running, an issue titled `Security risk accepted: PR #N …` is opened with the label `security-risk-accepted`. It records who merged and when, which checks failed (with links), and the last `/accept-risk` reason, or "No reason given".

List open accepted risks with the issue filter `is:open label:security-risk-accepted`, and close each one when the findings are fixed or the exception is documented. A direct push to `main`, without a pull request, is still scanned (red mark on the commit) but opens no issue.

## Moving the baseline to another owner

1. Transfer the repository (for example from a personal account to the organization) and keep the `v1` tag.
2. If it is private, set **Actions → General → Access** as above.
3. In each application, on a feature branch, re-run `install-into-repo.mjs` from a checkout of the moved repository with `--source <new-owner>/org-security-baseline` (the application remembers the old one), and merge the result. It rewrites the `uses:` line of the `security` workflow and the marketplace in `.claude/settings.json`.

## Updating

| What | How |
|---|---|
| ASVS version | Watch releases of [OWASP/ASVS](https://github.com/OWASP/ASVS). Update the vendored `agent-asvs` (review the upstream diff from the pinned commit), then `rules/core.md` and the packs, then the expected count in `check-asvs-refs.mjs`. |
| Rules or packs | Edit `rules/core.md`, `packs/*.md` or `semgrep/rules/`. Bump `version` in `plugin.json` and `BASELINE_VERSION` in `asvs-baseline.yml` together (a test checks they match), update `CHANGELOG.md`, and move the `v1` tag. From then on every repository's `security` check fails until someone re-runs `install-into-repo.mjs` there on a feature branch and merges the result. |
| Tool versions | Change version and SHA-256 together in both workflows, taking the hash from the official release checksums file. Actions are pinned by commit SHA, and the Semgrep image by digest. |
| Breaking changes | Tag `v2` and move repositories with `--ref v2`. `v1` keeps working. |

## Sources

- **ASVS requirement text.** OWASP ASVS `v5.0.0`, vendored in `agent-asvs/reference/`. It was checked identical (345 requirements, text and levels) to the official tag on 2026-12-22.
- **Stack patterns.** Two internal ASVS 5.0 L2 remediations, checked against:
  - the Next.js 16 docs shipped in `node_modules/next/dist/docs/`;
  - the Supabase docs (server-side auth, RLS, database advisors);
  - the OWASP cheat sheets (CSP, CSRF, Password Storage, LLM Prompt Injection Prevention);
  - OWASP CSV Injection;
  - the OWASP Top 10 for LLM Applications 2026;
  - the OpenAI data-controls docs.
- **Licensing.** Semgrep registry rule packs (`p/owasp-top-ten`, `p/secrets`) are fetched at scan time and are covered by the Semgrep Rules License. Review its terms when adopting the baseline.
