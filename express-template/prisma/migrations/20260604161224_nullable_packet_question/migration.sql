-- DropForeignKey
ALTER TABLE "packet_question" DROP CONSTRAINT "packet_question_question_id_fkey";

-- AlterTable
ALTER TABLE "packet_question" ALTER COLUMN "question_id" DROP NOT NULL;

-- AddForeignKey
ALTER TABLE "packet_question" ADD CONSTRAINT "packet_question_question_id_fkey" FOREIGN KEY ("question_id") REFERENCES "question"("id") ON DELETE SET NULL ON UPDATE CASCADE;
