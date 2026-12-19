-- CreateEnum
CREATE TYPE "UnitSystem" AS ENUM ('IMPERIAL', 'METRIC');

-- AlterTable
ALTER TABLE "InstanceModule" ADD COLUMN "unitSystem" "UnitSystem";
