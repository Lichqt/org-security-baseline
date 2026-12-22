# Organization security baseline

All application code written in this organization must meet **OWASP ASVS 5.0.0, level L2**, unless the repository's `docs/security/asvs/README.md` sets another level.

- Before writing or changing application code, load the `asvs-baseline:secure-coding` skill and follow it.
- To audit existing code, use the `asvs-baseline:agent-asvs` skill.
- If the plugin is unavailable, read `.cursor/rules/asvs-core.mdc` in the repository, which holds the same rules, and tell the user the plugin is missing.
- Never weaken, skip or disable a security check (Stop hook, CI workflow, lint rule) to make a change pass. Fix the code, or explain the exception to the user.
