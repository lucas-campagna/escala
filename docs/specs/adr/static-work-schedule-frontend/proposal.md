# Proposal: Static Work Schedule Frontend

Owner: Product Owner (Lucas)
Status: Draft for review
Last updated: 2026-12-08

## Why

The project has a Google Apps Script and Google Sheets backend but no user
frontend. Build a small mobile-first static app so support users can view
aggregate schedule data and submit event requests, while members can view the
schedule and submit movement requests. The first shippable scope is the public
connection/landing view and the two role-specific views described in
`acceptance-criteria.md`.

## Who is affected

- Support users (`Suporte = TRUE`)
- Schedule members (`Suporte = FALSE`)
- Product owner/operator who maintains Apps Script and the Sheets

## What changes

- Add a static Svelte frontend for the experience in AC-1 through AC-8 and
  AC-11.
- Update the backend/API contract where required for AC-8 through AC-10 and
  prove browser connectivity for AC-12.
- Keep requests as manually processed pending queues; do not automate
  scheduling.

## Constraints to preserve

- Use GitHub Pages for the static frontend and Google Apps Script/Sheets as the
  backend.
- Use Svelte, Tailwind CSS, and shadcn-svelte; make the UI mobile-first.
- Preserve the accepted invitation format and localStorage credential storage.
- The frontend performs the initial/data GET and updates the UI before rotating
  a token. The frontend rotates every 30 minutes; Apps Script does not expire
  tokens by age.
- Users see and can edit/delete only their own requests. Resolve ownership from
  the current access token to `Membros.Nome`, bound to `Requerente` or
  `Movimentações.Nome`; enforce this in Apps Script.
- All rows in `Pedidos` and `Movimentações` are pending; processed outcomes
  belong in `Escala`.
- Do not use `Membros.Nome Completo`; show the names already present in
  `Escala`.
- The PO authorizes deploying the GitHub Pages site after release checks pass.

## Impact

- Users/reviewers: support users, members, product owner/operator
- Stack/repo area: `appscript/`, `docs/`, and a new static frontend area
- Main risks: bearer credentials in URLs and localStorage; current backend CRUD
  is not ownership-restricted; current movement API only accepts dates; duplicate
  `Membros.Nome` values could make name-based ownership ambiguous

## Review decision

- [ ] Scope approved
- [ ] Non-goals approved
- [ ] Evidence bar approved
- [ ] Rollback or stop signal approved
