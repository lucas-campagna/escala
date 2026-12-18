# Spec: Static Work Schedule Frontend

Owner: Product Owner (Lucas)
Technical owner: Specialist (implementation agent)
Status: Draft for review
Last updated: 2026-12-08

Sections are marked **[PO]** or **[Specialist]**. Acceptance criteria live only
in `acceptance-criteria.md` (AC-1, AC-2, ...).

## Goal [PO]

Build a static, mobile-first Svelte frontend for viewing the schedule and
submitting user-owned requests. The app has a public landing/setup view, a
support view, and a member view. A member may explicitly accept an eligible
same-gender movement request; only that explicit action updates the schedule.

## Primary users [PO]

- Support users identified by `Membros.Suporte = TRUE`
- Members identified by `Membros.Suporte = FALSE`
- Product owner/operator responsible for manual processing in Sheets

## Repo context [Specialist]

- Existing backend files: `appscript/api.gs`, `appscript/gerar.gs`,
  `appscript/eventos.gs`, and `appscript/preencher.gs`.
- Existing API contract: `docs/swagger.yml`.
- Product and architecture notes: `docs/PRD.md` and `docs/diagrams.md`.
- No frontend scaffold or frontend package scripts currently exist.
- The repository is `lucas-campagna/escala`; the planned Pages URL is
  `https://lucas-campagna.github.io/escala/`. Pages deployment is not yet
  configured. The PO authorizes deploying the site after the acceptance and
  release checks pass.

## Requirements

Covered by `acceptance-criteria.md`. Each AC must map to at least one task in
`task.md`.

## Non-goals [PO]

- Automatically converting a `Pedido` into a schedule change.
- Automatically accepting a movement request without the receiving member's
  consent, a separate rejection action, or request-status columns.
- Backend token expiration based on time.
- Using or resolving `Membros.Nome Completo`.
- Replacing Apps Script/Sheets with a server, database, OAuth provider, or
  proxy.
- Hiding API permissions in frontend-only route or button logic.

## Constraints

### Business constraints [PO]

- Keep all API and sheet field names in Portuguese as currently defined.
- `Pedidos.Recorrência` is canonical; accept the API's existing unaccented
  `Recorrencia` alias where needed. `Eventos Padrões.Ocorrência` is a separate
  existing field.
- `Escala` entries are identified by the composite key (`Tipo`, `Data`).
- `Origem` and `Destino` each carry both `Tipo` and `Data`.
- Users see their own requests. A member may additionally see only incoming
  `Movimentações` that match their schedule and pass server-side eligibility
  checks. The current access token resolves the authenticated member; their
  `Nome` is the canonical owner value, bound to `Pedidos.Requerente` and
  `Movimentações.Nome`.
- All rows in the two request sheets are pending. An explicitly accepted
  movement swaps the compatible assignments in `Escala` and removes that
  request and its same-origin alternatives. Ignoring it leaves it pending;
  other unaccepted requests may still be processed by the operator.
- A matching destination is the exact (`Tipo`, `Data`) schedule entry. The
  receiving member must have no assignment on the source date, the requester
  must have no assignment on the destination date, and both members' sexes
  must match the gender group of their assigned slots.
- Support sees schedule type/date/count without names. Members see the schedule
  names from `Escala`.
- Rotation cadence is 30 minutes on the frontend only. After the interval is
  due, load and render data first, then rotate. Backend tokens do not expire
  merely due to age.

### Technical constraints [Specialist]

- Frontend is static on GitHub Pages; no server-side secret storage is
  available.
- The invitation is `?token=<base64url(deployment_id:access_token)>`. Base64
  does not encrypt the token. JavaScript removes the query after reading it,
  but cannot undo its initial transmission.
- Store `deployment_id`, `access_token`, and `access_token_rotated_at` together
  in localStorage. This is an accepted product risk.
- Existing GET APIs send the raw access token in `?token=`. Rotation uses
  `POST {"recurso":"auth","acao":"rotate","token":"..."}`. Save the returned
  token after the POST succeeds.
- Apps Script returns application status in JSON; frontend checks `ok` and
  `status`.
- Existing `api.gs` rotation changes the `Membros.Access Token` value and has a
  five-minute, rotate-only retry path for the previous token. The 30-minute
  interval is not enforced by the backend.
- Movement handlers use the canonical `Tipo:YYYY-MM-DD` composite string for
  `Origem` and `Destino`.
- The matching GET is scoped to the authenticated member. Acceptance must
  re-read and compare the displayed request fields, then revalidate schedule,
  date, and gender eligibility under the request mutation lock.
- Authenticate the current token against `Membros`, then derive owner identity
  from that member's `Nome`. Set `Requerente`/`Nome` server-side and scope
  request reads and mutations to that owner; do not persist a rotating access
  token as a request's owner.
- The PO accepts direct GitHub Pages-to-Apps Script browser calls as an
  integration assumption. No proxy or CORS infrastructure change is planned;
  include the calls in the normal browser smoke test.

## Risks

### Product risks [PO]

- Users may mistake a submitted request for a completed schedule change; the UI
  must explain that only explicit acceptance applies it.
- The public invite URL and browser storage expose bearer credentials to anyone
  who obtains the link or can run script on the app origin; this risk is
  accepted.

### Technical risks [Specialist]

- Direct browser CORS is an accepted assumption, not a separate investigation.
  If the normal Pages-origin smoke test cannot read API JSON, direct integration
  is blocked and work must stop for a product/technical decision.
- A failed response after token rotation can leave the browser holding the
  previous token; retry behavior depends on the temporary Apps Script cache.
- Without stable request identity, row-based actions can target a different
  request after sheet edits or sorting; acceptance echoes the displayed request
  fields and fails closed if the row has changed.
- If `Membros.Nome` is duplicated, owner checks using `Requerente`/`Nome` are
  ambiguous; the API must fail closed rather than authorize an uncertain row.
- Movement references can be ambiguous or invalid unless the backend validates
  the source assignment and both parts of the destination key.

## AI coding guardrails [Specialist]

- Implement only the scope listed in this spec.
- Map each code change to an AC ID or evidence item.
- Do not refactor unrelated modules unless the spec is updated first.
- Do not change the stated token order: successful data GET and UI update come
  before rotation.
- Do not add a backend age-based token expiry.
- Do not use `Nome Completo`.
- Do not apply a movement until a matching member explicitly accepts it.
- Do not add a separate reject action or request-status fields.

## Open questions

- [Specialist] Propose a safe request selector for update/delete; if sheet row
  numbers remain in use, re-read the row and verify its owner before mutation.
  Request IDs or sheet-header changes require PO approval.
- [Specialist] Select the simplest static Svelte build tool and configure the
  GitHub Pages base path.

## Inputs still missing

- [Specialist] Request selector strategy, static build tool, and exact test
  commands.
