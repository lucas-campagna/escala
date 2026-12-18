# Work Schedule App — Product Requirements

**Status:** Draft
**Last updated:** 2026-12-08

## 1. Product summary

A small, mobile-first web app for viewing a work schedule and submitting event or
schedule-movement requests. The frontend is a static site hosted on GitHub Pages.
Google Apps Script and Google Sheets remain the backend and data store.

The app has three user-facing views:

1. Public welcome/setup page
2. Support-user schedule and event-request page
3. Member schedule and movement-request page

Converting a `Pedido` into an `Escala` entry is a manual backend/operations
process. The frontend does not perform that conversion.

## 2. Goals and out of scope

### Goals

- Make the schedule readable and usable on a phone.
- Show support users schedule dates and the number of assigned members without
  exposing member names.
- Show members the schedule with names and let them submit a movement request.
- Let members view requests that match their schedule and explicitly accept a
  compatible same-gender swap.
- Let support users submit event requests using the `Pedidos` data contract.
- Connect to the user's own Apps Script deployment using their deployment ID and
  access token.

### Out of scope

- Automatically accepting a movement request or changing `Escala` when a
  request is submitted. An explicit acceptance by a compatible member applies
  that swap.
- Automatically turning a `Pedido` into a scheduled event.
- Replacing Google Apps Script or Google Sheets as the backend.

## 3. Technology and hosting

- **Frontend:** Svelte, Tailwind CSS, and shadcn-svelte.
- **Hosting:** Static build on GitHub Pages; no frontend server or server-side
  secret storage.
- **Design:** Mobile-first, responsive cards/lists, accessible forms and
  controls.
- Static build configuration must work when hosted under a GitHub repository
  path, not only at a domain root.

## 4. Users and permissions

The backend identifies the user from the `Access Token` in `Membros`. The
`Suporte` value determines which schedule representation the user receives:

| User | Schedule view | App actions |
|---|---|---|
| `Suporte = TRUE` | Event type, date, and assigned-member count; no names | Create, edit, or delete their own `Pedido` requests |
| `Suporte = FALSE` | Event type, date, and member names | Create/cancel their own `Movimentação` requests; view matching requests and explicitly accept a compatible swap |

The app routes to a view based on the authenticated profile/API response, not on
credentials decoded from the invitation link alone. Hiding UI controls is not
authorization: the Apps Script API must enforce role and record-ownership rules.

## 5. Connection and credential flow

### Invitation URL

Each user receives an individual URL in this form:

```text
https://<github-pages-app>/?token=<base64url(deployment_id:access_token)>
```

The app will:

1. Read and decode the `token` query parameter as the deployment ID and initial
   access token.
2. Immediately remove that query parameter from the visible URL using
   `history.replaceState`.
3. Save the pair in `localStorage`.
4. Use the deployment ID to build the Apps Script URL and the access token to
   authenticate API requests.
5. Perform the authenticated GET that loads the user's data and render the
   correct view.
6. Only after the GET succeeds and the UI is updated, rotate the token and
   replace the saved access token.

The invitation parameter is URL-encoded (prefer URL-safe Base64 when generating
links). The app must never log the decoded token or include it in analytics or
error reports.

### Accepted credential-storage risk

The product accepts persistent storage of `deployment_id` and `access_token` in
`localStorage`, and accepts passing the access token in API `?token=` query
parameters where required by the current API.

The app must not imply these are protected secrets:

- Base64 is encoding, not encryption.
- Removing the query parameter from the address bar does not undo its initial
  transmission to GitHub Pages or remove copies already made by email,
  browser-sync, extensions, or other systems.
- `localStorage` is accessible to JavaScript running on this origin.
- API GET URLs containing `?token=` may be visible in request tooling or logs.

Keep the frontend dependency surface small, avoid third-party analytics/session
replay, render API data as text (not injected HTML), and provide a clear
disconnect/logout action.

### Local storage and connection states

Store both values together under a namespaced versioned key, for example:

```json
{
  "deployment_id": "...",
  "access_token": "...",
  "access_token_rotated_at": "..."
}
```

Behavior:

- No invitation and no saved pair: show the public welcome/setup page.
- Incomplete or malformed pair: clear the incomplete connection and show the
  welcome/setup page.
