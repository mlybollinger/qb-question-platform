-- DropForeignKey
ALTER TABLE "bonus" DROP CONSTRAINT "bonus_question_id_fkey";

-- DropForeignKey
ALTER TABLE "bonus_part" DROP CONSTRAINT "bonus_part_bonus_id_fkey";

-- DropForeignKey
ALTER TABLE "tossup" DROP CONSTRAINT "tossup_question_id_fkey";

-- AddForeignKey
ALTER TABLE "tossup" ADD CONSTRAINT "tossup_question_id_fkey" FOREIGN KEY ("question_id") REFERENCES "question"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "bonus" ADD CONSTRAINT "bonus_question_id_fkey" FOREIGN KEY ("question_id") REFERENCES "question"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "bonus_part" ADD CONSTRAINT "bonus_part_bonus_id_fkey" FOREIGN KEY ("bonus_id") REFERENCES "bonus"("id") ON DELETE CASCADE ON UPDATE CASCADE;
