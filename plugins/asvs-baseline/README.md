# asvs-baseline (Claude Code plugin)

This optional plugin carries the organization's secure-coding baseline as Claude Code skills: OWASP ASVS 5.0.0, level L2 by default. Applications do not need it: `install-into-repo.mjs` already gives each one the same rules (`.cursor/rules/`, read through `AGENTS.md`) and the reviewer `Stop` hook (`.claude/settings.json`).

## What it contains

- **`secure-coding` skill.** Claude loads it before writing or changing application code. It reads the stack-independent rules in `rules/core.md` and the packs that match the repository (Next.js + Supabase, LLM features). Then it checks its own change before finishing.
- **`agent-asvs` skill.** An ASVS 5.0 auditor for existing code. Its `reference/` folder holds the official requirement text.

## Setup

```sh
claude plugin marketplace add <owner>/org-security-baseline
claude plugin install asvs-baseline@security-baseline
```

The `semgrep/rules/` folder is not used by the plugin itself: the installer copies those rules into each application for the CI.

## The reviewer hook (installed per repository, not by this plugin)

When Claude ends a turn in which it wrote code, a separate reviewer agent on Haiku reads the files it wrote, from the session transcript, and checks them against the repository's `.cursor/rules/asvs-*.mdc`. Findings go back to Claude to fix before it finishes.
- It reviews only what Claude wrote in that turn, and only once: after its own block it lets the turn end, so it cannot loop. The CI scans everything else.
- Agent hooks are an experimental Claude Code feature. Each review adds some seconds at the end of a turn that wrote code.
- Its definition is `templates/repo/claude-stop-hook.json`. To turn it off on one machine, set `"disableAllHooks": true` in `.claude/settings.local.json`.
