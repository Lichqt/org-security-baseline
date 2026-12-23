# asvs-baseline (Claude Code plugin)

This optional plugin carries the organization's secure-coding baseline as Claude Code skills: OWASP ASVS 5.0.0, level L2 by default. Applications do not need it: the installer (`npx -y github:<owner>/org-security-baseline#v1`) already gives each one the same rules (`.claude/rules/` for Claude Code, `.cursor/rules/` for Cursor).

## What it contains

- **`secure-coding` skill.** Claude loads it before writing or changing application code. It reads the stack-independent rules in `rules/core.md` and the packs that match the repository (Next.js + Supabase, LLM features). Then it checks its own change before finishing.
- **`agent-asvs` skill.** An ASVS 5.0 auditor for existing code. Its `reference/` folder holds the official requirement text.

## Setup

```sh
claude plugin marketplace add <owner>/org-security-baseline
claude plugin install asvs-baseline@security-baseline
```

The `semgrep/rules/` folder is not used by the plugin itself: the installer copies those rules into each application for the CI.
