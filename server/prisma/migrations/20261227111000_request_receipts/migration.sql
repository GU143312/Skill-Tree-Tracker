BEGIN;
-- No inferred IDs for pre-upgrade attempts. Repeated mistakes can be intentional.
ALTER TABLE "AssessmentAttempt" ADD COLUMN "requestId" TEXT, ADD COLUMN "receipt" JSONB;
CREATE UNIQUE INDEX "AssessmentAttempt_userId_requestId_key" ON "AssessmentAttempt"("userId", "requestId");
ALTER TABLE "AssessmentQuestion" ADD COLUMN "generationInfo" JSONB;
COMMIT;
