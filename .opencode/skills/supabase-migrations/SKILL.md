---
name: Supabase Migrations
description: Safely inspect and change the Supabase schema (migrations, edge functions, RLS) in this repo
---

# Supabase in this repo

## Layout

- `supabase/migrations/YYYYMMDD_snake_name.sql` - additive, one concern per file, dated by authoring day.
- `supabase/functions/` - edge functions (Deno).
- `supabase/config.toml`, `supabase/schema.sql`, `supabase/bootstrap.sql` - reference snapshots.
- The app talks to Supabase only through `VITE_SUPABASE_URL` / `VITE_SUPABASE_ANON_KEY` (`.env`, never edited).
- Linked project ref is in `supabase/.temp/linked-project.json`; it must match `VITE_SUPABASE_URL` in `.env`/`.env.local`.

## Access rules

- The `supabase` MCP server is configured **read-only** (`read_only=true`,
  `features=database,debugging,docs`). Use it for: `list_tables`, `list_migrations`, `execute_sql` (SELECT),
  `get_advisors`, `query_logs`, `generate_typescript_types`, `search_docs`.
- If the `supabase` MCP namespace is absent in the session and there is no `SUPABASE_ACCESS_TOKEN`, you cannot
  read schema/migrations/usage from the dashboard. Live state can still be probed read-only with the anon key from
  `.env`: `GET /auth/v1/health`, `GET /rest/v1/<table>?select=...&limit=1`, `POST /rest/v1/rpc/<fn>`,
  `POST /functions/v1/retail-search` (Node `fetch` is more reliable than Windows PowerShell 5.1 `Invoke-WebRequest`).
- Any schema change (`apply_migration`, `ALTER`, `DROP`, policy changes) requires: (1) a migration file in the
  repo, (2) explicit user approval, (3) the change applied to a non-production project first. Never run
  destructive SQL against production.
- Prefer writing the migration file and letting the user apply it, unless they explicitly ask you to apply it.
- Under a Fair Use Policy restriction the dashboard (incl. SQL Editor) stays available even though all API
  endpoints return 402 — a pending migration can still be applied by the user from the dashboard.

## Interpreting live probe results

- `402` + `exceed_egress_quota` / `overdue_payment`: project/organization restricted under Fair Use Policy, not
  paused (540) and not deleted. Affects REST, Auth and Edge Functions alike. Lifts at the start of the next billing
  cycle, or immediately by upgrading to Pro / disabling spend cap. Check Dashboard -> Organization -> Usage/Billing
  for plan, egress and cycle end. See https://supabase.com/kb/troubleshooting/http-status-codes and
  https://supabase.com/docs/guides/platform/billing-faq#fair-use-policy.
- `401 Secret API key required` from `GET /rest/v1/` (openapi) with the anon key is expected — that endpoint needs
  a secret key; it is not evidence of an outage.
- `540`: Free plan project paused for inactivity — owner must restore it in the dashboard.

## Checklist for a new table or column

1. Migration file with the `CREATE TABLE` / `ALTER TABLE`, indexes, and `ENABLE ROW LEVEL SECURITY`.
2. RLS policies for `select` / `insert` / `update` / `delete` scoped to the caller. Where identity comes from a
   header (`x-user-token`) rather than `auth.uid()`, still do not rely on a broad `SELECT` policy: a table row
   readable by code can be enumerated. One-time codes/tokens should be consumed via `SECURITY DEFINER` RPCs
   (see `link_codes`: `claim_link_code` / `revoke_link_code`), with direct `SELECT/UPDATE/DELETE` revoked.
3. Re-check `get_advisors` for security/performance findings.
4. Regenerate TypeScript types (`generate_typescript_types`) if the app consumes the new shape.
5. Run `npm run type-check` and the relevant vitest suite.

## Pending in the repo

- `supabase/migrations/20261220_link_codes_rls_hardening.sql` (with matching `supabase/bootstrap.sql` and
  `SyncLinkSection.tsx` switches to RPC) closes the `link_codes` enumeration hole. Check whether it has been
  applied before changing anything around link codes or sync pairing.
- `supabase/migrations/20261220_user_kv_delta_sync.sql` adds `public.user_kv_sync(p_token, p_known_version)`
  and is mirrored in `supabase/bootstrap.sql`. Without it `cloud-kv` silently falls back to full `user_kv`
  pulls (the old egress-heavy behavior), so apply it in SQL Editor after the project restriction is lifted or
  any time the dashboard SQL Editor is available.
