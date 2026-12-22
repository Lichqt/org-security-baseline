# org-security-baseline

The organization's security baseline for code written by AI coding agents (Claude Code and Cursor) and by people: **OWASP ASVS 5.0.0, level L2 by default**.

It works in three layers. Each one catches what the previous one misses:

1. **Guidance.** The agent knows the rules while it writes:
   - Claude Code: the `asvs-baseline` plugin with the `secure-coding` skill, enabled for everyone through managed settings.
   - Cursor: the generated `.cursor/rules/asvs-*.mdc` files.
   - Any other agent: the `AGENTS.md` block.
2. **Local check.** In Claude Code, the plugin's `Stop` hook runs Semgrep and gitleaks on the changed files before the agent finishes, and hands any findings back to it.
3. **Enforcement.** The reusable `asvs-baseline` CI workflow runs Semgrep, gitleaks, OSV-Scanner and a drift check on every pull request, whoever or whatever wrote the code. Make it a required status check.

## Contents

| Path | What it is |
|---|---|
| `plugins/asvs-baseline/skills/secure-coding/` | Write-time guidance: `SKILL.md` (procedure), `rules/core.md` (stack-independent rules per ASVS chapter, the single source for Cursor too), `packs/` (Next.js + Supabase, LLM features) |
| `plugins/asvs-baseline/skills/agent-asvs/` | ASVS 5.0 auditor. A vendored copy (MIT, pinned commit in `VENDORED.md`) whose `reference/` holds the official requirement text |
| `plugins/asvs-baseline/hooks/`, `scripts/stop-check.mjs` | Stop hook: Semgrep and gitleaks on the changed files, secrets redacted |
| `plugins/asvs-baseline/semgrep/rules/` | Baseline Semgrep rules, each with a test file |
| `.claude-plugin/marketplace.json` | The private marketplace `kaplinskis-security` |
| `managed/` | Managed settings and organization `CLAUDE.md` templates, with rollout steps |
| `templates/repo/` | What `install-into-repo.mjs` puts in each application repository |
| `scripts/install-into-repo.mjs` | Installs, updates or checks the baseline in one repository |
| `scripts/check-asvs-refs.mjs` | Fails if any cited ASVS ID is not in ASVS 5.0.0 |
| `.github/workflows/asvs-baseline.yml` | Reusable CI workflow called by every application repository |
| `.github/workflows/self-test.yml` | CI for this repository |

## Adopting it

### Organization (once)

1. Push this repository to `kaplinskis/org-security-baseline` as a private repository, and tag the release `v1`.
2. Repository settings, **Actions → General → Access**: allow access from repositories in the organization, so that they can call the reusable workflow.
3. Create an organization secret `ASVS_BASELINE_TOKEN`: a fine-grained token or GitHub App token with read-only `contents` access to this repository only. CI uses it to fetch the Semgrep rules and the installer. It is not needed if the repository becomes internal or public.
4. Roll out the managed settings (see [managed/README.md](managed/README.md)).

### Each application repository

```sh
node scripts/install-into-repo.mjs ../my-app            # packs detected from package.json
node scripts/install-into-repo.mjs ../my-app --packs nextjs-supabase,llm-features --level L2
node scripts/install-into-repo.mjs ../my-app --check    # exit 1 if the installed files drifted
```

Then, on a feature branch of the application:
1. Review and commit the generated files.
2. Fill in `docs/security/asvs/README.md` (owner, scope, N/A requirements).
3. Make the `security` workflow a required check on `main`.

Existing repositories may have findings on the first run:
- A **leaked secret** must be rotated first. Then add its fingerprint to `.gitleaksignore`, or set `gitleaks-full-history: false` to scan only new commits.
- A **vulnerable dependency** is fixed within the documented time frames. Each exception goes in `osv-scanner.toml` with a reason and an `ignoreUntil` date.

## Updating

| What | How |
|---|---|
| ASVS version | Watch releases of [OWASP/ASVS](https://github.com/OWASP/ASVS). Update the vendored `agent-asvs` (review the upstream diff from the pinned commit), then `rules/core.md` and the packs, then the expected count in `check-asvs-refs.mjs`. |
| Rules or packs | Edit `rules/core.md` or `packs/*.md`, bump `plugin.json` `version` and `CHANGELOG.md`, tag. Re-run `install-into-repo.mjs` in each repository. CI's drift check flags repositories still on the old version. |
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
