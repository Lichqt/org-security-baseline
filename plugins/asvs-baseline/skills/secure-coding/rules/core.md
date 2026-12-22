# ASVS 5.0 secure-coding rules (core, stack-independent)

Baseline: **OWASP ASVS 5.0.0, level L2** unless the repository's `docs/security/asvs/README.md` states another level.
IDs in brackets are ASVS 5.0.0 requirement IDs. Full requirement text: the `agent-asvs` skill's `reference/` folder (Claude Code plugin), or the official text at https://github.com/OWASP/ASVS/tree/v5.0.0/5.0/en.

How to use these rules:
- Apply every rule that touches the code you are writing. When a change touches a chapter below, re-read that chapter first.
- A rule is satisfied only when the code enforces it on the server or in the database. Client-side checks are UX, never a control [2.2.2, 8.3.1].
- If a rule cannot be met, stop and tell the user which requirement and why, instead of shipping a silent gap.
- Every security control you add ships with a test that fails without it.

## V1 Encoding and sanitization

- Use parameterized queries or the query builder for every database call. Never concatenate or interpolate untrusted values into SQL, filter expressions or query strings [1.2.4].
- Encode output for its context at the final sink: HTML, attribute, URL, JavaScript/JSON. Prefer framework auto-escaping and safe text APIs [1.1.2, 1.2.1, 1.2.2, 1.2.3, 3.2.2].
- Sanitize untrusted HTML, Markdown, SVG and template content with a maintained allowlist sanitizer, or disable raw HTML entirely [1.3.1, 1.3.4, 1.3.5].
- Never call `eval`, `new Function`, dynamic `import()` of untrusted paths, or template compilation on untrusted input [1.3.2, 1.3.7].
- Never pass untrusted input to a shell. Use argument arrays (`execFile`/`spawn` without `shell`) and allowlisted values [1.2.5].
- Escape untrusted text before building a regular expression from it, or use a fixed pattern [1.2.9].
- Neutralize spreadsheet formulas in exported cells: prefix values starting with `=`, `+`, `-`, `@`, tab, CR, LF or their full-width forms with `'`, and quote every field, doubling embedded quotes (OWASP CSV Injection) [1.3.3].
- Server-side fetches of URLs that users or operators can influence go through a protocol/host/port allowlist [1.3.6, 13.2.4].
- Parse untrusted JSON, XML or YAML with safe parsers (no external entities, no typed deserialization), then validate the result against a schema [1.5.1, 1.5.2].

## V2 Validation and business logic

- Validate every input at the trusted server boundary with a schema (positive validation): type, format, allowlist or range, and maximum length or size for every field, including ids and search terms [2.2.1, 2.2.2].
- Treat ids from the client as lookup keys only. Re-check ownership or permission after loading the record [8.2.2].
- Validate cross-field consistency on the server according to the documented rules [2.1.2, 2.2.3].
- Enforce state machines and step order on the server (or in the database), not in the UI [2.3.1].
- Make multi-step writes atomic (one transaction), and use locking or compare-and-set for limited resources [2.3.3, 2.3.4].
- Put per-user and global limits on costly or abusable operations (exports, uploads, imports, outbound API calls, AI calls) with a store shared by all instances. Document each limit next to the code that enforces it [2.1.3, 2.3.2, 2.4.1, 15.2.2].

## V3 Web frontend

- Set on every response: `Strict-Transport-Security` (max-age of at least one year), `X-Content-Type-Options: nosniff`, a `Referrer-Policy`, and a CSP with `frame-ancestors` [3.4.1, 3.4.4, 3.4.5, 3.4.6].
- Use a CSP that only allows trusted scripts: per-request nonces or hashes, no `'unsafe-inline'` scripts, no `'unsafe-eval'` in production, `object-src 'none'`, a restrictive `base-uri` [3.4.3].
- Cookies: `Secure`, the `__Host-` prefix unless the cookie must be shared with other hosts, `HttpOnly` when scripts do not need the value, and a deliberate `SameSite` value [3.3.1, 3.3.2, 3.3.3, 3.3.4].
- `Access-Control-Allow-Origin` is a fixed value or checked against an allowlist. Never reflect the request `Origin` with credentials [3.4.2].
- Protect state-changing requests against cross-site use (origin check, Fetch Metadata, non-simple content type or anti-CSRF token). Never change state on GET [3.5.1, 3.5.2, 3.5.3].
- Validate the origin and structure of every `postMessage` message [3.5.5].
- Redirect only to same-origin paths or allowlisted hosts. Reject `//`, `\`, control characters and absolute URLs from user input [3.7.2].

## V4 API and web service

- Every response with a body sets a correct `Content-Type` with charset [4.1.1].
- Only user-facing pages redirect HTTP to HTTPS. APIs and webhooks reject plain HTTP instead of redirecting [4.1.2].
- Trust forwarding headers (`X-Forwarded-For`, `X-Forwarded-Host`, `X-Forwarded-Proto`) only as set by your own intermediary: take the hop it appends, never the first, client-controlled value [4.1.3, 15.3.4].
- GraphQL: limit depth and cost, and disable introspection in production unless the API is public [4.3.1, 4.3.2].
- WebSockets: `wss://` only, check `Origin` on the handshake, authenticate from the existing session [4.4.1, 4.4.2, 4.4.3, 4.4.4].

