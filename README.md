# Escala

Escala is a mobile-first schedule app for viewing work schedules and submitting
event or schedule-movement requests. It uses Google Apps Script and Google
Sheets for its backend.

**Website:** [Escala on GitHub Pages](https://lucas-campagna.github.io/escala/)
*(The frontend is under development; the site will be available after it is
deployed.)*

## Documentation

- [Product requirements](docs/PRD.md)
- [Architecture and flow diagrams](docs/diagrams.md)
- [Apps Script API specification](docs/swagger.yml)
- [Static Work Schedule Frontend Spec](docs/specs/adr/static-work-schedule-frontend/)

## Frontend Development

The frontend is a static Svelte 5 + Tailwind CSS v4 application in the `frontend/` directory.

### Prerequisites

- Node.js 20+
- npm

### Setup

```bash
cd frontend
npm install
```

### Development

```bash
npm run dev
```

The app will be available at `http://localhost:5173/escala/` (with the GitHub Pages base path).

### Build

```bash
npm run build
```

Output is in `frontend/dist/`, ready for GitHub Pages deployment.

### Type Checking

```bash
npm run check
```

### GitHub Pages Deployment

Deployment is automated via GitHub Actions (`.github/workflows/deploy-pages.yml`).
Push to `main` branch to trigger deployment.

The site will be available at: `https://lucas-campagna.github.io/escala/`

### Browser Smoke Test (AC-12)

To verify direct browser-to-Apps Script connectivity:

1. Deploy the frontend to GitHub Pages
2. Connect the app in that browser using a valid invitation
3. Open browser DevTools console
4. Load the smoke test:
   ```javascript
   // Copy and paste the contents of frontend/smoke-test.js
   // Then run (no credentials are printed or rotated):
   await smokeTest.runAllTests()
   ```

If the browser is not connected, pass the deployment ID and access token:
`await smokeTest.runAllTests('<deployment-id>', '<access-token>')`.
The POST check intentionally uses an invalid auth action, so it tests readable
JSON without rotating a token or writing a request.

## Backend

The backend is in `appscript/`:
- `api.gs` - Main API (GET/POST for escala, pedidos, movimentacoes, auth, admin)
- `gerar.gs` - Annual schedule generation (append below existing rows)
- `eventos.gs` - UI for triggering schedule generation
- `preencher.gs` - Fill manual schedule entries

Deploy as a Google Apps Script Web App to get a deployment ID for the frontend.

## Project Structure

```
escala/
├── appscript/           # Google Apps Script backend
├── docs/                # Documentation and specs
├── frontend/            # Svelte frontend
│   ├── src/
│   │   ├── lib/
│   │   │   ├── components/   # UI components
│   │   │   ├── views/        # Page views (Landing, Support, Member)
│   │   │   ├── api.ts        # API client
│   │   │   ├── credentials.ts # Auth/token management
│   │   │   ├── scheduleRef.ts # Composite reference helpers
│   │   │   ├── store.svelte.ts # Application state
│   │   │   └── types.ts      # TypeScript types
│   │   ├── App.svelte        # Root component
│   │   ├── main.ts           # Entry point
│   │   └── app.css           # Global styles + Tailwind
│   ├── public/               # Static assets
│   ├── index.html
│   ├── package.json
│   ├── vite.config.ts
│   └── smoke-test.js         # Browser smoke test for AC-12
└── .github/workflows/        # CI/CD
```


Backend sheet naming: `Usuarios` (columns include `Escalado` and `Admin`).
