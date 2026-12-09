# API Reference

Base URL: `http://localhost:3001/api`

## Access

Every endpoint except `POST /auth/login` and `POST /users` needs a `Bearer` token.

A user can only work with **sets** (tournaments) where they hold a role, `writer` or `editor`. The two roles don't grant different permissions yet.
- **Set endpoints:** anything that names a set, whether by tournament id, a question, a packet, or a `tournamentId` in the body, returns `403` (`"You don't have access to this set"`) for non-members. A set that doesn't exist also returns `403`.
- **List endpoints** (`GET /tournaments`, `GET /questions`, `GET /packets`) only return the user's own sets. Passing `?tournamentId=` for a set you're not on returns `403`.
- **New sets:** creating a set makes the creator its `editor`.
- **User accounts:** you can only change or delete your own account.

---

## Users

### `GET /users`
Returns all users. Passwords are never included in any user response.

**Response** `200`
```json
[{ "id": 1, "firstName": "Demo", "lastName": "Writer", "username": "demo", "email": "demo@example.com" }]
```

### `GET /users/:id`
**Response** `200` — user object, or `404` if not found.

### `POST /users`
**Body**
```json
{
  "firstName": "string",
  "lastName": "string",
  "username": "string",
  "email": "string (optional)",
  "password": "string"
}
```
**Response** `201` — created user object. Password is hashed before storage.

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
  "name": "string",
  "metadata": "object (optional)",
  "dueDate": "ISO 8601 date string (optional)",
  "numberOfPackets": "number (optional)",
  "questionsPerPacket": "number (optional)",
  "distribution": "object (optional)"
}
```
The `distribution` field is a free-form JSON object intended to store the category breakdown (e.g. `{ "Literature": ["American Literature", "British Literature", ...] }`).

**Response** `201` — created tournament object.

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

**Response** `200` with the updated member list. `404` if they don't have that role. `400` if it would leave the set with no members.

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

**Validation rules (enforced on create and update)**

- Tossup `questionText`: the last line must begin with `"For 10 points, "`.
- All answer fields (tossup `answer`; bonus `part1Answer`, `part2Answer`, `part3Answer`):
  - The main answer (before any `[`) must contain at least one underlined section: `_Answer_`.
  - Alternate answers inside `[...]` are separated by semicolons.
  - Each alternate answer must also contain at least one underlined section.
  - Prompt instructions must be written in quotes and begin with `"prompt`: e.g. `"prompt on partial description"`.
  - Reject instructions must be written in quotes and begin with `"reject"`: e.g. `"reject wrong answer"`.
  - Ordering within brackets must be: accept alternates → prompt instructions → reject instructions.

**Example valid answer:** `_amino acids_ [_AAs_; _polypeptides_; "prompt on amines"; "reject proteins"]`

**Response** `201` — created question with nested tossup or bonus. `400` with `{ "errors": { "fieldName": "message" } }` on validation failure.

### `PUT /questions/:id`
**Body** — any subset of the `POST` fields. Nested `tossup` or `bonus` fields are updated in place.

Validation rules apply to any answer fields included in the request.

**Response** `200` — updated question. `400` on validation failure.

### `DELETE /questions/:id`
**Response** `204 No Content`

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

### `PUT /packets/:id`
**Body**
```json
{ "packetNumber": "number (optional)" }
```
**Response** `200` — updated packet.

### `DELETE /packets/:id`
**Response** `204 No Content`
