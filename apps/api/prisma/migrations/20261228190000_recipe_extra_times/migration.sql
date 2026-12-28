-- Optional named extra recipe times. Existing recipes stay valid with none.

-- CreateTable
CREATE TABLE "RecipeExtraTime" (
    "id" UUID NOT NULL DEFAULT gen_random_uuid(),
    "recipeId" UUID NOT NULL,
    "position" INTEGER NOT NULL,
    "name" TEXT NOT NULL,
    "minutes" INTEGER NOT NULL,
    "createdAt" TIMESTAMPTZ(6) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updatedAt" TIMESTAMPTZ(6) NOT NULL,
    "deletedAt" TIMESTAMPTZ(6),

    CONSTRAINT "RecipeExtraTime_pkey" PRIMARY KEY ("id")
);

-- CreateIndex
CREATE INDEX "RecipeExtraTime_recipeId_idx" ON "RecipeExtraTime"("recipeId");

-- AddForeignKey
ALTER TABLE "RecipeExtraTime" ADD CONSTRAINT "RecipeExtraTime_recipeId_fkey" FOREIGN KEY ("recipeId") REFERENCES "Recipe"("id") ON DELETE CASCADE ON UPDATE CASCADE;
