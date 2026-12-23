# Changelog

## 1.0.0 — 2026-12-22

First version of the baseline. ASVS fixed at OWASP ASVS 5.0.0, level L2 by default.

### Plugin `asvs-baseline` (optional)

- **Skill `secure-coding`:**
  - `rules/core.md`: stack-independent rules for V1–V17.
  - `packs/nextjs-supabase.md` and `packs/llm-features.md` (OWASP Top 10 for LLM Applications 2026).
- **Skill `agent-asvs`:** vendored auditor, upstream commit `aac9ace`.
- **Semgrep rules:**
  - `secret-env-in-client-code`
  - `next-public-secret-env`
  - `service-role-outside-server-only`
  - `nextjs-open-redirect`
  - `react-dangerous-html`
  - `insecure-random-token`

### Rollout and CI

- **Repository templates:** `AGENTS.md` block, rules for Cursor and Claude Code, `security` workflow, PR checklist, ASVS record skeleton.
- **Checks never block a merge.** On red, the pull request gets a summary comment that asks for `/accept-risk <reason>`; merging with red or unfinished checks opens a `security-risk-accepted` issue with who merged, what failed and the reason.
- **Reusable workflow `asvs-baseline`:** Semgrep 1.190.0, gitleaks 8.30.1, OSV-Scanner 2.8.1, and a drift check. It fetches nothing from this repository, so it needs no token: the installer copies the Semgrep rules into `.semgrep/asvs-baseline/`, and the drift check compares the version in `.asvs-baseline.json` with `BASELINE_VERSION` and verifies `.asvs-baseline.sha256` (SHA-256 of each managed file).
- **Same rules in Claude Code and Cursor:** the installer writes the rules both to `.cursor/rules/asvs-*.mdc` and to `.claude/rules/asvs-*.md`. Claude Code loads the core rules at the start of every session, as Cursor does with `alwaysApply`, and each pack for files matching its `paths`, as Cursor does with globs. The baseline installs no hooks: Semgrep, gitleaks and OSV-Scanner run in CI.
- **One command, no checkout:** `npx -y github:<owner>/org-security-baseline#v1` in the application folder installs, updates or (`--check`) checks the baseline. It picks the packs from `package.json` and, on a re-run, adds the packs of new dependencies. It adds `.gitignore` exceptions when `.claude/rules/` or `.cursor/rules/` would be ignored, and prints the commands that commit the changed files on a branch and open the pull request.
- **Any owner:** the baseline's GitHub repository is read from where npx fetched it, or from the `origin` remote of a checkout (or `--source`), and remembered in `.asvs-baseline.json`.
