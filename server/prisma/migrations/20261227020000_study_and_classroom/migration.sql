BEGIN;
-- AlterTable
ALTER TABLE "AssessmentQuestion" ADD COLUMN     "explanation" TEXT,
ADD COLUMN     "hint" TEXT;

-- AlterTable
ALTER TABLE "Course" ADD COLUMN     "audience" TEXT NOT NULL DEFAULT 'open';

-- AlterTable
ALTER TABLE "CourseStudentPermission" ADD COLUMN     "groupId" TEXT;

-- CreateTable
CREATE TABLE "CourseGroup" (
    "id" TEXT NOT NULL,
    "courseId" TEXT NOT NULL,
    "name" TEXT NOT NULL,
    "targetDate" DATE,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updatedAt" TIMESTAMP(3) NOT NULL,

    CONSTRAINT "CourseGroup_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "LessonStudy" (
    "userId" TEXT NOT NULL,
    "nodeId" TEXT NOT NULL,
    "note" TEXT NOT NULL DEFAULT '',
    "bookmarked" BOOLEAN NOT NULL DEFAULT false,
    "revision" INTEGER NOT NULL DEFAULT 0,
    "viewedAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "LessonStudy_pkey" PRIMARY KEY ("userId","nodeId")
);

-- CreateTable
CREATE TABLE "StudyGoal" (
    "userId" TEXT NOT NULL,
    "treeId" TEXT NOT NULL,
    "nodeId" TEXT NOT NULL,
    "updatedAt" TIMESTAMP(3) NOT NULL,

    CONSTRAINT "StudyGoal_pkey" PRIMARY KEY ("userId","treeId")
);

-- CreateIndex
CREATE UNIQUE INDEX "CourseGroup_courseId_name_key" ON "CourseGroup"("courseId", "name");

-- CreateIndex
CREATE INDEX "LessonStudy_userId_viewedAt_idx" ON "LessonStudy"("userId", "viewedAt");

-- CreateIndex
CREATE INDEX "LessonStudy_nodeId_idx" ON "LessonStudy"("nodeId");

-- CreateIndex
CREATE INDEX "StudyGoal_treeId_idx" ON "StudyGoal"("treeId");

-- CreateIndex
CREATE INDEX "StudyGoal_nodeId_idx" ON "StudyGoal"("nodeId");

-- CreateIndex
CREATE INDEX "AssessmentAttempt_questionId_userId_createdAt_idx" ON "AssessmentAttempt"("questionId", "userId", "createdAt");

-- CreateIndex
CREATE INDEX "Course_ownerUserId_createdAt_idx" ON "Course"("ownerUserId", "createdAt");

-- CreateIndex
CREATE INDEX "Course_status_audience_createdAt_idx" ON "Course"("status", "audience", "createdAt");

-- CreateIndex
CREATE INDEX "CourseStudentPermission_groupId_idx" ON "CourseStudentPermission"("groupId");

-- AddForeignKey
ALTER TABLE "CourseGroup" ADD CONSTRAINT "CourseGroup_courseId_fkey" FOREIGN KEY ("courseId") REFERENCES "Course"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "CourseStudentPermission" ADD CONSTRAINT "CourseStudentPermission_groupId_fkey" FOREIGN KEY ("groupId") REFERENCES "CourseGroup"("id") ON DELETE SET NULL ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "LessonStudy" ADD CONSTRAINT "LessonStudy_userId_fkey" FOREIGN KEY ("userId") REFERENCES "User"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "LessonStudy" ADD CONSTRAINT "LessonStudy_nodeId_fkey" FOREIGN KEY ("nodeId") REFERENCES "Node"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "StudyGoal" ADD CONSTRAINT "StudyGoal_userId_fkey" FOREIGN KEY ("userId") REFERENCES "User"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "StudyGoal" ADD CONSTRAINT "StudyGoal_treeId_fkey" FOREIGN KEY ("treeId") REFERENCES "Tree"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "StudyGoal" ADD CONSTRAINT "StudyGoal_nodeId_fkey" FOREIGN KEY ("nodeId") REFERENCES "Node"("id") ON DELETE CASCADE ON UPDATE CASCADE;
ALTER TABLE "Course" ADD CONSTRAINT "Course_audience_check" CHECK ("audience" IN ('open','enrolled'));
COMMIT;
