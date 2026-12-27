-- Skill Tree Tracker · synthetic SQLite exercise. Run once in a new database.
PRAGMA foreign_keys = ON;
CREATE TABLE books (id INTEGER PRIMARY KEY, title TEXT NOT NULL);
CREATE TABLE readers (id INTEGER PRIMARY KEY, name TEXT NOT NULL);
CREATE TABLE loans (
  id INTEGER PRIMARY KEY,
  reader_id INTEGER NOT NULL REFERENCES readers(id),
  book_id INTEGER NOT NULL REFERENCES books(id)
);
INSERT INTO books VALUES (101, '城市地图'), (102, '观鸟笔记');
INSERT INTO readers VALUES (201, '小林'), (202, '阿宁');
INSERT INTO loans VALUES (1, 201, 101), (2, 202, 101), (3, 201, 102);
