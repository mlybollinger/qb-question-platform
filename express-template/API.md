# API Reference

Base URL: `http://localhost:3001/api`

## Access

Every endpoint except `POST /auth/login` and `POST /users` needs a `Bearer` token.

A user can only work with **sets** (tournaments) where they hold a role, `writer` or `editor`.
- **Any member** can read the whole set, claim and write questions.
- **Writers** can edit their own questions until they are `edited`, and delete only their own unwritten claims.
- **Editors only:** editing others' questions or `edited`/`proofread` ones, changing a question's status, moving it to another set, deleting others' questions, set settings and distribution, members, packetizing and packet changes. Writers get `403`.
- **Set endpoints:** anything that names a set, whether by tournament id, a question, a packet, or a `tournamentId` in the body, returns `403` (`"You don't have access to this set"`) for non-members. A set that doesn't exist also returns `403`.
- **List endpoints** (`GET /tournaments`, `GET /questions`, `GET /packets`) only return the user's own sets. Passing `?tournamentId=` for a set you're not on returns `403`.
- **New sets:** creating a set makes the creator its `editor`.
- **User accounts:** you can only read, change or delete your own account.
- **Request bodies:** writes accept only the fields listed here; anything else is ignored.
- **Rate limits:** 10 failed logins per 15 minutes and 20 signups per hour, per IP address (`429` after that).

## Errors

Errors come back as `{ "error": "message" }` (validation failures on questions as `{ "errors": { "field": "message" } }`).
Unknown `/api` routes return `404`, malformed JSON `400`, a missing record `404`, a duplicate `409`, and
anything unexpected `500` with `"Something went wrong"` (details are logged on the server, not sent).

---

## Users

### `GET /users/:id`
Own account only (`403` otherwise).

**Response** `200` — user object.

### `POST /users`
Signs up. No token needed.

**Body**
```json
{
  "firstName": "string",
  "lastName": "string",
  "username": "string (3+ characters: letters, numbers, _ . -)",
  "email": "string (optional)",
  "password": "string (8+ characters)"
}
```
**Response** `201` — created user object. Password is hashed before storage. `400` if a field is invalid, `409` if the username or email is taken.

### `PUT /users/:id`
Own account only (`403` otherwise).

**Body** — any subset of `firstName`, `lastName`, `username`, `email`.

**Response** `200` — updated user object.

### `DELETE /users/:id`
Own account only (`403` otherwise).

**Response** `204 No Content`

---

## Tournaments

### `GET /tournaments`
Returns the sets the current user holds a role on (summary fields), each with `myRoles`, e.g. `["writer", "editor"]`.

### `GET /tournaments/:id`
Returns the tournament with nested `roles` (each with `user`: `id`, `username`, `firstName`, `lastName`) and `tournamentCategories`.

### `POST /tournaments`
**Body**
```json
{
  "name": "string (required)",
  "metadata": "object (optional)",
  "dueDate": "ISO 8601 date or date-time string, e.g. \"2027-03-01\" (optional)",
  "numberOfPackets": "integer >= 1 (optional)",
  "questionsPerPacket": "integer >= 1 (optional)"
}
```
Other fields are ignored. The creator becomes the set's `editor`, and every top-level category group is attached to
the set (with no counts) so Set Admin can add subcategories and their per-packet distribution.

**Response** `201` — created tournament object. `400` if a field is invalid.

### `PUT /tournaments/:id`
**Body** — any subset of the `POST` fields.

**Response** `200` — updated tournament object.

### `POST /tournaments/:id/packetize`

Randomly packetizes the whole set according to the per-packet distribution (the `numTossups` / `numBonuses` for each category set in Set Admin).

- Uses the tournament's `numberOfPackets`, creating packets `1..N` that don't exist yet. Returns `400` if `numberOfPackets` is not set.
- Replaces every existing packet assignment in the tournament.
- Only `written`, `edited` and `proofread` questions are used; claims are skipped.
- When a category has more questions than slots, more-finished questions are picked first (proofread > edited > written), randomly within each tier.
- When a category runs short, the gaps are spread across the packets that are emptiest so far instead of piling up at the end.
- Within each packet, tossups and bonuses are numbered separately from 1, in random order, avoiding back-to-back questions from the same category where possible.
- Running it again gives a new random arrangement.

