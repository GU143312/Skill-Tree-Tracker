# Backend Architecture and Data Flow

## Scope

This appendix summarizes the backend design choices that support the final
submission requirements: server-authoritative DAG validation, role-aware course
forking, assessment workflow persistence, and real-time collaboration
persistence.

## Module Architecture

```mermaid
flowchart LR
  Client[React client]
  Auth[AuthController / AuthService]
  Courses[CourseController / CourseService]
  Trees[TreeController / TreeService]
  Assess[AssessmentController / AssessmentService]
  Collab[HocusPocusService]
  Prisma[PrismaService]
  DB[(PostgreSQL)]
  AI[Claude / Gemini providers]

  Client --> Auth
  Client --> Courses
  Client --> Trees
  Client --> Assess
  Client --> Collab

  Auth --> Prisma
  Courses --> Prisma
  Trees --> Prisma
  Assess --> Prisma
  Collab --> Prisma
  Assess --> AI
  Prisma --> DB
```

## DAG Edge Write Flow

```mermaid
sequenceDiagram
  participant Client
  participant TreeController
  participant TreeService
  participant Prisma
  participant DB as PostgreSQL

  Client->>TreeController: POST /trees/:id/edges
  TreeController->>TreeService: createEdge(user, treeId, source, target)
  TreeService->>Prisma: assert write access and node existence
  TreeService->>Prisma: begin transaction
  Prisma->>DB: pg_advisory_xact_lock(hash(treeId))
  TreeService->>Prisma: recheck node existence in transaction
  TreeService->>DB: recursive CTE checks path target -> source
  alt cycle exists
    TreeService-->>Client: 400 Circular dependency detected
  else acyclic
    TreeService->>Prisma: insert Edge
    TreeService-->>Client: 201 Edge
  end
```

## Key Decisions

1. DAG integrity is enforced on the server, not only in the UI.
2. Edge creation uses a tree-scoped PostgreSQL advisory transaction lock, so
   concurrent edge writes for the same tree are serialized.
3. Cycle detection uses a recursive CTE from the proposed target node back
   toward the proposed source node.
4. Permission and node existence are checked before the transaction for clear
   user errors, then node existence is rechecked inside the locked transaction.
5. Prisma migrations are used in CI with `prisma migrate deploy`; `db push` is
   reserved for local schema experiments.

## Algorithm and Consistency Evidence

| Concern | Mechanism | Evidence |
| --- | --- | --- |
| Cycle prevention | Recursive graph traversal checks whether the proposed target can already reach the proposed source before inserting an edge. This is equivalent to a DFS reachability check and is implemented as a PostgreSQL recursive CTE. | `server/src/tree/tree.service.ts`, `server/src/tree/tree.service.spec.ts` |
| Self-edge rejection | `sourceNodeId === targetNodeId` is treated as an immediate cycle and returns a `400` response. | `server/src/tree/tree.service.spec.ts` |
| Concurrent opposite edges | Edge writes for the same tree are serialized with `pg_advisory_xact_lock(hashtextextended(treeId, 0))`, so two simultaneous requests cannot both pass cycle validation against stale graph state. | `server/test/tree-flow.e2e-spec.ts` |
| Node ownership consistency | Node membership is checked before the transaction for user-facing errors and rechecked inside the locked transaction before cycle detection and insertion. | `server/src/tree/tree.service.ts`, `server/src/tree/tree.service.spec.ts` |
| Fuzz/property-style validation | The fuzz test runs 160 deterministic randomized edge attempts and verifies the graph remains acyclic after every accepted or rejected operation. | `server/src/tree/tree.fuzz.spec.ts` |
| Database constraint mapping | Duplicate edge and invalid foreign key errors are mapped from Prisma errors into controlled `400` responses. | `server/src/tree/tree.service.spec.ts` |

Validation commands used for the final Member 1 hardening pass:

```bash
npm test -- tree.service.spec.ts tree.fuzz.spec.ts --runInBand
NODE_OPTIONS=--trace-deprecation npm run test:e2e -- --runInBand
```

## Evidence

Relevant implementation and tests:

- `server/src/tree/tree.service.ts`
- `server/src/tree/tree.service.spec.ts`
- `server/src/tree/tree.fuzz.spec.ts`
- `server/test/tree-flow.e2e-spec.ts`
- `.github/workflows/ci.yml`
