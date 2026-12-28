-- Optional sub-recipe link on an ingredient line. Existing recipes stay valid
-- with a null subRecipeId. The parent stores only the link, amount, and unit.

-- AlterTable
ALTER TABLE "RecipeIngredient" ADD COLUMN "subRecipeId" UUID;

-- CreateIndex
CREATE INDEX "RecipeIngredient_subRecipeId_idx" ON "RecipeIngredient"("subRecipeId");

-- AddForeignKey
ALTER TABLE "RecipeIngredient" ADD CONSTRAINT "RecipeIngredient_subRecipeId_fkey" FOREIGN KEY ("subRecipeId") REFERENCES "Recipe"("id") ON DELETE RESTRICT ON UPDATE CASCADE;