**Response** `200`
```json
{
  "packets": [ { "id": 1, "packetNumber": 1, "packetQuestions": [ { "questionNumber": 1, "questionType": "tossup", "question": { "...": "..." } } ] } ],
  "shortfalls": [ { "categoryId": 9, "categoryName": "British Literature", "questionType": "bonus", "needed": 16, "assigned": 5 } ]
}
```
`needed` and `assigned` in `shortfalls` are totals across the whole set.

### `GET /tournaments/:id/export`

Downloads the packets as a zip of `.docx` files, one per packet. Any member of the set can use it.

Each packet lists its tossups, then its bonuses, in slot order, with bold, italics, underlining and
pronunciation guides kept, and an `<Author, Category>` line after each question. A slot the distribution
calls for but nothing fills is marked `[No question in this slot]`.

**Response** `200` — `application/zip`. `400` if nothing has been packetized.

### `DELETE /tournaments/:id`
**Response** `204 No Content`

### `GET /tournaments/:id/members`
One entry per member with all of their roles:
```json
[{ "id": 1, "username": "demo", "firstName": "Demo", "lastName": "Writer", "roles": ["writer", "editor"] }]
```

### `POST /tournaments/:id/members`
Gives a user a role on the set. Adding a role they already have changes nothing.

**Body** `{ "username": "alice", "role": "writer" }` (`role` is `writer` or `editor`)

**Response** `201` with the updated member list. `404` if there's no such user.

### `DELETE /tournaments/:id/members/:userId`
Removes all of the user's roles on the set, or one role with `?role=writer`.

**Response** `200` with the updated member list. `404` if they don't have that role. `400` if it would leave the set with no editor.

---

## Questions

### `GET /questions`
Returns all questions with nested `tossup` or `bonus`, `author` (id + username), and `category`.

**Query parameters**

| Param | Type | Description |
|---|---|---|
| `tournamentId` | number | Filter by tournament |
| `authorId` | number | Filter by author |
| `questionType` | `tossup` \| `bonus` | Filter by type |
| `status` | `written` \| `edited` \| `proofread` | Filter by status |

### `GET /questions/:id`
**Response** `200` — question with nested tossup/bonus, author, and category. `404` if not found.

### `POST /questions`

Creates a question and its associated tossup or bonus.

**Body**
```json
{
  "authorId": "number",
  "categoryId": "number",
  "questionType": "tossup | bonus",
  "tournamentId": "number",
  "status": "written | edited | proofread (optional, default: written)",
  "tossup": {
    "questionText": "string",
    "answer": "string"
  },
  "bonus": {
    "part1Text": "string",
    "part1Answer": "string",
    "part2Text": "string",
    "part2Answer": "string",
    "part3Text": "string",
    "part3Answer": "string"
  }
}
```

Provide either `tossup` or `bonus` depending on `questionType`.

Instead of `tossup`/`bonus`, the editor sends `rawText` (`"…question text…\nANSWER: …"` for a tossup; leadin, then
three `[10e/m/h] part\nANSWER: …` pairs for a bonus), which the server parses. Both forms are validated the same way.

**Validation rules (enforced on create and update)**

