BEGIN;
-- Preserve existing question IDs, grading versions, attempts and completion times.
-- Old versions have no proven relationship to other scores, so give each its own key.
ALTER TABLE "AssessmentQuestion" ADD COLUMN "itemKey" TEXT;
UPDATE "AssessmentQuestion" SET "itemKey" = gen_random_uuid()::text;
ALTER TABLE "AssessmentQuestion" ALTER COLUMN "itemKey" SET NOT NULL;
CREATE UNIQUE INDEX "AssessmentQuestion_nodeId_version_itemKey_key" ON "AssessmentQuestion"("nodeId", "version", "itemKey");
ALTER TABLE "Node" ADD COLUMN "quizPresentation" JSONB;

CREATE TABLE "LessonCheckVersion" (
    "userId" TEXT NOT NULL,
    "nodeId" TEXT NOT NULL,
    "taskKey" TEXT NOT NULL,
    "response" JSONB NOT NULL,
    "updatedAt" TIMESTAMP(3),
    CONSTRAINT "LessonCheckVersion_pkey" PRIMARY KEY ("userId","nodeId","taskKey"),
    CONSTRAINT "LessonCheckVersion_userId_nodeId_fkey" FOREIGN KEY ("userId","nodeId")
        REFERENCES "LessonStudy"("userId","nodeId") ON DELETE CASCADE ON UPDATE CASCADE
);
-- Keep only actual saved checks. Nothing is inferred for overwritten responses.
INSERT INTO "LessonCheckVersion" ("userId","nodeId","taskKey","response")
SELECT "userId","nodeId", encode(sha256(convert_to("selfCheck"->>'signature', 'UTF8')), 'hex'),
       "selfCheck"
FROM "LessonStudy"
WHERE jsonb_typeof("selfCheck"->'signature') = 'string';
COMMIT;
