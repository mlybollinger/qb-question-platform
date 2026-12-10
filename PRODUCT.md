# Product

<!-- impeccable:product-schema 1 -->

## Platform

web

## Users
Quizbowl set editors and writers producing a tournament question set together. Writers claim and write tossups and bonuses in assigned categories; editors edit, proofread and assemble the set. Work happens mostly on laptops, often against a deadline.

## Product Purpose
A question submission, writing and editing platform for quizbowl tournaments: claim questions against a set's category distribution, write them, move them through edited and proofread, and assemble the finished set into packets. Success means a team can run a whole set here with less friction than the tools they use today.

## Positioning
More user-friendly than existing tools like QEMS or shared Google Docs: fewer clicks to get things done, everything about a set's state visible at a glance, and noticeably better aesthetics.

## Operating Context
- Sets (tournaments) have members with per-set roles (writer, editor) and a category distribution.
- Question lifecycle: claimed → written → edited → proofread.
- Question types: tossups and bonuses; only main answerlines are shown in lists.
- Whole-set packetizing assembles finished questions into packets.

## Capabilities and Constraints
- Client: React (Create React App via craco), Tailwind, Materia UI CSS theme. Backend: Express + Prisma on PostgreSQL.
- Desktop first. Phones are secondary; serious work happens on a laptop.

## Brand Commitments
- Keep the Materia theme. It was a deliberate choice and future work should build within it, not replace it.

## Evidence on Hand
No testimonials, usage numbers or customer names exist; do not invent any.

## Product Principles
1. Fewer clicks: common actions (claim, write, change status) should be one step from where the user already is.
2. The whole set at a glance: progress against the distribution and each question's status are visible without digging.
3. Focus while writing: the editor stays out of the way of the question text.
4. Work within Materia: polish and consistency over novelty.
