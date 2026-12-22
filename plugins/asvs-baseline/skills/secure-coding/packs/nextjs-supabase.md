# Pack: Next.js (App Router, 16+) + Supabase + Zod + TypeScript

Concrete patterns for the core rules in `rules/core.md`. Patterns come from two production ASVS 5.0 L2 remediations and are checked against the official Next.js docs (`node_modules/next/dist/docs/`), the Supabase docs and the OWASP cheat sheets. Read the installed Next.js docs before relying on an API: versions change.

## 1. Server Actions and route handlers are public HTTP endpoints

Each Server Action and route handler starts the same way, in this order: authenticate, authorize, validate, rate-limit, then do the work [8.2.1, 8.3.1, 2.2.1, 2.4.1].

```ts
"use server";
export async function updateItem(formData: FormData) {
  const user = await requireUser();                       // verified on the server (see §4)
  await requirePermission(user, "items.write");           // logs authz_denied on failure (§8)
  const input = UpdateItem.safeParse(Object.fromEntries(formData));
  if (!input.success) return { error: "Invalid input" };  // field names only in logs
  await enforceLimit("items.write", user.id);
  // the update targets explicit columns; RLS re-checks ownership
}
const UpdateItem = z.strictObject({
  id: z.uuid(),
  title: z.string().trim().min(1).max(200),
  status: z.enum(["draft", "published"]),
});
```

- A page-level auth check does not protect the actions it renders. Re-verify inside every action, as the Next.js data-security guide says [8.3.1].
- Use `z.strictObject` / `.strict()` and per-action schemas. Never spread `formData` or request JSON into `.insert()`/`.update()` [15.3.3, 8.2.3].
- Bound every field: `.max()` on strings (including search terms), `.int().min().max()` on numbers, `z.enum` for closed sets, `z.uuid()` for ids. Sort columns and page sizes come from allowlists [2.2.1].
- CSRF for Server Actions: Next.js rejects an action whose `Origin` host differs from the app host. It only warns, without rejecting, when `Origin` is missing. Keep `serverActions.allowedOrigins` empty unless a reviewed proxy needs it [3.5.1].
- Route handlers that change state must check `Origin` (or `Sec-Fetch-Site: same-origin`) and require `Content-Type: application/json`, so a cross-site form cannot reach them without a preflight. Webhooks and cron use a timestamped HMAC instead (§6) [3.5.1, 3.5.2, 13.2.1].
- GET handlers and page renders never change state [3.5.3].
- Set an explicit `Content-Type` with charset on every route handler response, error responses included [4.1.1].
- Body limits: `serverActions.bodySizeLimit` (default 1 MB) for Server Actions and, when `proxy.ts` exists, `experimental.proxyClientMaxBodySize` (default 10 MB; a larger body is only buffered up to the limit, with a logged warning). Set both slightly above the feature's own cap, so your validation, not truncation, produces the error [5.2.1].

## 2. Proxy, headers and CSP

- `proxy.ts` (formerly `middleware.ts`) must be at the same level as `app/`, that is in `src/` when the app lives in `src/app`. A misplaced proxy is silently not built: check that the build output lists it.
- The proxy is a first filter, never the only authorization layer [8.3.1].
- Per-request nonce CSP in the proxy, as in the Next.js CSP guide. Nonces only work on dynamically rendered pages, so make pages that need them dynamic (for example `await connection()` in the root layout) [3.4.3]:

```ts
const nonce = Buffer.from(crypto.randomUUID()).toString("base64");
const csp = [
  "default-src 'self'",
  `script-src 'self' 'nonce-${nonce}' 'strict-dynamic'${isDev ? " 'unsafe-eval'" : ""}`,
  "style-src 'self' 'unsafe-inline'",           // tighten to a nonce when the UI allows it
  "img-src 'self' blob: data:",
  `connect-src 'self' ${supabaseOrigin}`,
  "object-src 'none'", "base-uri 'none'", "form-action 'self'", "frame-ancestors 'none'",
].join("; ");
// set x-nonce and Content-Security-Policy on the request headers, and the CSP on the response
```

