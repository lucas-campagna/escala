# Handoff guide

Use these templates for one task. Two agents work on them: the PO (has the ticket) and the Specialist (has the codebase).

## Order

1. **PO** fills `acceptance-criteria.md` first, with stable IDs (AC-1, AC-2, ...). Nothing else starts until this exists.
2. **PO** fills `proposal.md` and the [PO] sections of `spec.md` and `evidence.md`.
3. **Specialist** fills `spec.md` [Specialist] sections, verifying repo context against the code.
4. **Specialist** fills `design.md`, mapping each AC ID to a code area.
5. **Specialist** fills `task.md` and the [Specialist] sections of `evidence.md`.
6. **PO** reviews non-goals, risks, and the review decision in `proposal.md` before implementation starts.

## Rules

- AC IDs are defined only in `acceptance-criteria.md`. Other files reference them.
- Each section is tagged [PO] or [Specialist]. Only that owner edits it.
- If an AC is impossible or ambiguous given the code, the Specialist adds it to `spec.md` open questions. The AC is not changed silently.
- The implementing agent uses only `task.md` as its prompt, plus the referenced files.