## V5 File handling

- Document allowed types, extensions and maximum sizes (including unpacked size) for each upload feature [5.1.1].
- Check size before reading, then check that the content (magic bytes) matches an allowlisted extension [5.2.1, 5.2.2].
- Before decompressing archives (zip, docx, xlsx), check the entry count and the total uncompressed size, and enforce the limit while inflating [5.2.3].
- Generate storage paths and names on the server. Never build a path from a user-supplied file name [5.3.2].
- Never execute or serve uploads from a public, executable location [5.3.1].
- Serve downloads with a server-chosen, RFC 6266-encoded `Content-Disposition`, plus `nosniff` [5.4.1, 5.4.2].
- Scan untrusted files with an antivirus before serving them, or record the accepted risk with an owner [5.4.3].

## V6 Authentication

- Prefer the platform's identity provider. Do not build password storage, MFA or reset flows by hand.
- Password policy: minimum 8 characters (15 recommended), allow at least 64, no composition rules, no truncation or case folding, paste allowed, check against breached and common passwords and the documented context-specific words [6.2.1, 6.2.4, 6.2.5, 6.2.7, 6.2.8, 6.2.9, 6.2.11, 6.2.12].
- Password change requires the current password. No forced periodic rotation [6.2.3, 6.2.10].
- Throttle login, reset, MFA and OTP endpoints in a way that does not let an attacker lock out a known account, and document how [6.1.1, 6.3.1, 6.6.3].
- Require MFA for access at L2, or a documented combination of single-factor mechanisms. Every authentication pathway enforces the same strength [6.3.3, 6.3.4].
- No default, demo or test accounts in production code, migrations or seeds that reach production [6.3.2].
- Password reset never bypasses MFA. No security questions or password hints [6.4.2, 6.4.3].
- One-time codes are generated by a CSPRNG, single use, short-lived and bound to the request that created them [6.5.1, 6.5.3, 6.5.5, 6.6.2].
- Authorization reads roles from server-controlled data, never from claims or metadata the user can edit [8.3.1].

## V7 Session management

- Verify session tokens on the server, using a trusted backend service [7.2.1].
- Issue a new session token on login and re-authentication [7.2.4].
- Enforce the documented inactivity timeout and absolute lifetime [7.1.1, 7.3.1, 7.3.2].
- Logout and expiry end the session on the server. Disabling or deleting an account ends all its sessions [7.4.1, 7.4.2].
- After a password or MFA change, offer to end the other sessions. Admins can end a user's sessions [7.4.3, 7.4.5].
- Require full re-authentication before changing email, password, MFA or other authentication attributes [7.5.1].

## V8 Authorization

- Deny by default. Check permission on every entry point: page, server action, route handler, RPC, background job. A page-level check does not protect the actions it renders [8.2.1, 8.3.1].
- Check access to the specific record (ownership, tenant, scope), not just the function [8.2.2, 8.4.1].
- Restrict which fields each role can read and write. Use per-action allowlisted schemas or column grants, never "save whatever was sent" [8.2.3, 15.3.3].
- Enforce rules at a trusted layer (server or database policies). The database layer should enforce them too when clients can reach it directly [8.3.1].
- Keep the authorization documentation (roles, entry points, field rules) in the same change as the code [8.1.1, 8.1.2].

## V9 Self-contained tokens

- Verify the signature or MAC before reading any claim. Allowlist algorithms, and take keys only from trusted configuration, never from token headers (`jku`, `x5u`, `jwk`) [9.1.1, 9.1.2, 9.1.3].
- Check expiry and not-before, token type and purpose, and audience [9.2.1, 9.2.2, 9.2.3].
- Compare signatures and MACs in constant time (`timingSafeEqual`). This is required at L3 (11.2.4) and cheap enough to do always.

## V10 OAuth and OIDC (when the app is an OAuth client or server)

- Use the authorization code flow with PKCE. No implicit flow or tokens in URL fragments [10.2.1, 10.4.4, 10.4.6].
- Keep tokens server-side (backend-for-frontend) unless the client strictly needs them [10.1.1].
- Validate `state`/PKCE, the ID token `nonce` and `aud`, and use `sub` as the user key [10.2.1, 10.5.1, 10.5.2, 10.5.4].