- Static headers for every route in `next.config.ts` `headers()`, plus `poweredByHeader: false` [3.4.1, 3.4.4, 3.4.5, 3.4.6, 13.4.2]:
  - `Strict-Transport-Security: max-age=63072000; includeSubDomains`
  - `X-Content-Type-Options: nosniff`
  - `Referrer-Policy: strict-origin-when-cross-origin`
  - `X-Frame-Options: DENY`
  - `Permissions-Policy`
- Ship a new CSP as Report-Only first, then enforce it. Never leave production on Report-Only.
- HTTPS: user-facing GET pages may redirect with 308. `/api/*`, webhooks and POST over HTTP get 403. Build absolute URLs from a configured site URL, never from the `Host` or `X-Forwarded-Host` header [4.1.2, 4.1.3].
- Client IP: with one trusted proxy that appends to `X-Forwarded-For`, use the last hop. Never use `split(",")[0]`. Ignore `X-Real-IP` unless your proxy sets it [4.1.3, 15.3.4].

## 3. Redirects and links

One helper validates every redirect target (`next`, `redirectTo`, `returnTo`) and every href that comes from data [3.7.2, 1.2.2]:

```ts
const CHECK = "http://internal.invalid";
export function safeInternalPath(p: unknown): string | null {
  if (typeof p !== "string" || !p.startsWith("/") || p.startsWith("//")) return null;
  if (/[\\\u0000-\u001f\u007f]/.test(p)) return null;          // blocks "/\evil.com" and "/\t/evil.com"
  try { if (new URL(p, CHECK).origin !== CHECK) return null; } catch { return null; }
  return p;
}
```

The Semgrep rule `nextjs-open-redirect` flags redirects built from request input that skip a `safe*`/`sanitize*`/`allowlist*` helper.

## 4. Supabase clients, keys and sessions

- Server code (proxy, pages, actions, route handlers) protects data with `supabase.auth.getClaims()`, which Supabase recommends: it verifies the JWT locally with asymmetric signing keys and calls Auth otherwise. Use `getUser()` when you need the fresh user record. Never trust `getSession()` on the server, because it returns unverified cookie data [7.2.1, 9.1.1].
- Roles and permissions come from a server-controlled table or `app_metadata`. Never use `user_metadata`, which the user can edit [8.3.1].
- The service-role (secret) key bypasses RLS:
  - Only `import "server-only"` modules may create that client.
  - Keep an allowlist of the files that may use it, enforced by ESLint `no-restricted-imports` and a CI test.
  - Never use it to render a regular user's page or to make a user's own update; use a narrow RPC or a column grant instead [8.3.1, 13.2.2, 13.3.2].
  - The Semgrep rules `service-role-outside-server-only` and `secret-env-in-client-code` flag the obvious cases.
