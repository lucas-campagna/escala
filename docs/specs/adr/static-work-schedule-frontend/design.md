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
- AC-7, AC-8, AC-10, AC-13: role views, owner-scoped queues, and member-specific
  matching requests; Svelte views, store/API client, and Apps Script.
- AC-9, AC-14: server-side owner authorization and explicit compatible-swap
  acceptance; `appscript/api.gs` and request identity validation.
- AC-11: static build and Pages base-path configuration.
- AC-12: browser-level API integration/CORS evidence.

## Non-goals

- Automatic schedule changes without an explicit member acceptance, a separate
  rejection action, or request status fields.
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
6. **Member-specific incoming matches.** Members list their own movement
   requests and may see only incoming requests that match an exact destination
   schedule entry, do not double-schedule the recipient on the source date or
   the requester on the destination date, and preserve same-gender slot groups.
   Ignoring a request has no effect; it remains pending.
7. **Composite movement references.** Serialize both `Origem` and `Destino` as
   `Tipo:YYYY-MM-DD` strings, preserving the existing sheet headers. Parse the
   date from the final colon so event types containing colons do not shift the
   date portion.
8. **Server-side owner authorization.** Validate the current access token
   against `Membros`, then use that row's `Nome` as the owner identity. Set
   `Pedidos.Requerente` and `Movimentações.Nome` from the authenticated member;
   list, update, and delete only rows whose owner matches. The dedicated
   matching list returns only eligible incoming movements; its acceptance
   action is authorized by fresh schedule and gender checks. Do not store the
   rotating access token as the request owner. Fail closed on ambiguous names
   or owner matches.
9. **Explicit member acceptance.** Under the Apps Script mutation lock, re-read
   the request and verify its displayed identity, current assignments, source
   date availability, and gender compatibility. Swap the two occupied slots in
   `Escala`, then remove the accepted request and the requester's other
   destinations for that origin.

## Constraints

- Keep the five existing sheet names and stated headers unless the PO approves
  a schema change.
- `Pedidos.Recorrência` is canonical; current API also accepts `Recorrencia`.
- The request sheets have no status fields; a row is pending until it is
  canceled, explicitly accepted, or processed by an operator.
- `Membros.Nome` is the canonical owner value. For `Pedidos` it binds to
  `Requerente`; for `Movimentações` it binds to `Nome`.
- Current GET calls use `?token=` and expose the raw token in the request URL;
  this risk is accepted for the current architecture.
- Apps Script may report application errors through JSON `status` even when
  HTTP transport status is 200.
- Sheet row numbers are not stable identifiers. Acceptance echoes the request's
  displayed owner/origin/destination and fails closed if the row has changed;
  the backend still performs all authorization and eligibility checks.

## Risks and trade-offs

- The PO accepts direct GitHub Pages-to-Apps Script browser calls as an
  assumption. Include a normal browser smoke test; do not add a proxy or
  separate CORS infrastructure.
- localStorage and query credentials are bearer-secret exposure points; keep
  dependencies small and never log token values.
- A lost rotation response is recoverable only during the API's temporary
  retry window; retain the UI data loaded before rotation.
- Existing row-number request addressing may select the wrong request after
  sheet edits or sorting. Re-read the row and compare the displayed request
  fields on acceptance; choose a stable request ID if row selection cannot be
  made safe.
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