## V11 Cryptography

- Use maintained platform libraries (`node:crypto`, Web Crypto, the provider's KMS). Never write your own crypto [11.2.1].
- Use authenticated encryption (AES-GCM or ChaCha20-Poly1305). No ECB, and no MD5 or SHA-1 for security purposes [11.3.1, 11.3.2, 11.3.3, 11.4.1].
- Use at least 128-bit security: RSA 3072 or more, ECC 256 or more, symmetric keys of 128 bits or more, HMAC secrets of 32 bytes or more [11.2.3].
- Every token, nonce, code, password or id that must not be guessable comes from a CSPRNG (`crypto.randomUUID`, `randomBytes`, `getRandomValues`), never `Math.random` [11.5.1, 7.2.3].
- Hash passwords only with an approved password hashing function (Argon2id, scrypt, bcrypt, PBKDF2) through the identity provider or a vetted library [11.4.2].
- Keep a crypto inventory and a key lifecycle (owner, rotation, revocation) [11.1.1, 11.1.2].

## V12 Secure communication

- TLS for every external and internal connection. Never disable certificate validation (`rejectUnauthorized: false`, `NODE_TLS_REJECT_UNAUTHORIZED=0`) [12.2.1, 12.3.1, 12.3.2, 12.3.3].
- SMTP and other outbound protocols require TLS, not opportunistic upgrade [12.3.1].

## V13 Configuration

- Read secrets only from the secrets manager or platform environment on the server. Never commit them, never log them, never send them to the browser, and never prefix them as public build variables [13.3.1, 13.3.2].
- Give each consumer its own least-privilege credential. No default credentials, and no shared static secrets for user sessions [13.2.1, 13.2.2, 13.2.3, 7.2.2].
- Machine-to-machine calls (webhooks, cron) use signed, timestamped requests verified in constant time [13.2.1].
- Outbound requests go only to allowlisted hosts [13.2.4, 13.2.5].
- Production builds disable debug features, source control metadata, directory listings, `TRACE`, and unintended docs or monitoring endpoints [13.4.1, 13.4.2, 13.4.3, 13.4.4, 13.4.5].

## V14 Data protection

- Classify the data you add (for example Public, Internal, Confidential, Restricted) and apply that level's rules [14.1.1, 14.1.2].
- No sensitive data in URLs or query strings [14.2.1].
- `Cache-Control: no-store` on responses with sensitive data. Do not cache them in server components [14.2.2, 14.3.2].
- Send sensitive data to third parties (analytics, AI providers, SaaS) only when classified and approved, and send the minimum [14.2.3].
- Do not keep sensitive data in `localStorage`, `sessionStorage` or IndexedDB. Clear client state on logout [14.3.1, 14.3.3].
- Define and implement retention for every new store [14.2.4].

## V15 Secure coding and architecture

- Return only the fields the caller needs. Use explicit column lists, never `select *` for client-facing data [15.3.1].
- Outbound HTTP does not follow redirects unless intended (`redirect: "error"`), and has a timeout [15.3.2, 16.5.2].
- Use strict equality and checked types [15.3.5]. Avoid prototype pollution: no deep merge of untrusted objects, and use `Map`/`Set` or `Object.create(null)` for dynamic keys [15.3.6].
- Handle duplicated parameters deliberately (HTTP parameter pollution) [15.3.7].
- Add dependencies only from trusted registries, pinned in a lockfile with integrity hashes. Fix vulnerable components within the documented time frames, and keep an SBOM [15.1.1, 15.1.2, 15.2.1].
- Ship only what production needs: no test, debug or seed endpoints [15.2.3].
- Document and protect resource-heavy features (timeouts, concurrency limits, size caps) [15.1.3, 15.2.2].

## V16 Security logging and error handling

- Log authentication outcomes, authorization failures, input-validation rejections on security controls, rate-limit refusals and other bypass attempts, with when, where, who and what in UTC [16.2.1, 16.2.2, 16.3.1, 16.3.2, 16.3.3].
- Never log secrets, passwords, tokens, session ids or full sensitive values. Log data according to its classification [16.2.5].
- Encode or strip CR/LF and control characters in logged values [16.4.1].
- Security and audit logs are append-only for the application and shipped to a separate system [16.4.2, 16.4.3].
- Return a generic message (plus a correlation id) to clients for unexpected errors. Never return stack traces, SQL or provider error text [16.5.1].
- Fail closed: an error in a security check denies the action. Never use empty `catch` blocks in security code. Log unexpected errors [16.3.4, 16.5.3].

## V17 WebRTC

- If the change adds WebRTC (TURN, media or signaling servers), read the official V17 chapter before writing code [17.1.1, 17.2.1, 17.3.1].
