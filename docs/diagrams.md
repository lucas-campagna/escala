# Project diagrams

These diagrams describe the app in `docs/PRD.md`. They distinguish the current
backend contract from requirements that still need backend work.

## 1. System architecture

```mermaid
flowchart LR
    User[User]

    subgraph Browser["User browser"]
        App["Svelte app<br/>GitHub Pages"]
        Storage[("localStorage<br/>deployment_id<br/>access_token<br/>rotation timestamp")]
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
    App->>API: GET schedule with current token
    API->>Sheets: Read member role and schedule
    API-->>App: Return role-specific schedule
    App->>App: Show support or member view
    App->>API: POST auth rotate after successful GET and UI update
    API->>Sheets: Replace Access Token
    API-->>App: Return replacement token and rotation status
    App->>Store: Save replacement token and rotation timestamp

    Note over API,App: Old token can retry rotation for 5 minutes only
    Note over API,Sheets: Backend tokens do not expire by age
    Note over App: Rotate after the GET on first use or when the 30-minute client interval is due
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
    Load["GET schedule with current token"]
    Network{"Network/API failure?"}
    Invalid{"Definitive invalid token?"}
    Clear["Clear saved connection"]
    Role{"Suporte = TRUE?"}
    Support["Render support view<br/>event dates + assigned-member counts"]
    Member["Render member view<br/>event dates + names"]
    RotateDue{"Invitation bootstrap or 30-minute interval due?"}
    Rotate["POST auth rotate after GET and UI update"]
    Save["Save replacement token and rotation timestamp"]
    Continue["Continue using app"]
    Retry["Keep credentials and show retry"]

    Start --> Invite
    Invite -->|Yes| Decode
    Decode --> Load
    Invite -->|No| Saved
    Saved -->|No| Welcome
    Saved -->|Yes| Load
    Load --> Network
    Network -->|Yes| Retry
    Network -->|No| Invalid
    Invalid -->|Yes| Clear
    Clear --> Welcome
    Invalid -->|No| Role
    Role -->|Yes| Support
    Role -->|No| Member
    Support --> RotateDue
    Member --> RotateDue
    RotateDue -->|Yes| Rotate
    RotateDue -->|No| Continue
    Rotate --> Save
    Save --> Continue
```

Transient network/CORS failures must not be treated as invalid credentials.
Role-specific frontend views do not replace backend authorization checks.

## 4. Sheets and schedule references

```mermaid
classDiagram
    direction LR

    class Membro {
        +String Nome
        +String Contato
        +String Sexo
        +Number Contagem
        +Boolean Suporte
        +String Time
        +String NomeCompleto
        +String AccessToken
    }

    class Escala {
        +String Tipo
        +Date Data
        +String Mulher1
        +String Mulher2
        +String Homem1
        +String Homem2
    }

    class EventoPadrao {
        +String Nome
        +Number Mulheres
        +Number Homens
        +String Ocorrencia
    }

    class Pedido {
        +Date Data
        +String Requerente
        +String Evento
        +String Recorrencia
        +Number Tamanho
    }

    class ScheduleRef {
        +String Tipo
        +Date Data
    }

    class Movimentacao {
        +String Nome
        +ScheduleRef Origem
        +ScheduleRef Destino
    }

    EventoPadrao ..> Escala : annual generation
    Membro ..> Escala : slot values use Nome
    Escala ..> ScheduleRef : composite key
    Movimentacao --> ScheduleRef : Origem
    Movimentacao --> ScheduleRef : Destino
    Pedido ..> Escala : manual processing
```

`Origem` and `Destino` are composite references to a schedule entry, not
date-only values. They are stored as `Tipo:YYYY-MM-DD` strings, preserving both
parts of the schedule key. `Membros.Nome Completo` remains in the sheet but is
not used by the app; schedule names use `Nome`.

## 5. Member-approved swaps and manual request processing

```mermaid
flowchart LR
    Support["Support user"] -->|"Create Pedido"| API["Apps Script API"]
    API -->|"append pending request"| PedidoSheet["Pedidos pending queue"]
    PedidoSheet --> Confirm["Show request-submitted confirmation"]

    Member["Member"] -->|"Request movement<br/>Origem=(Tipo, Data)<br/>Destino=(Tipo, Data)"| API
    API -->|"append pending request<br/>and enforce owner permissions"| MoveSheet["Movimentações pending queue"]
    MoveSheet --> Matching["Match exact destination<br/>check both swap dates<br/>and gender-compatible slots"]
    Matching -->|"eligible requests only"| Member
    Member -->|"Explicitly accept"| API
    API -->|"Revalidate under lock<br/>exchange the two assignments<br/>remove accepted request group"| ScheduleSheet

    PedidoSheet -->|"Manual processing"| Operator["Human operator"]
    MoveSheet -->|"Unaccepted requests may be processed manually"| Operator
    Operator -->|"Processed result"| ScheduleSheet["Escala sheet"]
    ScheduleSheet -->|"Read on refresh"| API
    API --> SupportView["Support: date + count"]
    API --> MemberView["Member: date + names"]

```

Every row in `Pedidos` and `Movimentações` is pending. Creating a request does
not directly change `Escala`. A compatible member may explicitly accept a
movement, which exchanges same-gender schedule slots and removes that request
and its alternative destinations for the same origin. Ignoring a request does
not change it; unaccepted requests may still be handled by the operator.

## 6. Implementation gaps represented by these diagrams

- The API must enforce role and record ownership; frontend routing is not a
  security boundary. Members may edit or delete only their own requests and
  accept only requests that currently match their schedule.
- The member-facing matching endpoint must not expose requests that are not
  eligible for that authenticated member.
- `Membros.Nome Completo` is not used by the app; display names come from
  `Membros.Nome` as stored in `Escala`.
- The 30-minute interval is a frontend rotation cadence only. The backend token
  does not expire by age, and rotation must happen after the data GET and UI
  update.
- GitHub Pages browser CORS behavior must be verified against the deployed
  Apps Script web app.
