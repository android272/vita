-- Optional ingredient and step group headings. Existing recipes stay valid
-- with no heading rows. Headings are organizational only.

-- CreateTable
CREATE TABLE "RecipeIngredientHeading" (
    "id" UUID NOT NULL DEFAULT gen_random_uuid(),
    "recipeId" UUID NOT NULL,
    "position" INTEGER NOT NULL,
    "beforeIndex" INTEGER NOT NULL,
    "name" TEXT NOT NULL,
    "createdAt" TIMESTAMPTZ(6) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updatedAt" TIMESTAMPTZ(6) NOT NULL,
    "deletedAt" TIMESTAMPTZ(6),

    CONSTRAINT "RecipeIngredientHeading_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "RecipeStepHeading" (
    "id" UUID NOT NULL DEFAULT gen_random_uuid(),
    "recipeId" UUID NOT NULL,
    "position" INTEGER NOT NULL,
    "beforeIndex" INTEGER NOT NULL,
    "name" TEXT NOT NULL,
    "createdAt" TIMESTAMPTZ(6) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updatedAt" TIMESTAMPTZ(6) NOT NULL,
    "deletedAt" TIMESTAMPTZ(6),

    CONSTRAINT "RecipeStepHeading_pkey" PRIMARY KEY ("id")
);

-- CreateIndex
CREATE INDEX "RecipeIngredientHeading_recipeId_idx" ON "RecipeIngredientHeading"("recipeId");

-- CreateIndex
CREATE INDEX "RecipeStepHeading_recipeId_idx" ON "RecipeStepHeading"("recipeId");

-- AddForeignKey
ALTER TABLE "RecipeIngredientHeading" ADD CONSTRAINT "RecipeIngredientHeading_recipeId_fkey" FOREIGN KEY ("recipeId") REFERENCES "Recipe"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "RecipeStepHeading" ADD CONSTRAINT "RecipeStepHeading_recipeId_fkey" FOREIGN KEY ("recipeId") REFERENCES "Recipe"("id") ON DELETE CASCADE ON UPDATE CASCADE;
