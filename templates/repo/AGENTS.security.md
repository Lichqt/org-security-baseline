## Security baseline (OWASP ASVS 5.0)

All code in this repository must meet **OWASP ASVS 5.0.0 at level {{LEVEL}}**. The level is set in `docs/security/asvs/README.md`.

- **Claude Code and any other agent:** before writing or changing code, read `.cursor/rules/asvs-core.mdc` and the `asvs-<pack>.mdc` files whose globs match your change, and follow them. If the optional `asvs-baseline` plugin is installed, its `asvs-baseline:secure-coding` skill holds the same rules.
- **Claude Code:** when you end a turn in which you wrote code, the reviewer hook in `.claude/settings.json` checks those files. Fix what it reports, or tell the user which finding you leave as an exception and why.
- **Cursor:** the rules in `.cursor/rules/asvs-*.mdc` apply automatically. When you end a turn in which you edited code, the hook in `.cursor/hooks.json` sends a message asking you to review those files against the rules. Do that review: fix what breaks them, or tell the user which finding you leave as an exception and why.

The `security` CI workflow (Semgrep, gitleaks, OSV-Scanner) runs on every pull request. Fix a red check before merging: merging with it red is recorded as an accepted risk in a `security-risk-accepted` issue. Do not weaken or skip a check to make it pass. Fix the code, or explain the suppression in the pull request.

Installed by org-security-baseline {{VERSION}} with packs: {{PACKS}}. Do not edit between the markers: run `install-into-repo.mjs` from the baseline repository instead.
