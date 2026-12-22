# asvs-baseline (Claude Code plugin)

This plugin carries the organization's secure-coding baseline: OWASP ASVS 5.0.0, level L2 by default.

## What it contains

- **`secure-coding` skill.** Claude loads it before writing or changing application code. It reads the stack-independent rules in `rules/core.md` and the packs that match the repository (Next.js + Supabase, LLM features). Then it checks its own change before finishing.
- **`agent-asvs` skill.** An ASVS 5.0 auditor for existing code. Its `reference/` folder holds the official requirement text.
- **`Stop` hook.** Before Claude ends a turn, the hook runs Semgrep (OWASP rules plus the rules in `semgrep/rules/`) and gitleaks on the files changed in the working tree. It hands any findings back to Claude to fix, with secrets redacted.
  - When Claude stops again after fixing, the hook scans once more. It does not block a second time, so it cannot loop; anything left is shown to the user.
  - If neither tool is installed, it shows a one-time notice and does not block.
  - Set `ASVS_BASELINE_STOP_CHECK=off` to disable it for a session.

## Setup

Each application gets this plugin through the `.claude/settings.json` that `install-into-repo.mjs` writes: Claude Code offers to install it when the repository is opened. For the hook to work locally, install Semgrep (`pipx install semgrep`) and gitleaks (from its GitHub releases).
