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

- **Repository templates:** `AGENTS.md` block, Cursor rules, `security` workflow, PR checklist, ASVS record skeleton.
- **Checks never block a merge.** On red, the pull request gets a summary comment that asks for `/accept-risk <reason>`; merging with red or unfinished checks opens a `security-risk-accepted` issue with who merged, what failed and the reason.
- **Reusable workflow `asvs-baseline`:** Semgrep 1.190.0, gitleaks 8.30.1, OSV-Scanner 2.8.1, and a drift check. It fetches nothing from this repository, so it needs no token: the installer copies the Semgrep rules into `.semgrep/asvs-baseline/`, and the drift check compares the version in `.asvs-baseline.json` with `BASELINE_VERSION` and verifies `.asvs-baseline.sha256` (SHA-256 of each managed file).
- **Reviewer hook in each repository:** the installer adds a Claude Code agent `Stop` hook (on Haiku) to each application's `.claude/settings.json`. It checks the files Claude wrote in the turn against the repository's ASVS rules and hands findings back once. Nothing to install: project hooks run once the folder is trusted. Semgrep and gitleaks run in CI.
- **Review request in Cursor:** the installer adds `afterFileEdit` and `stop` hooks to each application's `.cursor/hooks.json`. After a turn that edited code, the `stop` hook asks the Cursor agent to review those files against `.cursor/rules`, once per turn. The script (`.cursor/hooks/asvs-review.mjs`) is plain Node with no dependencies.
- **Any owner:** the baseline's GitHub repository is read from the `origin` remote of the checkout (or `--source`).
