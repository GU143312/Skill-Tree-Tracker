-- CreateTable
CREATE TABLE "ProjectDraft" (
    "nodeId" TEXT NOT NULL,
    "studentId" TEXT NOT NULL,
    "taskKey" TEXT NOT NULL,
    "revision" INTEGER NOT NULL DEFAULT 1,
    "spec" JSONB NOT NULL,
    "content" JSONB NOT NULL,
    "updatedAt" TIMESTAMP(3) NOT NULL,

    CONSTRAINT "ProjectDraft_pkey" PRIMARY KEY ("studentId","nodeId","taskKey")
);

-- CreateTable
CREATE TABLE "ProjectSubmission" (
    "id" TEXT NOT NULL,
    "nodeId" TEXT NOT NULL,
    "studentId" TEXT NOT NULL,
    "taskKey" TEXT NOT NULL,
    "version" INTEGER NOT NULL,
    "draftRevision" INTEGER NOT NULL,
    "requestId" TEXT NOT NULL,
    "content" JSONB NOT NULL,
    "spec" JSONB NOT NULL,
    "submittedAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "ProjectSubmission_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "ProjectReview" (
    "submissionId" TEXT NOT NULL,
    "reviewerId" TEXT NOT NULL,
    "requestId" TEXT NOT NULL,
    "outcome" TEXT NOT NULL,
    "scores" INTEGER[],
    "feedback" TEXT NOT NULL,
    "checkedInClass" BOOLEAN NOT NULL DEFAULT false,
    "reviewedAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "ProjectReview_pkey" PRIMARY KEY ("submissionId")
);

-- CreateIndex
CREATE INDEX "ProjectDraft_nodeId_idx" ON "ProjectDraft"("nodeId");

-- CreateIndex
CREATE INDEX "ProjectSubmission_nodeId_taskKey_submittedAt_idx" ON "ProjectSubmission"("nodeId", "taskKey", "submittedAt");

-- CreateIndex
CREATE UNIQUE INDEX "ProjectSubmission_studentId_nodeId_taskKey_version_key" ON "ProjectSubmission"("studentId", "nodeId", "taskKey", "version");

-- CreateIndex
CREATE UNIQUE INDEX "ProjectSubmission_studentId_requestId_key" ON "ProjectSubmission"("studentId", "requestId");

-- CreateIndex
CREATE UNIQUE INDEX "ProjectReview_reviewerId_requestId_key" ON "ProjectReview"("reviewerId", "requestId");

-- AddForeignKey
ALTER TABLE "ProjectDraft" ADD CONSTRAINT "ProjectDraft_nodeId_fkey" FOREIGN KEY ("nodeId") REFERENCES "Node"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "ProjectDraft" ADD CONSTRAINT "ProjectDraft_studentId_fkey" FOREIGN KEY ("studentId") REFERENCES "User"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "ProjectSubmission" ADD CONSTRAINT "ProjectSubmission_nodeId_fkey" FOREIGN KEY ("nodeId") REFERENCES "Node"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "ProjectSubmission" ADD CONSTRAINT "ProjectSubmission_studentId_fkey" FOREIGN KEY ("studentId") REFERENCES "User"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "ProjectReview" ADD CONSTRAINT "ProjectReview_submissionId_fkey" FOREIGN KEY ("submissionId") REFERENCES "ProjectSubmission"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "ProjectReview" ADD CONSTRAINT "ProjectReview_reviewerId_fkey" FOREIGN KEY ("reviewerId") REFERENCES "User"("id") ON DELETE RESTRICT ON UPDATE CASCADE;
-- No edits to v1.3 tables or existing rows.
ALTER TABLE "ProjectDraft" ADD CONSTRAINT "ProjectDraft_revision_positive" CHECK ("revision" > 0);
ALTER TABLE "ProjectSubmission" ADD CONSTRAINT "ProjectSubmission_versions_positive" CHECK ("version" > 0 AND "draftRevision" > 0);
ALTER TABLE "ProjectReview" ADD CONSTRAINT "ProjectReview_outcome_valid"
CHECK ("outcome" IN ('approved', 'revise') AND ("outcome" <> 'revise' OR length(btrim("feedback")) > 0) AND "scores" IS NOT NULL AND cardinality("scores") BETWEEN 1 AND 10);
