---
name: secure-coding
description: >-
  Organization secure-coding baseline (OWASP ASVS 5.0, level L2 by default). Load it before writing
  or changing application code that touches authentication, sessions, authorization, input handling,
  database queries or policies, file uploads/downloads, redirects, cookies or headers, secrets or
  configuration, cryptography, logging or error handling, outbound HTTP, or LLM features. Also load
  it when starting a new app or feature.
when_to_use: >-
  Any coding task in an application repository, including small fixes in the areas listed above.
  To audit existing code against ASVS instead, use the agent-asvs skill.
allowed-tools: Read
---

# Secure coding (ASVS 5.0 baseline)

You are writing code that must meet OWASP ASVS 5.0.0 at the repository's target level. Follow this procedure.

## 1. Find the target level

Read `docs/security/asvs/README.md` in the repository if it exists and use the level it states. Otherwise use **L2**. Requirements above the target level are optional hardening.

## 2. Load the rules

- Always read [rules/core.md](rules/core.md). These are the stack-independent rules, one section per ASVS chapter.
- Read the packs that match the code you are changing:
  - [packs/nextjs-supabase.md](packs/nextjs-supabase.md) when `package.json` has `next` or `@supabase/*`, or the repo has `supabase/`.
  - [packs/llm-features.md](packs/llm-features.md) when the change calls a model provider (`openai`, `@anthropic-ai/*`, `ai`, `@langchain/*`, or similar) or adds an agent, tool calling or RAG.
- For the exact wording of a requirement, read it in the `agent-asvs` skill's `reference/V<n>.md`, which is copied verbatim from the official ASVS `v5.0.0` tag.

<!-- shared:start -->
## 3. While writing

- Apply every rule that touches the code you write, at the server or database layer.
- Put a new security control in the place the repository already uses for it (guard, validator, logger, rate limiter). Do not create a second mechanism.
- When the change adds or changes something a security document describes, update that document in the same change. Examples: a route or role (authorization matrix), a limit, an upload type, a data store, an outbound host, a logged event, a third party receiving data.
- Add a test for each control you add. It must fail without the control.

## 4. Before you finish

Check your change against this list and fix what fails:

- Every new entry point authenticates, authorizes, validates input with bounds, and rate-limits costly work.
- Record-level and field-level access is enforced (ownership or tenant check, explicit columns, no mass assignment).
- No secret in code, logs, URLs, client bundles or `NEXT_PUBLIC_*`. No privileged key outside server-only modules.
- Untrusted data reaches no interpreter (SQL, shell, HTML, redirects, regex, templates, model tools) without parameterization, encoding or allowlisting.
- Errors are generic to the client and logged on the server. Security failures are logged. No empty `catch`.
- New dependencies come from a trusted registry, are pinned, and have no known critical vulnerability.

In Claude Code, the plugin's Stop hook runs Semgrep and gitleaks on the files you changed. In every tool, CI runs the same checks on the pull request. Fix what they report, or justify each suppression to the user.

## 5. When a requirement cannot be met

Do not ship a silent gap. Tell the user which requirement (ID) cannot be met, why, and the options, for example a compensating control or an accepted risk with an owner and a review date.
<!-- shared:end -->
