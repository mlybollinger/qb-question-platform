-- DropIndex
DROP INDEX "category_name_key";

-- CreateIndex
CREATE UNIQUE INDEX "category_name_parentId_key" ON "category"("name", "parentId");

