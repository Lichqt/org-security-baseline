## Security baseline (OWASP ASVS 5.0)

All code in this repository must meet **OWASP ASVS 5.0.0 at level {{LEVEL}}**. The level is set in `docs/security/asvs/README.md`.

- **Every agent:** follow the rules in `.cursor/rules/asvs-core.mdc` and, when you change files that match its globs, the matching `asvs-<pack>.mdc`. Cursor loads them from `.cursor/rules/` and Claude Code loads the same rules from `.claude/rules/`, so in those two they are already in your context. If the optional `asvs-baseline` plugin is installed, its `asvs-baseline:secure-coding` skill holds the same rules.

The `security` CI workflow (Semgrep, gitleaks, OSV-Scanner) runs on every pull request. Fix a red check before merging: merging with it red is recorded as an accepted risk in a `security-risk-accepted` issue. Do not weaken or skip a check to make it pass. Fix the code, or explain the suppression in the pull request.

Installed by org-security-baseline {{VERSION}} with packs: {{PACKS}}. Do not edit between the markers: run `npx -y github:{{BASELINE_REPO}}#{{REF}}` in the repository instead (Node 20 or later).
