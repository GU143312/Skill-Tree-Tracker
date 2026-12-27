ALTER TABLE "Tree" ADD COLUMN "contentRevision" INTEGER NOT NULL DEFAULT 0;
UPDATE "Tree" SET "contentRevision" = "revision";

-- Existing live courses move to staged editing. Finish pending v1.2 reviews
-- in the classic editor before adopting a design draft. Keep large graphs
-- accessible even if they exceed the design document limits.
UPDATE "Course" AS c SET "studio" = TRUE
WHERE c."status" = 'published'
  AND (SELECT count(*) FROM "Node" AS n WHERE n."treeId" = c."officialTreeId" AND n."archivedAt" IS NULL) <= 150
  AND NOT EXISTS (
    SELECT 1 FROM "Node" AS n
    WHERE n."treeId" = c."officialTreeId" AND n."archivedAt" IS NULL AND (
      n."pendingVersion" IS NOT NULL OR
      (SELECT count(*) FROM "Edge" AS e WHERE e."targetNodeId" = n.id) > 100 OR
      EXISTS (
        SELECT 1 FROM "AssessmentQuestion" AS q
        WHERE q."nodeId" = n.id AND q.version = n."quizVersion" AND q.status = 'approved'
        HAVING count(*) > 40 OR bool_or(
          length(q.prompt) > 5000 OR
          EXISTS (SELECT 1 FROM jsonb_array_elements_text(
            CASE WHEN jsonb_typeof(q.options) = 'array' THEN q.options ELSE '[]'::jsonb END
          ) AS answer(value) WHERE length(answer.value) > 3000)
        )
      )
    )
  );
