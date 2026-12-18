-- Each packet slot has its own category, so an empty slot still says what it needs.
ALTER TABLE "packet_question" ADD COLUMN "category_id" INTEGER;
ALTER TABLE "packet_question" ADD CONSTRAINT "packet_question_category_id_fkey"
  FOREIGN KEY ("category_id") REFERENCES "category"("id") ON DELETE SET NULL ON UPDATE CASCADE;

-- Slots that already hold a question take its category.
UPDATE "packet_question" pq SET "category_id" = q."category_id" FROM "question" q WHERE q."id" = pq."question_id";