- Only `NEXT_PUBLIC_*` values may reach the browser, and no secret may carry that prefix (Semgrep: `next-public-secret-env`). Add a CI canary: build with fake secret values such as `ci-canary-*` and fail if they appear in `.next/` [13.3.1].
- Session cookies set through `@supabase/ssr`, using one shared options object: `__Host-` name (`cookieOptions.name`), `path: "/"`, no `domain`, `secure` in production, `sameSite: "lax"`, `httpOnly: true` [3.3.1, 3.3.3, 3.3.4].
- Email links use the PKCE/`token_hash` flow, redeemed on the server with `verifyOtp`. Never use the implicit flow, which puts `#access_token` in the URL and in browser storage [14.3.3, 10.4.4].
- Keep the access-token lifetime short and make RLS check that the session is live (§5), so logout and deactivation take effect immediately [7.4.1, 7.4.2].
- Do not rely on Supabase Auth alone to reject a TOTP code that was already accepted: an upstream bug report about reuse inside the same time step is still open (supabase/auth#2882). Record accepted codes per factor and time step, and reject repeats [6.5.1].
- Forward the real client IP to Supabase Auth, or throttle login, reset and MFA in the app before calling it. Otherwise Auth's per-IP limits count your server [6.3.1].

## 5. Database: RLS, grants and functions

RLS is the real boundary, because the browser can call PostgREST directly with the publishable key.

- Enable RLS on every table in exposed schemas. Grant nothing to `anon` that the feature does not need. Revoke `TRUNCATE, REFERENCES, TRIGGER` from API roles [8.2.1, 8.3.1].
- One `private` helper decides whether a session is trusted: active profile, no pending forced password change, `aal2` when MFA is required, and a `session_id` that still exists in `auth.sessions` and is before `not_after`. Every policy calls it, wrapped in `(select …)` so it is evaluated once per statement [6.3.3, 7.4.1, 8.2.1]:

```sql
create or replace function private.session_is_trusted() returns boolean
language sql stable security definer set search_path = '' as $$
  select exists (select 1 from public.profiles p
                 where p.user_id = (select auth.uid()) and p.is_active
                   and (not p.mfa_required or (select auth.jwt() ->> 'aal') = 'aal2'))
     and exists (select 1 from auth.sessions s
                 where s.id = nullif((select auth.jwt() ->> 'session_id'), '')::uuid
                   and s.user_id = (select auth.uid())
                   and (s.not_after is null or s.not_after > now()));
$$;
revoke all on function private.session_is_trusted() from public, anon;
create policy items_select on public.items for select to authenticated
  using ((select private.session_is_trusted()) and owner_id = (select auth.uid()));
```

- Field-level write control uses column grants, so new columns are protected by default [8.2.3, 15.3.3]:
  ```sql
  revoke insert, update on public.profiles from authenticated, anon;
  grant update (full_name, updated_at) on public.profiles to authenticated;
  ```
- Field-level read control uses `revoke select (col)` plus a gated RPC. Check secondary channels (audit metadata, views) for copies of the protected values [8.2.3, 15.3.1].
- Never resolve a tenant or role in RLS from a column the user can write [8.4.1].
- Views use `with (security_invoker = true)`, otherwise they run as their owner and bypass RLS [8.2.2].
- `security definer` functions:
  - `set search_path = ''` and schema-qualified names.
  - Permission check as the first statement (`raise ... using errcode = '42501'`).
  - Input bounds checked, and only the needed columns returned.
  - Actor id taken from `auth.uid()`, never from a parameter.
  - `revoke all ... from public, anon`, then grant `execute` only to the roles that need it.
  - Prefer a `private` schema function with a thin `security invoker` wrapper in `public` [8.2.1, 13.2.2].
- Never expose a dynamic-SQL (`execute format(...)`) function to API roles. Inside functions, use `format('%I', ...)` with identifier allowlists [1.2.4].
- PostgREST `.or()`/`.filter()` strings: build them through one helper that double-quotes values and escapes `\` and `"`. Column names come from constants, never from input [1.2.4]:
  ```ts
  const quote = (v: string) => `"${v.replace(/[\\"]/g, (c) => `\\${c}`)}"`;
  const escapeLike = (v: string) => v.replace(/[\\%_]/g, (c) => `\\${c}`);
  export const ilikeAny = (cols: readonly string[], term: string) =>
    cols.map((c) => `${c}.ilike.${quote(`%${escapeLike(term)}%`)}`).join(",");
  ```
- Enforce state machines with a `before update` trigger. Services use compare-and-set (`.eq("status", expected)`) and treat 0 rows as a conflict [2.3.1, 2.3.4].
- Multi-row writes go in one RPC (one transaction), with `pg_advisory_xact_lock` when the operation needs serializing [2.3.3].
- No users, passwords or demo accounts in migrations. Seeds that create users stay out of production [6.3.2].
- Every security migration ships SQL tests: AAL1 vs AAL2, inactive user, revoked session, other tenant, service role [8.2.1].

## 6. Machine-to-machine, outbound calls and rate limits

- Webhooks and cron use `HMAC-SHA256(secret, "<timestamp>.<rawBody>")` with a 300 s window, a secret of at least 32 bytes, and `timingSafeEqual` on equal-length buffers. A failure is logged as a bypass attempt. Never compare a static bearer with `===` [13.2.1, 16.3.3].
- Outbound host allowlist, `https:` only and no userinfo. Every server `fetch`/SDK call uses `redirect: "error"` and `AbortSignal.timeout(...)`. Pin SDK `baseURL` in production [13.2.4, 15.3.2, 16.5.2].
- Rate limits live in a store shared by all instances (Postgres function or Redis), never an in-process `Map`:
  - Hash the keys.
  - Check all rules before counting any.
  - Return 429 with `Retry-After` from routes and a generic error from actions.
  - Log refusals [2.4.1, 6.3.1].
- Auth throttling: progressive per account+IP, loose per account across IPs (never lock an account for more than an hour), plus per IP [6.3.1, 6.1.1].

## 7. Uploads, downloads and Storage

- Order of checks [5.2.1, 5.2.2, 5.2.3]:
  1. Extension allowlist.
  2. Size cap.
  3. Magic bytes match the extension.
  4. Archive limits, read from the zip central directory and enforced again while inflating with `maxOutputLength`.
  5. Parser limits (rows, cells).
  6. Rate limit.
  7. Store or parse.
- Spreadsheet parsing: values only, no formulas or HTML, row cap passed to the parser (for example SheetJS `sheetRows`). Keep the parser patched (OSV) [1.5.2, 15.2.1].
- Storage: private buckets only, with `storage.objects` RLS policies per bucket. Paths follow `<ownerId>/<randomUUID>-<sanitizedName>`. Use the user's session client [5.3.1, 5.3.2, 13.2.2].
- Pass `cacheControl` explicitly on `upload()` for sensitive files, because the client default allows caching [14.2.2].
- Sensitive downloads: authorize in the server, then stream from a same-origin route with these headers [5.4.1, 5.4.2, 14.2.2, 14.3.2]:
  - `Content-Disposition: attachment; filename="<ascii>"; filename*=UTF-8''<encoded>`
  - `X-Content-Type-Options: nosniff`
  - `Content-Security-Policy: sandbox`
  - `Cache-Control: private, no-store`

  Avoid handing out long-lived signed URLs.
- No user-supplied SVG served inline [1.3.4].

## 8. Errors and logging

- One structured security logger:
  - JSON line with ISO UTC timestamp and `event` from a closed union (`login_failed`, `mfa_failed`, `authz_denied`, `input_rejected`, `rate_limited`, `bypass_attempt`, `token_rejected`).
  - Actor, target, trusted IP and User-Agent.
  - Drops keys matching `/password|token|secret|key|cookie|authorization/i`.
  - Strips CR/LF and truncates values [16.2.1, 16.2.5, 16.3.1, 16.3.2, 16.3.3, 16.4.1].
- Every guard logs before it redirects or returns 403. No bare `redirect("/forbidden")` [16.3.2].
- Errors:
  - Expected, user-facing errors use a dedicated class.
  - Everything else goes to the client as a generic text with a short correlation id, and to the logs in full.
  - `error.tsx` and `global-error.tsx` never render `error.message` in production.
  - Never return Supabase or provider error text [16.5.1].
- Check `{ error }` on every Supabase write, especially audit inserts. Never use empty `catch {}` [16.3.4, 16.5.3].
- Audit table:
  - Append-only: no insert, update or delete policies for API roles.
  - A single `security definer` write RPC validates the event.
  - Only a retention job deletes rows.
  - Ship to a separate log system [16.4.2, 16.4.3].

## 9. Data protection

- No PII or secrets in URLs. Admin search by email goes through a POST action, not `?q=` [14.2.1].
- `Cache-Control: private, no-store` on authenticated responses with sensitive data, exports and streams [14.2.2, 14.3.2].
- Browser storage keeps UI hints only. Sign-out clears client caches (`Clear-Site-Data` on the logout response where possible) [14.3.1, 14.3.3].
- Select explicit columns, never `select("*")` for client-facing data [15.3.1].

## 10. Supply chain and CI (per repository)

- Call the baseline's reusable workflow (Semgrep, gitleaks, OSV-Scanner). Also run `npm audit --omit=dev --audit-level=high` [15.2.1].
- Produce a CycloneDX SBOM per release [15.1.2].
- Lockfile `resolved` URLs only from approved registries, plus a check in CI [15.1.2].
- Patch time frames, documented: critical 14 days, high 45, medium 90, low 180 [15.1.1, 15.2.1].
- Architecture tests worth having:
  - Every `POST` route calls the mutation guard.
  - No `GET` handler writes.
  - Client components never import server-only modules.
  - `error.tsx` never renders `error.message`.
