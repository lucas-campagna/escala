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
- Let support users submit event requests using the `Pedidos` data contract.
- Connect to the user's own Apps Script deployment using their deployment ID and
  access token.

### Out of scope

- Automatically approving requests or changing the `Escala` sheet.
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
| `Suporte = TRUE` | Event type, date, and assigned-member count; no names | Create a `Pedido` |
| `Suporte = FALSE` | Event type, date, and member names | Create a `Movimentação` request for their own assignment |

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
5. After initial validation/rotation, replace the saved access token with the
   rotated value.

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
  "access_token_expires_at": "..."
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

## 6. Access-token lifetime and rotation

The access-token TTL is **30 minutes**. Expiration must be enforced by the
backend; a frontend timer alone is not a security boundary.

The Apps Script API exposes this POST operation:

```json
{
  "recurso": "auth",
  "acao": "rotate",
  "token": "<current access token>"
}
```

On success, the response contains a replacement `access_token` and a `rotated`
boolean. It should also return the new token's expiry time. Save the replacement
and expiry before issuing another API request.

- Rotate on the first authenticated use of an invitation.
- Renew before the 30-minute expiry, with a safety margin (for example, at
  25 minutes). The frontend may schedule the renewal, but the backend is the
  source of truth for token validity.
- Serialize rotations and persist the replacement token and expiry only after a
  successful response.
- The previous token stops working for normal API resources immediately. For up
  to five minutes, it can only be used to retry the rotation and retrieve the
  current token; it cannot read or modify schedule/request data.
- The retry mapping uses Apps Script cache and is best-effort. If it is evicted
  early or expires, an administrator may need to issue a new token.

The current API does **not** yet enforce a 30-minute expiry or return an expiry
time. `Membros` currently has only one `Access Token` column. Implementing a
hard TTL therefore requires backend expiry state (or an equivalent short-lived
session-token design); rotating the sheet value on a frontend timer alone does
not make the old token expire at 30 minutes.

There is also a renewal/recovery decision to make: if the app is closed or
offline past the token's expiry, the current single-token design has no valid
credential left to renew with. Before frontend implementation, either define a
separate refresh/reconnect flow or accept that the user must receive a new
invitation after expiry.

Rotation limits how long an exposed old token remains useful; it does not stop
someone holding the current token from using it or rotating it first. It also
does not remove exposure from GET requests that still use `?token=`.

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

- List schedule entries with event type, date, and member names.
- Provide a movement-request form using the member's own assignment as `Origem`
  and a selected `Destino`.
- A schedule entry is identified by the composite key (`Tipo`, `Data`), not by
  date alone. Both `Origem` and `Destino` must carry both values.
- At the API boundary, represent each as a structured schedule reference, for
  example `{ "Tipo": "...", "Data": "YYYY-MM-DD" }`. The backend must preserve
  both values when storing them in the existing `Origem` and `Destino` columns.
- The current API accepts `Origem` and `Destino` as dates only; its request,
  response, validation, and sheet serialization must be updated before the
  member movement form is implemented.

### Requests and status display

Requests may be shown near the schedule, with distinct text labels and colors;
color must not be the only status cue. The current `Pedidos` and `Movimentações`
tables have no status or creation-time columns. Until a status convention or
field is defined, the app can label them as submitted requests but cannot
reliably distinguish pending, approved, rejected, or processed requests.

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
- Enforce role permissions and record ownership in Apps Script. The current API
  authenticates active tokens but does not yet consistently restrict CRUD or
  row access by role/owner.
- Use stable request IDs instead of treating sheet row numbers as durable
  identifiers before relying on update/delete from the frontend.
- Update the movement API to accept and return both `Tipo` and `Data` for
  `Origem` and `Destino`; validate that `Origem` identifies an assignment
  belonging to the authenticated member.
- To display full names, ensure the API returns `Membros.Nome Completo` (or
  ensure `Escala` itself stores the full names); the current schedule generator
  writes `Membros.Nome`.

## 10. Acceptance criteria

- A clean browser with no connection shows the welcome/setup page and contact
  information.
- A valid invitation is parsed, removed from the address bar, saved in
  `localStorage`, and routed to the correct role view.
- A successful token rotation replaces the locally stored token; a retry with
  the old token within the retry window returns the current token without
  rotating it again.
- The backend rejects an access token after its 30-minute TTL, and a successful
  renewal stores the replacement token and its expiry in `localStorage`.
- Support users see dates and assigned-member counts but no names.
- Member users see the schedule names and can submit a movement request.
- Movement requests identify both source and destination schedule entries by
  their `Tipo` and `Data`.
- Support users can submit a pedido with the `Recorrência` field.
- Loading, empty, invalid-credential, network, and API-error states are
  understandable on a phone and accessible without relying on color alone.
