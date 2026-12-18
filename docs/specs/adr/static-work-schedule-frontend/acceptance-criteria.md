# Acceptance Criteria: Static Work Schedule Frontend

Owner: Product Owner (Lucas)
Source of truth: this file. Other files reference these IDs and must not restate
the criteria.

## Criteria from this request

- **AC-1 — Public landing:** Given no usable invitation or saved credential
  pair, when a user opens the app, then they see setup/connect instructions and
  the contact address `lucasprett129@gmail.com`.
- **AC-2 — Invitation handling:** Given an invitation URL containing
  `?token=<base64url(deployment_id:access_token)>`, when the app loads, then it
  decodes the pair, removes the query parameter with `history.replaceState`,
  and saves both values in `localStorage`. The app does not log the decoded
  token or put it in analytics/error reports.
- **AC-3 — Load before rotation:** Given a valid invitation or saved pair, when
  the app starts, then it performs the authenticated data GET, updates/renders
  the correct view, and only afterward calls the token-rotation POST. If the
  GET fails, it does not rotate the token.
- **AC-4 — Client rotation cadence:** Given at least 30 minutes have elapsed
  since `access_token_rotated_at`, when a subsequent authenticated data GET
  succeeds, then the app updates the UI first and rotates afterward. Apps
  Script does not expire tokens by age; a saved token remains usable until
  rotated/replaced or revoked.
- **AC-5 — Rotation persistence and retry:** Given rotation succeeds, when the
  API returns a replacement token, then the app replaces the local token and
  updates `access_token_rotated_at`. A retry after an uncertain rotation
  response can retrieve the current token within the API's retry window.
- **AC-6 — Credential failures:** Given an incomplete pair or a definitive
  invalid/revoked credential, when the app validates it, then it clears the
  saved connection and returns to the landing page. Given a network, CORS, or
  temporary API failure, it preserves credentials and offers retry.
- **AC-7 — Support view:** Given an authenticated member with `Suporte = TRUE`,
  when the schedule loads, then the app shows event type, date, and
  `quantidade_nomes` without member names. The user sees only their own `Pedido`
  requests and can create, edit, and delete them using `Data`, `Requerente`,
  `Evento`, `Recorrência`, and `Tamanho`. Apps Script derives `Requerente` from
  the authenticated member's `Membros.Nome`.
- **AC-8 — Member view and movement references:** Given an authenticated member
  with `Suporte = FALSE`, when the schedule loads, then the app shows names
  already present in `Escala` and does not use `Membros.Nome Completo`. A
  movement request identifies both `Origem` and `Destino` with the canonical
  `Tipo:YYYY-MM-DD` format. The user sees their own movement requests and only
  the eligible incoming requests defined in AC-13. Apps Script derives
  `Movimentações.Nome` from the authenticated member's `Membros.Nome`.
- **AC-9 — Request ownership:** Given a user attempts to edit or delete a
  request created by another user, when the Apps Script API handles the
  request, then the operation is denied server-side. Ownership is resolved by
  validating the current access token against `Membros` and matching that
  member's `Nome` to `Pedidos.Requerente` or `Movimentações.Nome`; the rotating
  token itself is not stored as the owner. A member may accept another user's
  movement only through the dedicated, server-validated matching action. The
  frontend is not the authorization boundary.
- **AC-10 — Pending queues:** Given a row exists in `Pedidos` or
  `Movimentações`, when the app lists requests, then it presents only that
  authenticated member's own rows as pending, except that eligible incoming
  movement requests may be shown to their matching recipients. An explicitly
  accepted movement is applied to `Escala` and removed from the pending queue;
  ignored or unaccepted requests remain pending for other processing. No status
  column is introduced for this workflow.
- **AC-11 — Static mobile experience:** Given the app is built for GitHub Pages,
  when opened at `https://lucas-campagna.github.io/escala/` on a phone or
  desktop, then its static assets load under the repository base path, layouts
  adapt to the viewport, and status is conveyed with text as well as color.
- **AC-12 — API contract and browser proof:** Given the frontend connects to
  Apps Script, when the standard browser smoke test runs from the GitHub Pages
  origin, then direct GET/POST responses are readable and the UI interprets the
  JSON `ok` and `status` fields rather than relying only on transport-level
  HTTP status. CORS is an accepted integration assumption; no proxy or separate
  CORS investigation is added.
- **AC-13 — Member request views and matching:** Given an authenticated
  schedule member, when they open the member view, then they can switch between
  all scheduled days, their own swap requests, and incoming matching requests.
  An incoming request is returned only when its exact destination (`Tipo`,
  `Data`) matches one of the member's assignments, the member has no assignment
  on the request's source date, the requester has no assignment on the
  destination date, and requester/recipient sex matches the gender group of
  both occupied slots. Other members' unrelated requests are not exposed.
  Ignoring an ask makes no change to it.
- **AC-14 — Explicit member acceptance:** Given an eligible incoming request,
  when the matching member confirms acceptance, then Apps Script rechecks the
  request and eligibility under the mutation lock, swaps the two members in
  their current compatible source/destination slots, and removes the accepted
  request plus the requester's other destination options for the same origin.
  A stale, cross-gender, or double-scheduling request fails without changing
  `Escala`.

## Generic review prompts

_Keep only prompts that apply during implementation._

- Failure path: Given a GET, rotation, or mutation fails, when the user retries,
  then the app avoids duplicate writes and preserves successfully loaded data.
- Boundary path: Given duplicate names, stale row references, concurrent
  rotations, or malformed composite schedule references exist, when the API
  handles them, then it fails safely and returns a recoverable error.

## Review questions

- PO: Can QA write a test for every AC without interviewing the author?
- PO: Can reviewers reject implementation work that exceeds the scope?
- PO: Is there a clear stop signal if rollout fails?
