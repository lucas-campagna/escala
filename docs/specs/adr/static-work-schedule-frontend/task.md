# Tasks: Static Work Schedule Frontend

Owner: Specialist
Source of truth: `spec.md`, `acceptance-criteria.md`, `design.md`, `evidence.md`

**Status:** Planning only. All tasks are unchecked; implementation has not
started.

## Review slices

- [ ] [PO] Confirm scope, non-goals, and open questions in `spec.md`.
- [ ] [Specialist] Verify Apps Script contracts in the standard browser
  integration smoke test; CORS is an accepted assumption, not a separate spike.
- [ ] [Specialist] Use the access token to resolve the authenticated member,
  bind `Membros.Nome` to `Pedidos.Requerente` and `Movimentações.Nome`, and
  choose safe request selectors.
- [ ] [Specialist] Implement the `Tipo:YYYY-MM-DD` movement-reference format.
- [ ] [Specialist] Implement the smallest code path for AC-1 through AC-6:
  static scaffold, invite handling, GET-first rendering, then rotation.
- [ ] [Specialist] Add role views and request lists/forms for AC-7, AC-8, and
  AC-10.
- [ ] [Specialist] Enforce server-side authorization and ownership for AC-9.
- [ ] [Specialist] Add static Pages build/configuration for AC-11.
- [ ] [Specialist] Attach automated, browser, and manual evidence to
  `evidence.md`.

## Acceptance criteria to satisfy

- [ ] AC-1: Public landing and setup contact
- [ ] AC-2: Invitation decode, URL cleanup, localStorage
- [ ] AC-3: GET/render before first token rotation
- [ ] AC-4: Frontend 30-minute rotation cadence
- [ ] AC-5: Save replacement token and recover rotation retries
- [ ] AC-6: Invalid-credential versus transient-failure behavior
- [ ] AC-7: Support schedule and own Pedido requests
- [ ] AC-8: Member schedule and composite movement references
- [ ] AC-9: Server-side own-request mutation authorization
- [ ] AC-10: Pending queue semantics
- [ ] AC-11: Responsive static GitHub Pages deployment
- [ ] AC-12: Browser-level API/CORS proof

## Suggested implementation order

1. Resolve safe request selection and verify owner-name uniqueness/ambiguity
   handling.
2. Confirm the `Tipo:YYYY-MM-DD` movement contract and sheet round-trip.
3. Create the static Svelte scaffold and GitHub Pages base-path build.
4. Implement invitation/localStorage and GET-first-then-rotate flow.
5. Implement role views, schedule display, request lists, and forms.
6. Update Apps Script/Swagger for composite movement references and owner-only
   CRUD; verify role authorization and own-only list filtering.
7. Add failure handling, accessibility checks, standard browser integration
   tests, and deployment evidence.

## AI coding prompt

Use `spec.md`, `acceptance-criteria.md`, `design.md`, and `evidence.md` as the
source of truth. Implement only the listed tasks. After coding, produce a diff
summary that maps every changed file to a task and an AC ID, and list the
evidence items attached.
