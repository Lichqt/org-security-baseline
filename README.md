# org-security-baseline

The organization's security baseline for code written by AI coding agents (Claude Code and Cursor) and by people: **OWASP ASVS 5.0.0, level L2 by default**.

It works in two layers. The second catches what the first misses:

1. **Guidance.** The agent knows the rules while it writes:
   - Cursor: the generated `.cursor/rules/asvs-*.mdc` files.
   - Claude Code: the same rules generated into `.claude/rules/asvs-*.md`. Claude Code loads `asvs-core.md` at the start of every session, as Cursor does with `alwaysApply`, and each pack when it works on files matching the pack's `paths`, as Cursor does with globs. A pack without globs (`llm-features`) is always loaded in Claude Code; Cursor applies it when the change matches its description.
   - Any other agent: the `AGENTS.md` block points it to the same rule files.
   - Optionally, the `asvs-baseline` Claude Code plugin adds the same rules as a skill, plus the `agent-asvs` auditor.
2. **CI check and accountability.** The reusable `asvs-baseline` CI workflow runs Semgrep, gitleaks, OSV-Scanner and a drift check on every pull request, whoever or whatever wrote the code. It never blocks a merge: a red check is the warning, and merging with it red is recorded as an accepted risk (see [Accepting a risk](#accepting-a-risk)).

## Contents

| Path | What it is |
|---|---|
| `plugins/asvs-baseline/skills/secure-coding/` | Write-time guidance: `SKILL.md` (procedure), `rules/core.md` (stack-independent rules per ASVS chapter, the single source for the Cursor and Claude Code rule files), `packs/` (Next.js + Supabase, LLM features) |
| `plugins/asvs-baseline/skills/agent-asvs/` | ASVS 5.0 auditor. A vendored copy (MIT, pinned commit in `VENDORED.md`) whose `reference/` holds the official requirement text |
| `plugins/asvs-baseline/semgrep/rules/` | Baseline Semgrep rules, each with a test file, copied into each application for CI |
| `.claude-plugin/marketplace.json` | The marketplace `security-baseline`, for the optional plugin |
| `templates/repo/` | What `install-into-repo.mjs` puts in each application repository |
| `scripts/install-into-repo.mjs` | Installs, updates or checks the baseline in one repository |
| `scripts/check-asvs-refs.mjs` | Fails if any cited ASVS ID is not in ASVS 5.0.0 |
| `.github/workflows/asvs-baseline.yml` | Reusable CI workflow called by every application repository |
| `.github/workflows/self-test.yml` | CI for this repository |

## Adopting it

### Organization (once)

1. Host this repository on GitHub under your organization (below, `<owner>/org-security-baseline`) and tag the release `v1`. Nothing in it names an owner: the installer reads it from this checkout's `origin` remote.
2. If the repository is private, go to its **Settings → Actions → General → Access** and allow access from repositories in the organization, so that they can call the reusable workflow. A public repository does not need it. No token or secret is needed: CI never fetches files from this repository.

### Each application repository

```sh
node scripts/install-into-repo.mjs ../my-app            # packs detected from package.json
node scripts/install-into-repo.mjs ../my-app --packs nextjs-supabase,llm-features --level L2
node scripts/install-into-repo.mjs ../my-app --check    # exit 1 if the installed files drifted
node scripts/install-into-repo.mjs ../my-app --source <owner>/org-security-baseline   # only when this checkout has no GitHub origin
```

Besides the rules for Cursor (`.cursor/rules/`) and Claude Code (`.claude/rules/`) and the CI workflow, the installer writes the `AGENTS.md` block and creates `CLAUDE.md` as `@AGENTS.md` when it is missing (it warns when an existing `CLAUDE.md` does not import `AGENTS.md`). Developers install nothing. The baseline adds no hooks: the rules stop most problems while the agent writes, and the CI covers the rest. Claude Code does not load `CLAUDE.md` or rules from a folder laid out like one of its session scratchpads, so try the baseline in a normal checkout.

The `asvs-baseline` plugin is optional. A repository's settings cannot install a plugin, so whoever wants its skills runs `claude plugin marketplace add <owner>/org-security-baseline` and `claude plugin install asvs-baseline@security-baseline`. An organization can install it everywhere through Claude Code managed settings (`extraKnownMarketplaces` and `enabledPlugins`; see [plugins for organizations](https://code.claude.com/docs/en/plugins/org.md)).

Then, on a feature branch of the application:
1. Review and commit the generated files, `.cursor/rules/` and `.claude/rules/` included. If `.gitignore` excludes `.claude/` or `.cursor/`, add exceptions for those `rules/` folders, or the agents of everyone else will not get the rules.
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
3. In each application, on a feature branch, re-run `install-into-repo.mjs` from a checkout of the moved repository with `--source <new-owner>/org-security-baseline` (the application remembers the old one), and merge the result. It rewrites the `uses:` line of the `security` workflow.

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
