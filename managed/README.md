# Rolling out the baseline to every developer (Claude Code managed settings)

Managed settings and the managed `CLAUDE.md` apply to every Claude Code session on a machine, and users cannot override them. They make the `asvs-baseline` plugin available and enabled everywhere, and keep users on approved marketplaces.

Source: Claude Code docs, [managed settings](https://code.claude.com/docs/en/managed-settings.md), [server-managed settings](https://code.claude.com/docs/en/server-managed-settings.md), [plugins for organizations](https://code.claude.com/docs/en/plugins/org.md) and [memory](https://code.claude.com/docs/en/memory.md).

## Files in this folder

| File | What it does |
|---|---|
| `managed-settings.json` | Registers the private marketplace `kaplinskis-security`, force-enables `asvs-baseline@kaplinskis-security`, and allows only the official marketplace, `kaplinskis/*` repositories and skills directories. |
| `CLAUDE.md` | Organization instructions loaded in every session: ASVS 5.0 L2, use the skill, never weaken a check. |

## Prerequisites

1. Push this repository to `kaplinskis/org-security-baseline` (private) and tag `v1`.
2. Every developer needs read access to that repository with their own git credentials. Claude Code clones the marketplace with them.
3. Claude Code 2.1.223 or later, for the `kaplinskis/*` wildcard in `strictKnownMarketplaces`.

## Option A: admin console (Team and Enterprise plans)

In claude.ai, go to **Organization settings → Claude Code → Managed settings** and paste `managed-settings.json`. You need the Owner role. Only one managed source applies per machine (server-managed, then MDM, then file), unless `managedSourcesBehavior: "merge"` is set.

The docs do not confirm whether the console can distribute the managed `CLAUDE.md`. Use option B for that file.

## Option B: files on each machine (MDM, GPO or a setup script)

| OS | `managed-settings.json` | `CLAUDE.md` |
|---|---|---|
| Windows | `C:\Program Files\ClaudeCode\managed-settings.json` | `C:\Program Files\ClaudeCode\CLAUDE.md` |
| macOS | `/Library/Application Support/ClaudeCode/managed-settings.json` | `/Library/Application Support/ClaudeCode/CLAUDE.md` |
| Linux and WSL | `/etc/claude-code/managed-settings.json` | `/etc/claude-code/CLAUDE.md` |

Claude Code no longer reads the old Windows path `C:\ProgramData\ClaudeCode\`. Alternatives to the file:
- On macOS, an MDM profile for the domain `com.anthropic.claudecode`.
- On Windows, the `Settings` value (REG_SZ) under `HKLM\SOFTWARE\Policies\ClaudeCode`.

## What this does not cover

- **Cursor.** Cursor gets the rules per repository: `install-into-repo.mjs` writes `.cursor/rules/asvs-*.mdc`. Organization-wide Cursor rules from its admin dashboard are not set up here.
- **Enforcement.** Settings and skills guide the agent. What enforces the baseline is the `security` CI workflow, made a required status check through branch protection or rulesets.

## Verify on one machine

1. Run `claude` in any repository.
2. Run `/plugin` and check that `asvs-baseline` is installed and enabled from `kaplinskis-security`.
3. Run `/memory` and check that the organization `CLAUDE.md` is listed.
4. Ask for a small code change and check that the agent loads `asvs-baseline:secure-coding`. When the turn ends, the status line shows "ASVS baseline: scanning changed files...".