- Tossup text: the final paragraph must contain a sentence beginning `"For 10 points, "`.
- All answer fields (tossup `answer`; each bonus part's `answer`):
  - The main answer (before any `[`) must contain at least one underlined section: `<u>Answer</u>` (what the editor's
    Underline button writes) or `_Answer_`.
  - Clauses inside `[...]` are separated by semicolons and must be ordered: accept alternates → prompts → rejects.
    A clause is a prompt if it starts with `prompt`, a reject if it starts with `reject` or `do not accept`, otherwise an
    alternate. Quotes are optional: `"prompt on amines"` and `prompt on amines` both work.

**Example valid answers:** `<u>amino acids</u> [or <u>AAs</u>; prompt on amines; do not accept proteins]`,
`_amino acids_ [_AAs_; "prompt on amines"; "reject proteins"]`

**Response** `201` — created question with nested tossup or bonus. `400` with `{ "errors": { "fieldName": "message" } }` on validation failure.

### `PUT /questions/:id`
**Body** — any subset of the `POST` fields, plus `expectedUpdatedDate`. Nested `tossup` or `bonus` fields are updated in place.

`expectedUpdatedDate` is the question's `updatedDate` as you last read it. It is required when saving text
(`rawText`, `tossup` or `bonus`). If the question has been saved since, nothing changes and the response is `409`.

Validation rules apply to any answer fields included in the request.

**Response** `200` — updated question. `400` on validation failure.

### `DELETE /questions/:id`
**Response** `204 No Content`

---

## Import

Brings in questions from text in the standard layout. Any member of the set can use it.

### `POST /tournaments/:id/import/preview`
Reads text into questions and saves nothing.

**Body** `{ "text": "string, one paragraph per line, with the editor's formatting marks" }`

**Response** `200`
```json
{
  "questions": [{ "questionType": "tossup", "text": "…\nANSWER: …", "categoryId": 9, "errors": [] }],
  "ignored": ["lines that were not part of any question"]
}
```
`categoryId` comes from an `<Author, Category>` tag that names one of the set's subcategories, else `null`.

### `POST /tournaments/:id/import`
**Body** `{ "questions": [{ "text": "…", "categoryId": 9 }] }` (up to 500)

Each question that passes the editor's checks is saved as `written`, with the caller as author.

**Response** `200` — `{ "imported": [0, 2], "failed": [{ "index": 1, "errors": ["…"] }] }`

## Comments

A flat thread on each question, open to every member of its set. Questions returned by the question, search
and category-tree endpoints carry the number as `_count.comments`.

### `GET /questions/:id/comments`
**Response** `200` — oldest first: `[{ "id", "questionId", "authorId", "body", "createdDate", "author": { "id", "username", "firstName", "lastName" } }]`

### `POST /questions/:id/comments`
**Body** `{ "body": "string, up to 5000 characters" }`

**Response** `201` — the comment. It does not change the question's `updatedDate`.

---

## Search

### `GET /tournaments/:id/search`
Full-text search over one set's questions and answers. Claims are never returned. Members of the set only.

**Query**
| Param | Meaning |
|---|---|
| `q` | Required. All words must match; `"quotes"` match a phrase and `-word` excludes. No prefix matching. |
| `types` | Comma-separated `tossup`, `bonus`. Omitted = both, empty = none. |
| `statuses` | Comma-separated `written`, `edited`, `proofread`. Omitted = all, empty = none. |
| `categoryIds` | Comma-separated. Subcategories are included. Omitted or empty = all. |
| `authorIds` | Comma-separated. Omitted or empty = all. |
| `answerOnly` | `true` to match answerlines only. |

**Response** `200` — answerline matches first, then by relevance.
```json
{ "commonWordsOnly": false, "results": ["question"] }
```
`commonWordsOnly` is `true` when `q` has no searchable words (such as "the who").

---

## Packets

### `GET /packets`
Returns all packets with their nested `packetQuestions` (each including the full question, tossup/bonus).

**Query parameters**

| Param | Type | Description |
|---|---|---|
| `tournamentId` | number | Filter by tournament |

Results are ordered by `packetNumber` ascending.

### `GET /packets/:id`
Returns the packet with `packetQuestions` ordered by `questionNumber`, each including the full question (tossup/bonus, author, category).

**Response** `200` — packet object, or `404` if not found.

### `POST /packets`
**Body**
```json
{
  "packetNumber": "number",
  "tournamentId": "number"
}
```
**Response** `201` — created packet.

### `POST /packets/move`

Moves a question that is already in a packet to another slot. If the slot is taken, the two questions swap. Tossups can only go to tossup slots and bonuses to bonus slots, since numbering is per type.

**Body**
```json
{ "questionId": 12, "packetId": 3, "questionNumber": 7 }
```
**Response** `200` — all packets of the tournament (same shape as `GET /packets`). `400` if the question isn't in a packet, the packet belongs to another tournament, or a field is missing.

### `POST /packets/claim`

Claims a tossup straight into an empty tossup slot. Any member of the set can use it. The claim takes the slot's category.

**Body**
```json
{ "packetId": 3, "questionNumber": 7, "answer": "string" }
```
**Response** `201` — the filled slot (same shape as an entry of `packetQuestions`). `400` if the answer is blank, `404` if there is no such slot, `409` if the slot is already taken (nothing is claimed).

### `PUT /packets/:id`
**Body**
```json
{ "packetNumber": "number (optional)" }
```
**Response** `200` — updated packet.

### `DELETE /packets/:id`
**Response** `204 No Content`
