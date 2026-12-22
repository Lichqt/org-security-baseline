# asvs-baseline (Claude Code plugin)

This plugin carries the organization's secure-coding baseline: OWASP ASVS 5.0.0, level L2 by default.

## What it contains

- **`secure-coding` skill.** Claude loads it before writing or changing application code. It reads the stack-independent rules in `rules/core.md` and the packs that match the repository (Next.js + Supabase, LLM features). Then it checks its own change before finishing.
- **`agent-asvs` skill.** An ASVS 5.0 auditor for existing code. Its `reference/` folder holds the official requirement text.
- **`Stop` hook (agent).** When Claude ends a turn in which it wrote code, a separate reviewer agent reads the files it wrote, from the session transcript, and checks them against the repository's ASVS rules (`.cursor/rules/asvs-*.mdc`). Findings go back to Claude to fix before it finishes. Nothing has to be installed.
  - It reviews only what Claude wrote in that turn, and only once: after its own block it lets the turn end, so it cannot loop. The CI scans everything else.
  - The reviewer runs on Haiku to keep its cost low. Agent hooks are an experimental Claude Code feature; each review adds some seconds at the end of a turn that wrote code.
  - To turn it off, disable the plugin or set `"disableAllHooks": true` in your Claude Code settings.

## Setup

Each application gets this plugin through the `.claude/settings.json` that `install-into-repo.mjs` writes: Claude Code offers to install it when the repository is opened. Nothing else is needed. The `semgrep/rules/` folder is not used by the plugin itself: the installer copies those rules into each application for the CI.
