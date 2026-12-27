-- Preserve v1.2 evidence verbatim. A missing source time means unknown, never "now".
ALTER TABLE "LearningCompletion" ADD COLUMN "carriedFrom" TIMESTAMP(3);
ALTER TABLE "AssessmentQuestion" ADD COLUMN "batchSignature" TEXT;
ALTER TABLE "Node" ADD COLUMN "impactRevision" INTEGER NOT NULL DEFAULT 0;
