-- Teacher-local names can coincide. Login identity remains unchanged.
ALTER TABLE "CourseStudentPermission" ADD COLUMN "rosterName" TEXT;