- Definitively invalid/revoked token: clear the saved connection and show the
  welcome/setup page.
- Network, CORS, or temporary API failure: keep the saved pair and show a
  retryable error; do not treat an outage as a bad token.
- Logout/disconnect clears local storage. This is local logout only; server-side
  revocation requires changing/disabling the token in `Membros`.

The deployment ID identifies an API deployment; the access token authenticates
one member. Do not reuse a token with a different deployment ID.

## 6. Access-token rotation

The frontend uses a **30-minute rotation interval**. This is a client-side
cadence, not a token expiry: Apps Script does not expire a token based on age.
A token remains valid at the backend until it is rotated/replaced or explicitly
revoked.

The Apps Script API exposes this POST operation:

```json
{
  "recurso": "auth",
  "acao": "rotate",
  "token": "<current access token>"
}
```

On success, the response contains a replacement `access_token` and a `rotated`
boolean. Save the replacement and the local rotation timestamp.

- On the first use of an invitation, perform the authenticated GET needed to
  load and render the user's data first. Only after that GET succeeds and the UI
  is updated should the app call the rotation endpoint.
- On later visits, use the currently saved token to GET data and update the UI
  first. If at least 30 minutes have passed since the previous successful
  rotation, rotate afterward.
- Never rotate/revoke the current token before the GET that refreshes the UI.
- After successful rotation, replace the saved token and update
  `access_token_rotated_at`. If the GET fails, do not rotate.
- The previous token stops working for normal API resources immediately after
  replacement. For up to five minutes, it can only retry rotation and retrieve
  the current token; it cannot read or modify schedule/request data.
- The retry mapping uses Apps Script cache and is best-effort. If it is evicted
  early or expires, an administrator may need to issue a new token.
- If rotation fails after the data is rendered, keep the current UI visible and
  retry rotation with the same token; do not discard successfully loaded data.

The backend does not enforce the 30-minute interval. If the app is closed longer
than 30 minutes, its saved token remains valid; on the next visit, the app still
loads and renders data first, then rotates.

Rotation limits how long an exposed replaced token remains useful; it does not
stop someone holding the current token from using it or rotating it first. It
also does not remove exposure from GET requests that still use `?token=`.

## 7. User-facing views

### 7.1 Welcome/setup page

- Explain that users need an Apps Script deployment and an access token.
- Explain how to connect to an existing backend or request setup instructions.
- Show the contact address **lucasprett129@gmail.com** at the bottom, with a
  `mailto:` link and copyable text.
- If an invitation is present, process it and route to the authenticated view
  after validation.

### 7.2 Support-user page

- List schedule entries with event type, date, and `quantidade_nomes`.
- Do not display member names.
- Provide a form to create a `Pedido` with:
  - `Data`
  - `Requerente`
  - `Evento`
  - `Recorrência`
  - `Tamanho`
- Confirm that the request was submitted. Do not imply that it has been added to
  `Escala`; scheduling remains manual.

### 7.3 Member page

- Provide switchable views for all scheduled days, the member's own swap
  requests, and incoming requests that match the member's schedule.
- List schedule entries with event type, date, and member names in the schedule
  view.
- Provide a movement-request form using the member's own assignment as `Origem`
  and a selected `Destino`.
- A schedule entry is identified by the composite key (`Tipo`, `Data`), not by
  date alone. Both `Origem` and `Destino` must carry both values.
- `Movimentações.Origem` and `Movimentações.Destino` use the composite
  `Tipo:YYYY-MM-DD` representation.
- An incoming request is visible only when its destination exactly matches one
  of the authenticated member's schedule entries, the member is not scheduled
  on the request's origin date, the requester is not scheduled on the
  destination date, and both members' registered sexes match the gender group
  of their assigned slots.
- The member may accept or ignore a matching request. Ignoring it leaves it
  pending for other eligible members. Accepting it immediately exchanges the
  two members in their source/destination slots and removes that request and
  the requester's other destination options for the same origin.
- The API must return only requests eligible for the authenticated member and
  must revalidate eligibility under a mutation lock before applying an
  acceptance.

### Requests and status display

