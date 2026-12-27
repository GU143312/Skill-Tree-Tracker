BEGIN;
-- AlterTable
ALTER TABLE "Tree" ADD COLUMN     "revision" INTEGER NOT NULL DEFAULT 0;

-- AlterTable
ALTER TABLE "Node" ADD COLUMN     "archivedAt" TIMESTAMP(3),
ADD COLUMN     "editRevision" INTEGER NOT NULL DEFAULT 0,
ADD COLUMN     "keepMastery" BOOLEAN NOT NULL DEFAULT false,
ADD COLUMN     "manualLocked" BOOLEAN NOT NULL DEFAULT false,
ADD COLUMN     "pendingVersion" INTEGER,
ADD COLUMN     "positionRevision" INTEGER NOT NULL DEFAULT 0,
ADD COLUMN     "quizVersion" INTEGER NOT NULL DEFAULT 1;

-- AlterTable
ALTER TABLE "AssessmentQuestion" ADD COLUMN     "batchId" TEXT,
ADD COLUMN     "batchIndex" INTEGER,
ADD COLUMN     "version" INTEGER NOT NULL DEFAULT 1;

-- CreateTable
CREATE TABLE "TreeSnapshot" (
    "id" TEXT NOT NULL,
    "treeId" TEXT NOT NULL,
    "revision" INTEGER NOT NULL,
    "name" TEXT NOT NULL,
    "createdBy" TEXT NOT NULL,
    "data" JSONB NOT NULL,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "TreeSnapshot_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "LearningCompletion" (
    "userId" TEXT NOT NULL,
    "nodeId" TEXT NOT NULL,
    "version" INTEGER NOT NULL,
    "reason" TEXT NOT NULL,
    "completedAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "LearningCompletion_pkey" PRIMARY KEY ("userId","nodeId","version")
);

-- CreateIndex
CREATE INDEX "TreeSnapshot_treeId_createdAt_idx" ON "TreeSnapshot"("treeId", "createdAt");

-- CreateIndex
CREATE INDEX "LearningCompletion_nodeId_version_idx" ON "LearningCompletion"("nodeId", "version");


-- CreateIndex
CREATE INDEX "Node_treeId_archivedAt_idx" ON "Node"("treeId", "archivedAt");

-- CreateIndex
CREATE INDEX "AssessmentQuestion_nodeId_version_status_idx" ON "AssessmentQuestion"("nodeId", "version", "status");

-- CreateIndex
CREATE UNIQUE INDEX "AssessmentQuestion_nodeId_batchId_batchIndex_key" ON "AssessmentQuestion"("nodeId", "batchId", "batchIndex");

-- CreateIndex
CREATE INDEX "AssessmentAttempt_userId_nodeId_createdAt_idx" ON "AssessmentAttempt"("userId", "nodeId", "createdAt");

-- AddForeignKey
ALTER TABLE "TreeSnapshot" ADD CONSTRAINT "TreeSnapshot_treeId_fkey" FOREIGN KEY ("treeId") REFERENCES "Tree"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "LearningCompletion" ADD CONSTRAINT "LearningCompletion_userId_fkey" FOREIGN KEY ("userId") REFERENCES "User"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "LearningCompletion" ADD CONSTRAINT "LearningCompletion_nodeId_fkey" FOREIGN KEY ("nodeId") REFERENCES "Node"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- Existing drafts did not distinguish new courses from published ones.
-- Preserve visibility for classes with recorded activity only.
UPDATE "Course" c SET status = 'published'
WHERE c.status = 'draft' AND EXISTS (
  SELECT 1 FROM "Node" n JOIN "AssessmentAttempt" a ON a."nodeId" = n.id
  JOIN "Tree" t ON t.id = n."treeId"
  WHERE n."treeId" = c."officialTreeId" AND t."isPublic"
);
UPDATE "Tree" t SET "isPublic" = false
FROM "Course" c WHERE c."officialTreeId" = t.id AND c.status <> 'published';

-- A shared metadata.status never proves who passed. Use only evidence for a real
-- learner who passed every published question at this exact node. Preserve the
-- original JSON for reconciliation and do not import teacher previews.
WITH required AS (
  SELECT "nodeId", count(*) AS total FROM "AssessmentQuestion"
  WHERE status = 'approved' GROUP BY "nodeId"
), passes AS (
  SELECT a."userId", a."nodeId", a."questionId", min(a."createdAt") AS passed
  FROM "AssessmentAttempt" a
  JOIN "User" u ON u.id = a."userId" AND u.role = 'student'
  JOIN "AssessmentQuestion" q ON q.id = a."questionId" AND q."nodeId" = a."nodeId"
  WHERE a."isCorrect" AND q.status = 'approved'
  GROUP BY a."userId", a."nodeId", a."questionId"
)
INSERT INTO "LearningCompletion" ("userId","nodeId",version,reason,"completedAt")
SELECT p."userId", p."nodeId", 1, 'assessment', max(p.passed)
FROM passes p JOIN required r ON r."nodeId" = p."nodeId"
GROUP BY p."userId", p."nodeId", r.total HAVING count(*) = r.total;

-- Move unapproved material to a separate edition without publishing it.
UPDATE "AssessmentQuestion" SET version = 2 WHERE status = 'draft';
UPDATE "Node" n SET "pendingVersion" = 2
WHERE EXISTS (SELECT 1 FROM "AssessmentQuestion" q WHERE q."nodeId"=n.id AND q.version=2);
COMMIT;
