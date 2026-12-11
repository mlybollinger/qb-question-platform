# Plan: ready for real teams

Agreed 2026-12-10. Goal: a few teams can produce a set here, start to finish. Signup stays open and anyone can create a set. There is no fixed date, so the work is ordered by risk.

"From reading the code" means the problem has not been reproduced against a running server.

## 1. Security

- [x] **Join-any-set hole.** Reproduced, then fixed. `PUT /users/:id` accepts only profile fields.
- [x] The same flaw in set, question and packet writes (reproduced: pulling another set's questions into your own, writing into its packets). All now accept only named fields.
- [x] `GET /users` removed; `GET /users/:id` is own account only.
- [x] Rate limits on login and signup.
- [x] GitHub token removed from the `origin` remote (now SSH). Confirm it is also revoked on GitHub.

Tests: `npm test` in `express-template` (needs `npm run db:up`; uses its own `qb_platform_test` database).

## 2. Permissions

Done 2026-12-10: enforced on the server (`npm test`), and writers no longer see controls they can't use.


| Action | Writer | Editor |
|---|---|---|
| Read the whole set, comment, claim, write, import | Yes | Yes |
| Edit own question that is not yet `edited` | Yes | Yes |
| Edit others' questions, or `edited` and `proofread` ones | No | Yes |
| Delete own unfinished claim | Yes | Yes |
| Delete others' questions | No | Yes |
| Change status | No | Yes |
| Manage members and set settings, packetize | No | Yes |

- An editor moving a question back to `written` lets its author edit it again.
- Submitting a claim or a new question still makes it `written`.
- Packet changes (create, move, delete) count as packetizing.
- Only editors move a question to another set.
- A set always keeps at least one editor.

## 3. Not losing work

- [x] Warn before leaving the editor with unsaved changes.
- [x] Reject a save made against an outdated version of a question, without losing the text being saved.

## 4. Hosting

- [ ] Managed app host and managed Postgres.
- [ ] Automated backups, with one restore tested before real questions go in.
- [ ] Production settings: `JWT_SECRET`, `FRONTEND_URL`, `REACT_APP_API_URL`, `TRUST_PROXY` (without it, rate limits count the proxy as one client).
- [ ] Script to reset a forgotten password by hand.

## 5. Comments

- [x] Flat comment thread on each question.
- [x] Comment count on each question in the lists.

## 6. Import

- [ ] Writers and editors can upload `.docx` or paste text in the standard question / `ANSWER:` layout, keeping underlining.
- [ ] Preview before saving. Categories are assigned there, prefilled from tags where they match.
- [ ] Questions failing the existing checks (underlined answer, "For 10 points") are flagged, to be fixed or skipped. Valid ones import without waiting.
- [ ] Imported questions arrive as `written` and belong to the importer. No author matching.

Accepted consequence: someone importing other people's questions is credited for them, and a writer cannot delete a bad import.

## 7. Export

- [x] One `.docx` per packet, downloaded as a zip, keeping underlining, bold and pronunciation guides.

## Left for later

Soft delete, version history, password reset emails, comment filters and notifications, a QEMS importer, PDF export.

Not discussed: the Home page findings in `.impeccable/critique/`. Its "page can't scroll" finding (P0) should be checked and fixed before launch.
