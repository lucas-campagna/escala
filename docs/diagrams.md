# Project diagrams

These diagrams describe the app in `docs/PRD.md`. They distinguish the current
backend contract from requirements that still need backend work.

## 1. System architecture

```mermaid
flowchart LR
    User[User]

    subgraph Browser["User browser"]
        App["Svelte app<br/>GitHub Pages"]
        Storage[("localStorage<br/>deployment_id<br/>access_token<br/>expiry")]
    end

    subgraph GAS["Google Apps Script Web App"]
        Router["doGet / doPost"]
        Auth["Access Token authentication<br/>Membros sheet"]
        Projection["Escala response projection<br/>Suporte: counts / member: names"]
    end

    subgraph Sheets["Google Sheets"]
        Members["Membros"]
        Schedule["Escala"]
        Requests["Pedidos"]
        Moves["Movimentações"]
        Patterns["Eventos Padrões"]
    end

    User --> App
    App <--> Storage
    App -->|"GET with ?token=raw_access_token<br/>POST with token in body"| Router
    Router --> Auth
    Auth <--> Members
    Router --> Projection
    Projection --> Schedule
    Router <--> Requests
    Router <--> Moves
    Patterns -. "generates" .-> Schedule
```

The static frontend contains no server-side secret. A user's access token is
available to browser JavaScript and is sent to the Apps Script API.

## 2. Invitation, connection, and token rotation

```mermaid
sequenceDiagram
    participant User
    participant App as GitHub Pages app
    participant API as Apps Script API
    participant Sheets as Google Sheets
    participant Store as localStorage

    User->>App: Open invite with encoded credentials
    Note over App: Query reaches GitHub Pages before JavaScript runs
    App->>App: Decode deployment ID and access token
    App->>App: Remove invite query from address bar
    App->>Store: Save deployment ID and access token
    App->>API: POST auth rotate with current token
    API->>Sheets: Validate member and replace Access Token
    API-->>App: Return replacement token and rotation status
    App->>Store: Save replacement token and expiry
    App->>API: GET schedule with token in query
    API->>Sheets: Read member role and schedule
    API-->>App: Return role-specific schedule
    App->>App: Show support or member view

    Note over API,App: Old token can retry rotation for 5 minutes only
    Note over API,Sheets: The 30-minute TTL is not yet enforced
```

The invite value is Base64 encoding, not encryption. Address-bar cleanup does
not remove the invite from the initial request or from copies made before it is
opened.

## 3. App entry and role routing

```mermaid
flowchart TD
    Start["Open app"]
    Invite{"Invite query present?"}
    Decode["Decode pair and remove query from address bar"]
    Saved{"Complete pair in localStorage?"}
    Welcome["Welcome / setup page<br/>instructions and contact email"]
    Validate["Validate deployment and token"]
    Network{"Network/API failure?"}
    Invalid{"Definitive invalid token?"}
    Clear["Clear saved connection"]
    Rotate["Rotate on bootstrap / renew before expiry"]
    Role{"Suporte = TRUE?"}
    Support["Support view<br/>event dates + assigned-member counts"]
    Member["Member view<br/>event dates + names"]
    Retry["Keep credentials and show retry"]

    Start --> Invite
    Invite -->|Yes| Decode
    Decode --> Validate
    Invite -->|No| Saved
    Saved -->|No| Welcome
    Saved -->|Yes| Validate
    Validate --> Network
    Network -->|Yes| Retry
    Network -->|No| Invalid
    Invalid -->|Yes| Clear
    Clear --> Welcome
    Invalid -->|No| Rotate
    Rotate --> Role
    Role -->|Yes| Support
    Role -->|No| Member
```

Transient network/CORS failures must not be treated as invalid credentials.
Role-specific frontend views do not replace backend authorization checks.

## 4. Sheets and schedule references

```mermaid
flowchart TB
    Members["Membros<br/>Nome · Contato · Sexo · Contagem<br/>Suporte · Time · Nome Completo · Access Token"]
    Schedule["Escala<br/>Tipo · Data · Mulher 1 · Mulher 2<br/>Homem 1 · Homem 2"]
    Patterns["Eventos Padrões<br/>Nome · Mulheres · Homens · Ocorrência"]
    Pedidos["Pedidos<br/>Data · Requerente · Evento<br/>Recorrência · Tamanho"]
    Moves["Movimentações<br/>Nome · Origem · Destino"]
    Key["Schedule entry key<br/>(Tipo, Data)"]

    Patterns -->|"annual generation"| Schedule
    Members -->|"assignments use member names;<br/>Suporte controls API projection"| Schedule
    Schedule --- Key
    Key -->|"Origem references both Tipo and Data"| Moves
    Key -->|"Destino references both Tipo and Data"| Moves
    Pedidos -. "manual processing; no automatic conversion" .-> Schedule
```

`Origem` and `Destino` are composite references to a schedule entry, not
date-only values. At the API boundary, each should carry both fields, for
example `{ "Tipo": "...", "Data": "YYYY-MM-DD" }`. The current movement API
still accepts dates only and must be updated to match.

## 5. User actions and manual scheduling boundary

```mermaid
flowchart LR
    Support["Support user"] -->|"Create Pedido"| API["Apps Script API"]
    API -->|"append request"| PedidoSheet["Pedidos sheet"]
    PedidoSheet --> Confirm["Show request-submitted confirmation"]

    Operator["Human operator"] -->|"Manual review / scheduling"| ScheduleSheet["Escala sheet"]
    ScheduleSheet -->|"Read on refresh"| API
    API --> SupportView["Support: date + count"]
    API --> MemberView["Member: date + names"]

    Member["Member"] -->|"Request movement<br/>Origem=(Tipo, Data)<br/>Destino=(Tipo, Data)"| API
    API -->|"Persist request only;<br/>must validate ownership server-side"| MoveSheet["Movimentações sheet"]
```

Creating a `Pedido` or `Movimentação` does not directly change `Escala`.
Request status is not currently represented in either request sheet, so the UI
must not claim a request is approved or scheduled based only on submission.

## 6. Implementation gaps represented by these diagrams

- The API must enforce role and record ownership; frontend routing is not a
  security boundary.
- Movement API fields must change from date-only values to composite
  (`Tipo`, `Data`) references.
- The member view requires full names; the API currently returns schedule cell
  values and does not resolve `Membros.Nome Completo`.
- A 30-minute access-token TTL requires backend expiry enforcement and expiry
  metadata. The current rotation endpoint only changes the token when called.
- GitHub Pages browser CORS behavior must be verified against the deployed
  Apps Script web app.
