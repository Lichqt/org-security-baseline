## Security baseline (OWASP ASVS 5.0)

All code in this repository must meet **OWASP ASVS 5.0.0 at level {{LEVEL}}**. The level is set in `docs/security/asvs/README.md`.

- **Claude Code:** load the `asvs-baseline:secure-coding` skill before writing or changing code. The organization's managed settings enable it.
- **Cursor:** the rules in `.cursor/rules/asvs-*.mdc` apply automatically.
- **Any other agent, or Claude Code without the plugin:** read `.cursor/rules/asvs-core.mdc` and the `asvs-<pack>.mdc` files that match your change before writing code. They hold the same rules.

The `security` CI workflow (Semgrep, gitleaks, OSV-Scanner) runs on every pull request. Fix a red check before merging: merging with it red is recorded as an accepted risk in a `security-risk-accepted` issue. Do not weaken or skip a check to make it pass. Fix the code, or explain the suppression in the pull request.

Installed by org-security-baseline {{VERSION}} with packs: {{PACKS}}. Do not edit between the markers: run `install-into-repo.mjs` from the baseline repository instead.