Every row in `Pedidos` and `Movimentações` is a pending request. Processed
requests are reflected in `Escala` and should no longer remain in the pending
request lists. A movement remains pending until its owner cancels it, an admin
processes it, or a matching member accepts it. Requests may be shown near the
schedule with distinct text labels and colors; color must not be the only cue.
No request-status column is needed.

## 8. Google Sheets data model

The current sheet headers are:

| Sheet | Columns |
|---|---|
| `Escala` | `Tipo`, `Data`, `Mulher 1`, `Mulher 2`, `Homem 1`, `Homem 2` |
| `Membros` | `Nome`, `Contato`, `Sexo`, `Contagem`, `Suporte`, `Time`, `Nome Completo`, `Access Token` |
| `Eventos Padrões` | `Nome`, `Mulheres`, `Homens`, `Ocorrência` |
| `Pedidos` | `Data`, `Requerente`, `Evento`, `Recorrência`, `Tamanho` |
| `Movimentações` | `Nome`, `Origem` (`Tipo` + `Data`), `Destino` (`Tipo` + `Data`) |

`Recorrência` is the canonical `Pedidos` field. The API accepts
`Recorrencia` (without the accent) as an input/header alias. `Ocorrência` is no
longer the `Pedidos` field; it remains a column in `Eventos Padrões`.

For `Eventos Padrões.Ocorrência`, `semanal=N` means every weekday numbered
Sunday-first (`1` = Sunday through `7` = Saturday). Therefore
`semanal=4` generates every Wednesday, not only the fourth week of each month.

`quantidade_nomes` is the number of populated schedule slots. It is different
from `Tamanho`, which is the requested event size.

Dates use the API's `YYYY-MM-DD` date-only format and must be displayed without
timezone conversion changing the calendar day.

The schedule entry key is the composite (`Tipo`, `Data`). Movement references
must include both components so two event types on the same date are not
ambiguous.

## 9. API and release requirements

- Check the JSON response body (`ok` and `status`); Apps Script may return HTTP
  200 at the transport level for application errors.
- Validate the Apps Script deployment and access token separately. A temporary
  network/CORS/redirect failure is not proof of an invalid token.
- Prove browser `fetch` from a GitHub Pages origin before relying on Bearer
  headers or JSON POSTs; `curl` does not test browser CORS behavior.
- Enforce role permissions and record ownership in Apps Script. Users may edit
  or delete only their own requests. A member may accept another member's
  movement only through the dedicated eligibility-checked action; bind request
  ownership to the authenticated member rather than trusting client-supplied
  identities.
- Use stable request IDs instead of treating sheet row numbers as durable
  identifiers for update/delete. Member acceptance must also echo the displayed
  request fields and fail closed if the row has changed.
- Preserve both `Tipo` and `Data` in movement `Origem` and `Destino` references;
  validate that `Origem` identifies an assignment belonging to the authenticated
  requester.
- The app uses the names already present in `Escala`; `Membros.Nome Completo` is
  not required by the frontend.

## 10. Acceptance criteria

- A clean browser with no connection shows the welcome/setup page and contact
  information.
- A valid invitation is parsed, removed from the address bar, saved in
  `localStorage`, and routed to the correct role view.
- Initial and later data GETs update the UI before any due token rotation.
- A successful token rotation replaces the locally stored token and updates
  `access_token_rotated_at`; a retry with the old token within the retry window
  returns the current token without rotating it again.
- Apps Script does not expire tokens by age; the 30-minute interval is enforced
  only by the frontend's rotation behavior.
- Support users see dates and assigned-member counts but no names.
- Member users see the schedule names and can submit a movement request.
- Movement requests identify both source and destination schedule entries by
  their `Tipo` and `Data`.
- Members can switch between scheduled days, their own requests, and eligible
  incoming requests. A matching request requires an exact destination-entry
  match, no assignment for the receiving member on the source date or the
  requester on the destination date, and same-gender slot compatibility.
- Accepting an eligible request swaps the two assignments immediately and
  clears the requester's other destination options for that origin; ignoring
  leaves it pending.
- Support users can submit a pedido with the `Recorrência` field.
- Users can edit or delete only their own requests; members can accept only
  incoming requests that the server verifies are eligible for them.
- Loading, empty, invalid-credential, network, and API-error states are
  understandable on a phone and accessible without relying on color alone.
