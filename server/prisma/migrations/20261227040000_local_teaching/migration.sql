-- AlterTable
ALTER TABLE "AssessmentQuestion" ADD COLUMN     "choiceFeedback" JSONB;

-- AlterTable
ALTER TABLE "Course" ADD COLUMN     "sourceKey" TEXT,
ADD COLUMN     "sourceVersion" TEXT,
ADD COLUMN     "studio" BOOLEAN NOT NULL DEFAULT false,
ADD COLUMN     "timeZone" TEXT NOT NULL DEFAULT 'Asia/Shanghai',
ADD COLUMN     "trackingSince" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP;

-- AlterTable
ALTER TABLE "LessonStudy" ADD COLUMN     "checkRevision" INTEGER NOT NULL DEFAULT 0,
ADD COLUMN     "selfCheck" JSONB;

-- CreateTable
CREATE TABLE "CourseDesign" (
    "id" TEXT NOT NULL,
    "courseId" TEXT NOT NULL,
    "authorUserId" TEXT NOT NULL,
    "baseRevision" INTEGER NOT NULL,
    "revision" INTEGER NOT NULL DEFAULT 1,
    "data" JSONB NOT NULL,
    "updatedAt" TIMESTAMP(3) NOT NULL,

    CONSTRAINT "CourseDesign_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "LessonDay" (
    "userId" TEXT NOT NULL,
    "nodeId" TEXT NOT NULL,
    "day" TEXT NOT NULL,
    "firstAt" TIMESTAMP(3) NOT NULL,
    "lastAt" TIMESTAMP(3) NOT NULL,

    CONSTRAINT "LessonDay_pkey" PRIMARY KEY ("userId","nodeId","day")
);

-- CreateIndex
CREATE UNIQUE INDEX "CourseDesign_courseId_key" ON "CourseDesign"("courseId");

-- CreateIndex
CREATE INDEX "LessonDay_userId_day_idx" ON "LessonDay"("userId", "day");

-- CreateIndex
CREATE INDEX "LessonDay_nodeId_idx" ON "LessonDay"("nodeId");

-- CreateIndex
CREATE UNIQUE INDEX "Course_ownerUserId_sourceKey_key" ON "Course"("ownerUserId", "sourceKey");

-- AddForeignKey
ALTER TABLE "CourseDesign" ADD CONSTRAINT "CourseDesign_courseId_fkey" FOREIGN KEY ("courseId") REFERENCES "Course"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "CourseDesign" ADD CONSTRAINT "CourseDesign_authorUserId_fkey" FOREIGN KEY ("authorUserId") REFERENCES "User"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "LessonDay" ADD CONSTRAINT "LessonDay_userId_fkey" FOREIGN KEY ("userId") REFERENCES "User"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "LessonDay" ADD CONSTRAINT "LessonDay_nodeId_fkey" FOREIGN KEY ("nodeId") REFERENCES "Node"("id") ON DELETE CASCADE ON UPDATE CASCADE;
