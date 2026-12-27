INSERT INTO "User"(id,email,"passwordHash",name,role,"updatedAt")
VALUES ('teacher','instructor@example.test','-','Instructor','teacher',now()),
('learner','learner@example.test','-','Learner','student',now());
INSERT INTO "Tree"(id,title,"updatedAt") VALUES ('migration-test','Test',now());
INSERT INTO "Node"(id,title,"treeId",metadata,"updatedAt")
VALUES ('old1','Known','migration-test','{"status":"mastered"}',now()),
('old2','Unknown','migration-test','{"status":"mastered"}',now()),
('old3','Partial','migration-test','{"status":"mastered"}',now());
INSERT INTO "AssessmentQuestion"(id,"nodeId",prompt,options,"correctOptionIndex",difficulty,status,"generationMode","createdBy","updatedAt")
SELECT x,n,'question','["a","b","c","d"]',0,'medium',s,'manual','review',now() FROM
(VALUES ('q1','old1','approved'),('q2','old1','draft'),('q3','old3','approved'),('q4','old3','approved')) v(x,n,s);
INSERT INTO "AssessmentAttempt"(id,"nodeId","questionId","userId","selectedOptionIndex","isCorrect",status)
SELECT 'attempt-'||q.id||u.id, q."nodeId",q.id,u.id,0,true,'passed' FROM "AssessmentQuestion" q CROSS JOIN "User" u WHERE q.id='q1' OR q.id='q3';

INSERT INTO "Tree"(id,title,"updatedAt") VALUES ('empty','Unused',now());
INSERT INTO "Course"(id,title,"ownerUserId","officialTreeId","updatedAt")
VALUES ('taught','Taught','teacher','migration-test',now()),('draft','New','teacher','empty',now());
UPDATE "Tree" SET "courseId"='taught' WHERE id='migration-test';
UPDATE "Tree" SET "courseId"='draft' WHERE id='empty';
