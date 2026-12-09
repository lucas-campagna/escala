# Design: Static Work Schedule Frontend

Owner: Specialist
Reviewer: PO (scope and non-goals only)

## Context

- Stack/repo area: existing Apps Script backend in `appscript/`; new static
  Svelte frontend; GitHub Pages; Google Sheets
- Users/reviewers: support users, members, product owner/operator
- Current state: backend and docs exist; frontend does not. This document is a
  proposed architecture, not implementation evidence.

## Goals

- Keep implementation aligned with the AC IDs in `acceptance-criteria.md`.
- Bring boundaries, failure paths, compatibility, and evidence into review
  before coding.
- Support small implementation slices instead of opportunistic adjacent
  refactors.

## Acceptance criteria mapping

- AC-1, AC-2, AC-6: public landing, invitation parsing, and credential states;
  new frontend connection/bootstrap module.
- AC-3, AC-4, AC-5: authenticated reads followed by rotation; new frontend API
  client and existing `appscript/api.gs` rotation route.
- AC-7, AC-8, AC-10: role views and pending request queues; new Svelte views
  plus existing API and Sheets.
- AC-9: server-side owner-scoped mutations; `appscript/api.gs` and request
  identity/storage design.
- AC-11: static build and Pages base-path configuration.
- AC-12: browser-level API integration/CORS evidence.

## Non-goals

- Automatic schedule changes, approval screens, or request status fields.
- Backend time-expiration of access tokens.
- Use of `Membros.Nome Completo`.
- Replacing Apps Script/Sheets or adding a server proxy.

## Decisions

1. **Static browser app.** Build a Svelte single-page experience with Tailwind
   and shadcn-svelte, deployed as static assets on GitHub Pages. Keep backend
   and frontend code separated. The exact build tool is selected before
   scaffolding.
2. **Direct Apps Script API integration.** Centralize URL construction,
   response parsing, and token attachment in one API client. Do not put
   API calls and credential handling in individual view components.
3. **Accepted credential model.** Decode the initial
   `base64url(deployment_id:access_token)` query, remove it from the visible URL,
   and save the pair in localStorage. No token is embedded in the build.
4. **Read before rotate.** Fetch the data needed for the current view, render
   the updated UI, and only then call `recurso=auth, acao=rotate`. After the
   first rotation, repeat after 30 minutes since the last successful rotation,
   again after a successful data GET. Never treat 30 minutes as backend token
   expiry.
5. **Role-specific projection.** Route from the `suporte` value returned by the
   authenticated schedule API: support view gets counts without names; member
   view gets names already stored in `Escala`.
6. **Owner-only pending queues.** Rows present in `Pedidos` and
   `Movimentações` are pending, but users list only their own rows. Manual
   processing produces a result in `Escala`; processed rows leave the pending
   lists. No status column is introduced.
7. **Composite movement references.** Serialize both `Origem` and `Destino` as
   `Tipo:YYYY-MM-DD` strings, preserving the existing sheet headers. Parse the
   date from the final colon so event types containing colons do not shift the
   date portion.
8. **Server-side owner authorization.** Validate the current access token
   against `Membros`, then use that row's `Nome` as the owner identity. Set
   `Pedidos.Requerente` and `Movimentações.Nome` from the authenticated member;
   list, update, and delete only rows whose owner matches. Do not store the
   rotating access token as the request owner. Fail closed on ambiguous names
   or owner matches.

## Constraints

- Keep the five existing sheet names and stated headers unless the PO approves
  a schema change.
- `Pedidos.Recorrência` is canonical; current API also accepts `Recorrencia`.
- The request sheets have no status fields; the pending-queue convention is
  operational.
- `Membros.Nome` is the canonical owner value. For `Pedidos` it binds to
  `Requerente`; for `Movimentações` it binds to `Nome`.
- Current GET calls use `?token=` and expose the raw token in the request URL;
  this risk is accepted for the current architecture.
- Apps Script may report application errors through JSON `status` even when
  HTTP transport status is 200.
- Current API movement schema and CRUD ownership behavior do not yet meet the
  design; they are required backend work.

## Risks and trade-offs

- The PO accepts direct GitHub Pages-to-Apps Script browser calls as an
  assumption. Include a normal browser smoke test; do not add a proxy or
  separate CORS infrastructure.
- localStorage and query credentials are bearer-secret exposure points; keep
  dependencies small and never log token values.
- A lost rotation response is recoverable only during the API's temporary
  retry window; retain the UI data loaded before rotation.
- Existing row-number request addressing may select the wrong request after
  sheet edits or sorting. Re-read the row and verify the owner on every
  mutation; choose a stable request ID if row selection cannot be made safe.
- Duplicate `Membros.Nome` values make name-based ownership ambiguous; fail
  closed and require a stable key if duplicates exist.
- Test parsing and round-tripping of `Tipo:YYYY-MM-DD` movement references.

## Rollout and rollback

- Rollout: the PO has authorized deploying the static site. Validate
  connection, role projection, token rotation, and mutation authorization
  before enabling request mutations.
- Watch: browser GET/POST success, API body errors, rotation retry failures,
  and cross-user mutation-denial tests. Avoid token-bearing logs/analytics.
- Stop/rollback: do not enable request mutations if ownership checks or movement
  reference validation fail. Revert/disable the Pages deployment if the
  connection flow or static build fails.
