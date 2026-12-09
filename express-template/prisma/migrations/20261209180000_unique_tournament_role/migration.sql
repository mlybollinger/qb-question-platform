-- CreateIndex
CREATE UNIQUE INDEX "tournament_role_tournament_id_user_id_role_name_key" ON "tournament_role"("tournament_id", "user_id", "role_name");

