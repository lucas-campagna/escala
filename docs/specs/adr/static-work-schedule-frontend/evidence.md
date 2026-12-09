# Test Evidence: Static Work Schedule Frontend

Sections are marked **[PO]** or **[Specialist]**.

## Acceptance evidence [PO]

No implementation evidence collected yet. Each AC needs proof before release.

- [ ] AC-1: Screenshot/manual check of public landing and contact link
- [ ] AC-2: Browser test with invitation URL; verify query removal and localStorage
- [ ] AC-3: Network trace plus UI check proving GET/render precedes rotation
- [ ] AC-4: Test with rotation timestamp older than 30 minutes; prove GET/render
  precedes rotation and backend token remains age-valid
- [ ] AC-5: Test successful rotation and retry after uncertain response
- [ ] AC-6: Test invalid token, partial credentials, network failure, and retry
- [ ] AC-7: Support view redacts names, lists only own Pedidos, and supports own
  Pedido CRUD
- [ ] AC-8: Member view lists only own Movimentações and uses
  `Tipo:YYYY-MM-DD` for `Origem`/`Destino`
- [ ] AC-9: Token resolves `Membros.Nome`; cross-user update/delete attempts
  are denied by Apps Script
- [ ] AC-10: Each user sees only their pending rows; manual processing moves the
  result to `Escala` and clears the pending queue
- [ ] AC-11: Mobile/desktop screenshots and GitHub Pages static build check
- [ ] AC-12: Standard browser-origin GET/POST smoke test against deployed Apps
  Script; CORS is assumed and no proxy is added

## Automated checks [Specialist]

_Select applicable checks after the frontend scaffold and API contract are
confirmed._

- [ ] Unit tests for invitation parsing, rotation cadence, role projection, and
  composite-reference validation.
- [ ] API contract tests for `Recorrência`, token rotation, movement references,
  and owner-scoped mutations.
- [ ] Regression test for failed GET (must not rotate) and lost rotation
  response.
- [ ] Static build and lint/type checks for the chosen Svelte toolchain.

## Manual review [PO]

- [ ] Screenshot or screen recording for landing, support, and member flows.
- [ ] Reviewer note mapping changed files to AC IDs.
- [ ] Confirmation that non-goals were not implemented.

## Release evidence [PO]

- Browser smoke-test result from the production GitHub Pages origin.
- Apps Script deployment/API version tested: record the deployment identifier;
  never record an access token.
- Deployment authorization: PO approved publishing the Pages site after
  acceptance checks pass.
- Rollout signal: stop if direct API responses cannot be read from Pages, or
  owner-scoped list/mutation checks fail.

## Stop or rollback signal [PO]

- Stop before enabling mutations if role/owner tests fail or the standard
  browser smoke test cannot read API JSON.
- Roll back/disable the Pages deployment if the invite flow, GET-before-rotate
  ordering, or static build fails.

## Commands to attach [Specialist]

```bash
# Determine commands after choosing the frontend toolchain.
npm test
npm run check
npm run build
```
