-- Preserve existing viewedAt evidence. New note/check-only rows explicitly
-- opt out until their first real lesson visit.
ALTER TABLE "LessonStudy" ADD COLUMN "hasVisit" BOOLEAN NOT NULL DEFAULT true;
