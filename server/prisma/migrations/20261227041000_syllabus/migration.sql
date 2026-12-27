-- Restore teaching constraints with the graph, separately from private design drafts.
ALTER TABLE "Tree" ADD COLUMN "syllabus" JSONB;
