# BSAI301 Project Final Report

## Skill Tree Tracker Pro

May 4, 2026  
Section: EX1  
Team ID: Team 3  

Team Members:

- Gu Lantian (1230003640)
- Wang Minglei (1230003231)
- Liu Chang (1230003652)
- Zhang Peng (1230014210)

## 1 Project Introduction and Motivation

### Problem Context

Most mainstream learning management systems present course content as linear modules, weekly folders, or topic lists. This structure is easy to publish, but it does not accurately represent how many technical subjects are actually learned. In programming, data science, and software engineering, concepts depend on prerequisite relationships: students should understand variables before functions, functions before React state, and React state before more advanced concepts such as Hooks or effect management. A linear list hides those dependencies and makes it difficult for both students and instructors to understand where learning bottlenecks originate.

This mismatch creates what our team repeatedly described as a visibility gap. Students often know that they are “behind,” but they do not clearly see which prerequisite concept caused the problem. Instructors can see final outcomes such as wrong answers or incomplete homework, but they cannot easily observe the intermediate structure of the learner’s knowledge path. In collaborative or remote teaching contexts, this gap becomes more serious because the teacher has even less direct visibility into how students connect concepts over time.

Skill Tree Tracker Pro was designed as a software engineering response to that problem. Instead of modeling a course as a flat sequence, the system models it as a directed acyclic graph (DAG), where each node represents a skill and each edge represents a prerequisite dependency. The graph becomes a shared workspace rather than a static syllabus. Teachers can author and refine the official course path, students can inspect the dependency structure, and both sides can interact with the same learning model in a more transparent way.

### Motivation and Importance

The project matters for both pedagogical and engineering reasons. From a teaching perspective, a DAG-based representation provides a clearer explanation of progression than a traditional chapter list. Students can see which concepts are locked, which are available, and which are already mastered. Teachers can focus intervention on the specific prerequisite chain that is blocking progress instead of only reacting after failure. This makes the platform particularly suitable for technical subjects with layered knowledge dependencies.

From a system-design perspective, the project is interesting because it combines several non-trivial concerns in one product. It is not only a visualization tool. It must also support real-time multi-user editing, strict graph integrity under concurrency, role-based access control, and assessment workflows that remain usable even when external AI services are unstable. The project therefore became an engineering exercise in integrating collaborative editing, backend validation, persistence, testing, and graceful degradation into one coherent system.

The final motivation became even clearer as the project evolved. Our team realized that reliable teaching workflows should not depend on a single optimistic path. For example, AI-generated assessment questions are helpful, but the teaching workflow should not stop if an AI provider times out, returns invalid data, or is temporarily unavailable. That insight shaped the final product into a more resilient platform: AI is used to improve efficiency, while teacher review and fallback paths preserve continuity.

### Target Users and Project Goal

The primary users of the delivered system are teachers and students.

- Teachers need to create and manage courses, edit the official skill tree, approve assessment questions, and monitor progression through a structured dependency graph.
- Students need to understand learning progression, inspect the official tree, complete approved assessments to unlock downstream skills, participate in official-tree editing only when the teacher explicitly grants permission, and in the broader backend design optionally maintain a private personal branch cloned from the official tree.

In the original proposal, “course designers” were treated as a distinct stakeholder group. In the delivered scope, that design-oriented workflow was consolidated into the teacher-facing workflow rather than kept as a separate runtime role. This change simplified the role model without removing the functionality: teachers can still generate and import AI-assisted course outlines, but the system now exposes that capability inside the teacher workflow rather than through a separate deployed user role.

The overall goal of the project was to build a real-time collaborative learning path platform that:

1. visualizes course knowledge as a DAG rather than a linear list;
2. supports official-tree collaboration, student personal branches, and clear role boundaries;
3. preserves graph integrity under concurrent edits;
4. supports assessment generation, review, and progression updates; and
5. remains usable when network conditions or AI providers are unreliable.

## 2 Finalized Requirements and Delivered Scope

### Finalized User Requirements

The finalized user requirements below reflect our end-of-project understanding of what users actually needed from the delivered system.

- `UR-1: Visual progression transparency.` Students must be able to understand learning dependencies through an interactive graph and see whether each node is locked, available, or mastered. This is the direct response to the “visibility gap” identified in the project motivation.
- `UR-2: Shared course authoring with role control.` Teachers must be able to maintain an official course tree, while the system clearly distinguishes read-only and editable access for different users. This requirement became more important as the project evolved from a pure canvas prototype into a course-oriented platform.
- `UR-3: Teacher-controlled student participation with optional personal branching.` Students must be able to access the official tree safely, while teachers retain control over whether students can only view it or can also edit it collaboratively. In addition, the current backend and data model support a student-owned personal branch cloned from a public official tree. In practice, the main frontend dashboard currently emphasizes the official-tree path more strongly than the personal-branch path.
- `UR-4: Reliable assessment workflow.` Teachers need a practical way to generate, review, approve, and deliver assessment questions tied to specific skill nodes. Students need to answer approved questions and receive meaningful progression updates.
- `UR-5: Non-blocking AI assistance.` Users should benefit from AI-generated content when providers are available, but the workflow should degrade gracefully to manual or mock-supported modes when AI is unavailable. This requirement emerged as a core engineering lesson during development.
- `UR-6: Efficient initial tree creation.` Teachers need a faster way to bootstrap a course structure than manually creating every node from scratch. The delivered system addresses this through AI-assisted course outline generation and draft import.

### Core Functional Requirements

- `FR-1: Token-based authentication and role-aware course access.` The system must support login, registration, access-token based identity, and teacher/student role separation so that different workflows can be enforced consistently.
- `FR-2: Official tree management with validated node/edge editing.` Teachers must be able to create courses and manage official trees through node and edge CRUD operations. Every new dependency edge must be validated to prevent cycles.
- `FR-3: Student personal branches plus teacher-managed official-tree permission control.` Students can fork a public official course tree into a personal branch that they own and can edit, while teachers can separately grant or revoke edit permission on the official tree.
- `FR-4: Real-time collaboration and persistence.` Shared canvas state must synchronize across connected clients, survive reconnect events, and support persistence/recovery of collaborative documents.
- `FR-5: Assessment generation, approval, answering, and progression updates.` Teachers must be able to generate draft questions, manually create questions when necessary, approve drafts, and allow students to answer approved questions. Correct answers should update node mastery and unlock downstream nodes.
- `FR-6: AI-assisted course outline generation.` Teachers must be able to request a structured draft tree from topic, difficulty, and duration inputs, then import that draft into the canvas.

### Core Non-Functional Requirements

- `NFR-1: Data integrity under concurrency.` The graph must remain acyclic even when multiple users act at nearly the same time. This requirement is enforced at the backend rather than trusted to the UI alone.
- `NFR-2: Collaboration performance.` Realtime collaboration should feel immediate in normal use. The team adopted a measurable target of `p95 <= 200ms` for synchronization latency and validated it through collaboration scripts.
- `NFR-3: Resilience and graceful degradation.` The system should keep the core teaching workflow usable when external services or connections are unstable. In practice, this means AI generation should degrade to manual-fallback or mock-supported behavior when providers fail, and collaboration state should support reconnect/recovery behavior rather than failing permanently.
- `NFR-4: Maintainability and reproducibility.` The codebase should be modular, testable, and easy to reproduce locally. This requirement is supported through a documented repository structure, Prisma migrations, linting, CI scripts, and seeded demo accounts.
- `NFR-5: Access control and safe workflow boundaries.` Official tree editing, student participation, and assessment approval should follow explicit role and permission rules rather than informal UI conventions.

### What Was Actually Delivered

The delivered system covers the core promised workflow, but some deployment and scale-related areas remain incomplete or require teammate-supplied evidence.

| Requirement / Feature | Planned Scope | Delivered Status | Notes |
| --- | --- | --- | --- |
| Role-aware authentication | Teacher/student login and protected routes | Delivered | Implemented through backend auth service, JWT guard, and frontend login/dashboard flow. |
| Course creation and official tree management | Teachers create courses and manage official trees | Delivered | Official tree is created together with the course and exposed through the dashboard workflow. |
| DAG-based node and edge editing | CRUD on nodes/edges with cycle prevention | Delivered | Backend rejects circular dependencies and serializes concurrent edge writes on the same tree. |
| Student access and teacher-managed edit permission on official tree | Students view the official tree safely and participate only when authorized | Delivered | The current frontend workflow clearly exposes official-tree access with teacher-controlled edit permission. |
| Student personal fork workflow | Personal branch separated from official tree | Partial | Backend route/service support, Prisma relations, and e2e coverage are implemented for personal branches, but the main frontend dashboard does not currently expose a dedicated personal-branch entry point. |
| Student permission on official tree | Teacher-granted edit permission | Delivered | Permission records are stored per course and student. |
| Realtime collaboration | Shared canvas synchronization | Delivered | Yjs/HocusPocus synchronization, awareness/presence, reconnect recovery, and persistence path are implemented. |
| Assessment workflow | Generate, approve, answer, unlock | Delivered | AI-generated draft questions, teacher approval, manual question creation, and student answering are implemented. |
| AI fallback path | Manual or mock continuity when provider fails | Delivered | Claude/Gemini fallback, manual-fallback, and mock generation paths are implemented and tested. |
| AI course outline generation | Generate draft tree and import | Delivered | Teachers can generate a draft outline and import it into the tree in append/replace mode. |
| Public production deployment evidence | Online hosted environment and deployment narrative | Partial / teammate input required | Code contains deployment-oriented preparation, including `/collab` proxy compatibility work, but the live Railway environment was not accessible from this workspace and is not independently verified in this draft. |
| Formal production-scale load benchmark | Large-scale throughput/stress validation | Not delivered | Current collaboration evidence is strong for demo/local/LAN validation, not for production-scale public traffic. |
| Full undo/redo across all graph-edit semantics | Rich editing history for all operations | Partial | `TreeWorkspace` maintains local snapshot history stacks and undo/redo controls, but this is a frontend-local history mechanism rather than a formal multi-user operation log across every backend mutation. |

The delivered scope also includes some meaningful evolution from the original proposal:

1. The original proposal emphasized a separate “course designer” role. The final runtime system instead consolidates outline generation into the teacher workflow, reducing role complexity while keeping the capability.
2. The proposal assumed a single Gemini-based generation path. The delivered system generalized this into Claude/Gemini provider orchestration with fallback and manual continuity, which is a stronger reliability design.
3. The final product adds a more explicit course dashboard, course deletion workflow, and student permission management than were emphasized in the proposal.
4. The current codebase contains both teacher-managed official-tree collaboration and a student personal-branch model. In practice, the official-tree path is the more polished frontend workflow, while the personal-branch path is stronger at the backend/API and data-isolation level than at the dashboard-entry level.

## 3 System Architecture and Key Implementation Decisions

### Architecture Overview

Skill Tree Tracker Pro is implemented as a web-based collaborative system with a React/Vite frontend, a NestJS backend, a PostgreSQL database accessed through Prisma, and a HocusPocus/Yjs collaboration channel for realtime shared state. AI-assisted generation is handled by the backend through Claude and Gemini providers.

The frontend is responsible for user interaction, course navigation, the skill-tree canvas, node editing, and assessment-facing UI. The backend is responsible for authoritative business rules: authentication, course ownership, official-tree and personal-tree permissions, assessment persistence, and DAG validation. Realtime canvas synchronization is handled through HocusPocus/Yjs mounted onto the main backend process, while PostgreSQL stores both relational business entities and collaborative document snapshots.

In current `main`, HocusPocus is not exposed as an entirely separate public server. Instead, the backend creates the collaboration server internally and forwards WebSocket upgrade traffic on `/collab` to it. A lightweight `GET /collab` controller and guarded upgrade handling were added to improve compatibility with hosted/proxy environments. A legacy Socket.IO gateway still exists under `/socket.io`, but the main tree-collaboration path is the Yjs/HocusPocus `/collab` route.

This architecture intentionally separates immediate collaborative UI behavior from authoritative domain correctness. Users can interact fluidly with the canvas, but graph integrity and permission decisions are still enforced on the backend. That separation was essential because a purely client-side DAG check would not be safe under concurrent writes.

`[MANUAL ACTION REQUIRED - INSERT FIGURE HERE: overall system architecture diagram. Suggested source: redraw from current code using client/src/App.tsx, server/src/main.ts, server/src/collab/hocuspocus.service.ts, and server/prisma/schema.prisma.]`

### Major Components and Interactions

The major components can be summarized in four layers.

1. `Presentation layer.` The frontend includes `LoginScreen`, `CourseDashboard`, `TreeWorkspace`, and `AssessmentPanel`. These components support authentication, course selection, canvas editing, assessment management, and role-aware interaction.
2. `Application layer.` The backend is organized into `Auth`, `Course`, `Tree`, `Assessment`, `CollabController/HocusPocus`, and a legacy `/socket.io` gateway. These modules expose REST endpoints and coordinate workflow-level operations.
3. `Domain logic layer.` Core business rules are implemented inside backend services. These include role and permission checks, official-tree edit authorization, personal-branch cloning and isolation, DAG validation, assessment approval rules, progression updates, and draft import behavior.
4. `Infrastructure layer.` PostgreSQL and Prisma provide persistent relational storage, while HocusPocus/Yjs manage collaborative document synchronization through `/collab` on the main backend server. Claude and Gemini are external AI providers invoked only by the backend. The repository also includes Docker Compose support for local PostgreSQL-based development.

The interaction flow of the normal system is as follows:

1. A user authenticates and enters the course dashboard.
2. The user selects a course and opens the official tree in a role-appropriate mode. The backend also supports an alternative personal-branch path for students.
3. Tree data is loaded from the REST API as authoritative relational state.
4. Realtime collaboration attaches a Yjs document (`tree:{treeId}`) through HocusPocus on the backend `/collab` path.
5. When the teacher edits dependencies, the frontend sends edge creation requests to the backend.
6. The backend validates permissions, locks the target tree for the transaction, checks whether the proposed edge would create a cycle, and only then persists the edge.
7. Assessment requests are initiated from the frontend, executed by the backend, stored in the database, and surfaced back to the UI as draft or approved questions.
8. If the student-branch workflow is used, the course service clones the public official tree into a private personal tree and subsequent edits remain isolated from the official curriculum.

`[MANUAL ACTION REQUIRED - INSERT FIGURE HERE: layered module diagram derived from current components/controllers/services in client/src/components and server/src.]`

`[MANUAL ACTION REQUIRED - INSERT FIGURE HERE: edge creation / DAG validation sequence diagram based on server/src/tree/tree.service.ts and server/test/tree-flow.e2e-spec.ts.]`

### Key Implementation Decisions and Tradeoffs

`Decision 1: Server-authoritative DAG validation with transaction-scoped locking.`  
This is the most important correctness decision in the project. The tree service does not trust the client to maintain graph validity. Instead, when a new edge is created, the backend acquires a tree-scoped PostgreSQL advisory transaction lock and checks reachability from the proposed target back to the proposed source using a recursive query. If a cycle would be introduced, the request is rejected. This design is more complex than a purely client-side validation, but it provides concurrency-safe integrity.

`Decision 2: Separate authoritative relational data from collaborative Yjs state.`  
Nodes, edges, trees, courses, and assessment entities are stored relationally in PostgreSQL because they represent business facts that need validation, querying, and role-aware control. At the same time, the canvas experience benefits from local-first collaborative synchronization, so Yjs/HocusPocus is used for shared document state and awareness. The tradeoff is architectural complexity: the system must coordinate two complementary data models instead of only one. The benefit is a more fluid collaboration experience without giving up backend authority.

`Decision 3: Human-in-the-loop assessment release.`  
AI-generated questions are not exposed directly to students. They are stored as drafts and require teacher approval before they become answerable. This design directly addresses the quality risk of AI hallucination or off-topic generation. The tradeoff is one extra approval step for the teacher, but the safety and teaching control are worth that cost.

`Decision 4: Provider-priority AI orchestration with graceful degradation.`  
Instead of binding the project to one provider, the final system supports Claude and Gemini, with configurable provider priority, retry-on-timeout behavior, and fallback to manual or mock output. This adds implementation complexity but makes the workflow significantly more reliable during demos and classroom use.

`Decision 5: Keep both personal branches and official-tree permission control, even though the UI emphasizes one path more strongly.`  
The current codebase supports two student participation models: teacher-granted editing on the official tree and student-owned personal branches cloned from the official tree. This preserves flexibility and data isolation, but it also increases workflow complexity because the current dashboard mainly surfaces the official-tree path.

`Decision 6: Mount collaboration on the backend /collab path instead of depending on a separate public websocket service.`  
Recent code changes moved HocusPocus exposure behind the main NestJS HTTP service, added a `GET /collab` fallback controller, restricted the legacy Socket.IO gateway to `/socket.io`, and guarded the upgrade handler against missing `handleConnection()` or runtime crashes. This improves proxy/deployment compatibility, but it also means older scripts and docs that still assume a standalone websocket port now need alignment.

`Decision 7: Teacher/student runtime roles instead of a three-role deployed system.`  
The proposal treated course designers as a separate actor, but the final product merged outline generation into the teacher workflow. This simplified identity management and reduced UI complexity. The tradeoff is that a dedicated designer persona is no longer visible as a separate deployed runtime role, but the main design functionality remains available.

`Tradeoff / Constraint: Deployment evidence is only partially verifiable from this workspace.`  
The codebase clearly contains deployment-aware preparation, including backend binding to `0.0.0.0`, `/collab` proxy-compatibility fixes, guarded websocket upgrade handling, and environment examples. However, the live Railway deployment is owned by a teammate and was not accessible from the current workspace. Therefore, this report draft does not claim independently verified production deployment behavior beyond what is visible in the repository.

`[TEAMMATE INPUT REQUIRED - RAILWAY DEPLOYMENT DETAILS]`  
Use the following structure when the deployment owner fills this section:

- Production backend URL:
- Production collaboration/WebSocket URL:
- Railway services used (backend/database/other):
- Required environment variables configured in Railway:
- Deployment workflow (push-based / manual redeploy / migration steps):
- Production-specific fixes applied in code:
- Evidence to attach in appendix (health check screenshot, Railway service dashboard, deployed URL screenshot):

## 4 Key Features and Normal Workflow

### Major Features

| Feature | Purpose | Description / Why It Matters |
| --- | --- | --- |
| Role-aware login and course dashboard | Separate teacher and student workflows | Users authenticate into different working contexts, enabling safe ownership and permission control instead of a one-size-fits-all UI. |
| Official skill tree editing with DAG validation | Maintain a valid course dependency graph | Teachers can create nodes and prerequisite edges while the backend rejects circular dependencies, preserving graph integrity. |
| Teacher-managed student participation on the official tree | Support safe collaboration without losing teacher control | Students normally access the official tree in a limited mode, while teachers can explicitly grant edit permission when collaborative editing is needed. |
| Student personal branches and data isolation | Support individualized editing without mutating the official curriculum | The backend can clone a public official tree into a student-owned private tree and preserve separation from the teacher-managed official tree. In the current codebase this path is stronger at the API/service level than as a polished dashboard action. |
| Realtime collaboration and presence | Shared editing and awareness | Yjs/HocusPocus synchronizes canvas state across clients and supports reconnect recovery, making the graph a live collaborative workspace. |
| Assessment generation, approval, and progression | Tie learning verification to graph nodes | Teachers can generate or manually create questions, approve them, and students can answer approved items to update mastery and unlock downstream nodes. |
| AI course outline generation and import | Accelerate initial course setup | Teachers can request a structured draft skill tree from topic/difficulty/duration inputs and import it into the working tree. |

The most important product-level feature is not a single screen but the combination of graph modeling, collaboration, and assessment. A static skill tree without collaboration would only be a visualizer. A collaborative canvas without DAG validation would be unsafe for curricular logic. Assessment without node-based progression would be disconnected from the graph. The final system is valuable because these features are integrated into one workflow rather than implemented as separate disconnected tools.

The official tree workflow is especially central. Teachers can create or refine a course graph by adding nodes and dependencies on a shared canvas. When a dependency is added, the backend ensures that the result is still acyclic. This creates a trustworthy curriculum structure rather than a merely editable diagram.

The permission-controlled collaboration workflow is the second major feature. Students can open the official tree safely, while teachers retain explicit control over whether student editing is enabled. This keeps the official curriculum authoritative while still allowing collaborative participation when needed.

The codebase also retains a second student participation model: personal branches. Course service logic, Prisma relations, and e2e tests support cloning a public official tree into a student-owned private tree and keeping that branch isolated from the teacher-managed official tree. Because the current dashboard does not surface this path directly, it is best described as implemented infrastructure with partial end-user exposure rather than as the primary polished UI workflow.

The assessment workflow is the key mechanism that turns the tree from a planning artifact into an interactive learning system. Questions can be AI-generated when providers are available, but they are still subject to teacher approval. When students answer approved questions correctly, the node can move to a mastered state and downstream nodes can be unlocked.

Finally, the AI course outline generation feature helps bridge curriculum planning and course execution. It shortens the time needed to create an initial course structure and makes the system useful not only for running a course but also for bootstrapping one.

### Normal Workflow

The normal system workflow can be described in the following steps.

1. `Login and course selection.` A user logs into the system and lands on the course dashboard. Teachers can create new courses and select official trees. Students can browse courses and open the official tree in read-only mode unless explicit edit permission has been granted.
2. `Teacher creates or refines the official tree.` The teacher opens the official tree, creates new nodes, edits node metadata, and adds prerequisite edges. If an edge would create a cycle, the backend rejects it and the teacher receives immediate feedback.
3. `Student participation modes.` Students open the official tree in a constrained mode by default. When the teacher grants edit permission, students can participate in official-tree editing without the system losing its role boundaries. Separately, the backend supports forking a public course into a private personal branch, although this path is not surfaced as prominently in the current dashboard.
4. `Realtime collaboration and shared updates.` When multiple users are connected to the same tree, canvas changes are synchronized through Yjs/HocusPocus on the backend `/collab` route. The system tracks collaboration state and preserves document snapshots for recovery.
5. `Assessment preparation.` A teacher selects a node and generates assessment questions. If AI generation succeeds, draft questions are returned. If AI generation fails or no provider is configured, the system returns a manual-fallback or mock-supported path so the workflow can continue.
6. `Teacher review and release.` AI-generated draft questions are reviewed and approved by the teacher before students can answer them. Teachers may also create manual questions directly.
7. `Student answering and progression update.` A student answers approved node questions. Correct completion updates the node status and can unlock downstream nodes, making progression explicit inside the graph.
8. `Course initialization via AI draft generation.` When starting or extending a course, a teacher can ask the system to generate a structured draft outline and then import it into the working tree.

`[MANUAL ACTION REQUIRED - INSERT FIGURES HERE: one screenshot of the dashboard, one screenshot of the tree workspace, and one screenshot of the assessment panel.]`

## 5 Testing Strategy and Results

### Testing Strategy / Test Plan

The testing strategy follows the risk profile of the system. The most critical risks were not purely visual bugs; they were integrity and workflow risks. For that reason, the team emphasized backend correctness, concurrency safety, assessment fallback behavior, and collaboration stability in addition to frontend interaction testing.

The testing plan therefore combined several complementary layers:

1. `Backend unit tests` for service-level logic such as DAG validation, permission behavior, AI fallback selection, question approval, and progression updates.
2. `Backend e2e tests` for API-level workflows such as student fork/data isolation, assessment endpoints, course deletion, role/permission behavior, and concurrent edge creation outcomes.
3. `Frontend component and integration tests` for dashboard flows, API helpers, assessment approval behavior, and role-specific interaction states.
4. `Property-style / fuzz testing` for graph integrity under randomized edge creation attempts.
5. `Collaboration script validation` for latency, conflict convergence, offline reconnect recovery, and persistence restart recovery.
6. `Manual validation and workflow-oriented checks` to ensure the normal demo workflow works coherently across features.

This combination was appropriate because no single test type could cover the system well. Unit tests are strong for deterministic rule checking, but they cannot prove full workflow behavior. E2E tests cover workflows, but they are relatively expensive and require database setup. Collaboration scripts are necessary because latency and reconnect behavior are not well captured by normal CRUD tests. Together, these layers provide broader evidence than any single method would.

### Types of Tests and Coverage

| Test Type | Scope | Status | Notes / Evidence |
| --- | --- | --- | --- |
| Backend unit tests | Tree service, auth, assessment logic, course service | Done | Latest recorded evidence reports `7 suites / 47 tests` PASS. |
| Backend e2e tests | API workflows including student fork/data isolation, assessment, role/permission behavior, concurrency-safe edge creation, and deletion | Done | Latest recorded evidence reports `3 suites / 14 tests` PASS after migration and seed steps. |
| Frontend tests | API helpers, dashboard flows, official-tree access states, assessment approval behavior, integration flow | Done | Latest recorded evidence reports `4 files / 13 tests` PASS. |
| Fuzz / property-style validation | Randomized edge operations and DAG preservation | Done | Tree fuzz test verifies the graph remains acyclic across repeated randomized operations. |
| Collaboration stability scripts | Latency, conflict convergence, offline reconnect, persistence restart | Done | Collaboration suite reports `COLLAB_SUITE_PASS`, `WRITE_OK`, and `READ_OK`. |
| Manual/demo validation | Cross-feature showcase path | Partial but adequate | Supported by `docs/final/DEMO_SCRIPT.md` and current UI walkthrough artifacts. |

Code coverage was also measured on the backend. The latest validated baseline in `docs/final/VALIDATION_RESULTS_2026-04-18.md` reports:

- Statements: `45.74%`
- Branches: `39.85%`
- Functions: `51.92%`
- Lines: `46.53%`

These numbers are not exceptionally high, but they are meaningful because they cover the correctness-critical services and exceed the repository’s configured coverage threshold. The team chose to prioritize high-value workflow and reliability tests over pursuing a superficially higher percentage without equivalent risk reduction.

### Testing Results and Limitations

The main testing results support the core claims of the project.

First, DAG integrity and tree-isolation behavior were strongly validated. Unit tests cover allowed edge creation, cycle rejection, duplicate-edge handling, foreign-key handling, and permission-related cases. The fuzz test further checks that the graph remains acyclic after deterministic randomized edge attempts. E2E tests additionally cover student forking and data isolation, course deletion cleanup, and the concurrency case where opposite edges are created at nearly the same time, confirming that only one edge is ultimately accepted.

Second, the AI workflow was validated beyond the happy path. Assessment service tests cover primary-provider success, fallback to a secondary provider, timeout handling, schema-invalid provider output, manual-fallback behavior, and contextual mock generation when no provider key is configured. This is important because the reliability claim of the project depends on graceful degradation, not only on successful AI output.

Third, the frontend tests validate user-facing workflow behavior such as opening the official tree in read-only student mode, deleting a course from the teacher dashboard, requiring teacher approval before question answering, opening the manual question editor, and keeping locked student nodes read-only.

Fourth, the collaboration scripts provide measurable non-functional evidence, but with an important nuance. The April 18 validated collaboration baseline reports `p95=2.16ms`, well below the `200ms` target. The same evidence set also reports `CONFLICT_PASS`, `OFFLINE_RECONNECT_PASS`, and persistence restart recovery through `WRITE_OK` and `READ_OK`. A high-round stress appendix for Member 2 further reports `p95=2.63ms` at `ROUNDS=200`, again comfortably below the target threshold. However, current `main` has since migrated the public collaboration runtime toward the backend `/collab` route and added proxy/crash-hardening fixes, while some older scripts and runbooks still reference the previous dedicated websocket-port model. The historical evidence is still strong for collaboration logic and performance, but the validation tooling now needs cleanup to perfectly match the latest runtime path.

There are, however, important testing limitations that should be stated honestly.

1. The backend e2e suite depends on seeded baseline data, so it is reproducible but not fully isolated from the seed assumptions.
2. The collaboration evidence is strong for local and LAN-oriented validation, but it is not yet a substitute for full public-internet or production-scale benchmarking.
3. Formal production-scale load testing has not been completed.
4. The current repository contains configuration drift around collaboration routing. Backend runtime code mounts HocusPocus at `/collab` on the main HTTP server, while `client/.env.example`, parts of `README.md`, and several collaboration scripts/runbooks still reference the older dedicated websocket-port model (`3002` / `3302`). This should be aligned before final packaging.
5. In this report-preparation session, `client` lint/test/build and `server` lint/test/e2e/build commands returned zero exit codes, and `npm run test:collab:suite` also exited with code `0`. However, detailed logs and screenshots were not archived into the appendix here, so the report still cites the April 18 validation artifact for numeric evidence.

`[MANUAL ACTION REQUIRED - INSERT APPENDIX SCREENSHOTS HERE: CI green run screenshot, coverage table screenshot, and collaboration suite output screenshot.]`

## 6 Engineering Highlights

`CI / Automation:`  
The repository includes a structured CI pipeline in `.github/workflows/ci.yml` with separate jobs for backend checks, frontend checks, and collaboration validation. The backend job installs dependencies, generates Prisma client code, applies migrations, seeds the database, runs linting, unit tests, e2e tests, coverage, and build steps. The frontend job runs linting, tests, and a production build. The collaboration job validates latency, reconnect recovery, and persistence-related behavior. A pragmatic tradeoff is that the workflow is currently configured for `workflow_dispatch` rather than automatic triggers, which appears to be a deliberate resource-management choice near final submission. At the same time, the collaboration tooling still contains some older dual-port assumptions, so CI/runtime alignment should be part of final cleanup.

`Branching / Collaboration Workflow:`  
The git history shows a feature-branch and pull-request based workflow with a substantial number of merged PRs into `main` (for example PRs `#33` through `#60` are visible in local merge history). The branch list also shows feature-oriented naming such as `feat/frontend-workspace-ui-refinement`, `feat/student-canvas-drag`, and `feat/change_node_states_visual_effects`. This supports the claim that work was coordinated through isolated branches and integrated through reviewable merge steps rather than by directly committing everything to `main`.

`Code Quality Practices:`  
The codebase uses ESLint on both frontend and backend, Jest for backend testing, Vitest and Testing Library for frontend testing, Prisma migrations for schema evolution, and Zod-based schema validation for assessment-related request bodies and AI payload parsing. The backend also enforces a coverage threshold in its Jest configuration. In addition, the project includes task-specific reliability scripts rather than relying only on generic unit tests.

`Tooling / Environment / Deployment Management:`  
The project is organized as a monorepo with clear separation between `client`, `server`, and `docs/final`. Local reproducibility is supported through the root `README.md`, `.env.example` files, Prisma seed data, and Docker Compose for PostgreSQL. The backend binds to `0.0.0.0` and now forwards collaboration traffic through `/collab`, which is useful for containerized or hosted deployment environments. At the same time, the repository currently shows some configuration drift: parts of the docs and examples still describe the older dedicated websocket-port model. That mismatch should be cleaned before final submission packaging.

`Realtime Deployment Hardening:`  
Recent commits on `main` focused on collaboration-route hardening rather than headline feature expansion. The backend now includes a `GET /collab` fallback controller, explicit `/collab` upgrade forwarding, a guard for missing `handleConnection()` on the HocusPocus server instance, and a Socket.IO path restriction to `/socket.io` so it does not interfere with the main Yjs route. These are good examples of engineering work that improves hosted reliability even though it is not visually dramatic.

`Key Engineering Tradeoff:`  
One of the project's most important tradeoffs was accepting higher architectural complexity in exchange for stronger correctness and reliability. Server-authoritative DAG validation, dual relational-plus-Yjs state handling, support for both personal branches and official-tree permissions, teacher approval of AI-generated questions, and provider fallback logic all make the system more complex than a single-stack CRUD application. However, those decisions directly support the product's most important risks: concurrency correctness, workflow continuity, and safe AI integration.

`[TEAMMATE INPUT REQUIRED - RAILWAY DEPLOYMENT SUBSECTION]`  
Suggested paragraph skeleton:

> The system was also prepared for hosted deployment on Railway. The deployment owner should document the final service topology, public URLs, environment variable management, database migration process, and any production-specific routing adjustments here. This draft only confirms code-level deployment preparation and does not claim independent verification of the live Railway instance.

## 7 Project Management Retrospective

### What Worked Well

Several aspects of the project management process worked well.

First, the team’s responsibility split matched the architecture of the system. Backend core, realtime synchronization, AI/business workflow, and frontend/devops responsibilities were clearly assigned. This made it easier to progress in parallel and to keep ownership clear when a complex feature crossed multiple modules.

Second, the team prioritized infrastructure and integrity-critical features early. The progress report already showed that synchronization, persistence, and DAG validation were completed before some presentation-oriented polish work. In retrospect, this was the correct decision: later features such as assessment progression and permission-controlled collaboration would have been far less stable if the graph integrity and collaborative base had remained fragile.

Third, the team responded to blocking dependencies in a practical way. Instead of waiting for AI integration to become perfect, the project adopted mock-driven development and manual fallback workflows. This reduced coupling between frontend progress and external-provider readiness. It is a strong example of engineering-oriented project management rather than passive schedule management.

Fourth, evidence production improved over time. By the end of the project, the repository included validation summaries, appendices, a demo script, an evidence matrix, a sprint board, and a release checklist. That documentation discipline made the final system easier to evaluate and easier to discuss in a report.

### What Did Not Work Well

Some difficulties were also clear.

One issue was concentration of knowledge in a few specialized areas. The proposal itself identified key-role absence as a risk for realtime synchronization, and the progress report later documented a temporary delay affecting the AI owner. Even though the team mitigated these risks well, the underlying problem remained: if a subsystem depends too heavily on one teammate’s availability, schedule resilience decreases.

A second issue was that the final submission package required many different artifact types at once: code, tests, CI evidence, diagrams, a report, a demo video, and deployment information. Coordinating these materials late in the semester is significantly harder than coordinating code alone. The sprint board and release checklist helped, but the need for those documents also shows that packaging and evidence integration were themselves major project tasks.

A third issue is that documentation and configuration cleanup lagged behind late-stage implementation changes. The backend `README.md` still contains inherited starter-template material, and the repository now also shows endpoint drift around the collaboration route migration: current backend code uses `/collab`, while some docs, env examples, and scripts still refer to the older standalone websocket-port model.

### Challenges, Responses, and Lessons Learned

`Challenge 1: AI dependency risk and teammate schedule delay.`  
Response / Lesson: The team decoupled progress by implementing manual fallback, mock-supported generation, and approval workflows before treating live AI output as guaranteed. The lesson is that external dependencies and specialist-owned modules should be integrated behind stable interfaces so other teammates can continue working even when one path is delayed.

`Challenge 2: Preventing invalid graph states under concurrency.`  
Response / Lesson: The team moved correctness-critical validation to the backend, serialized tree-scoped edge writes, and supported the design with unit, e2e, and fuzz tests. The lesson is that client-side validation improves UX, but business-critical integrity constraints must be enforced where concurrency can be controlled.

`Challenge 3: Realtime collaboration is easy to demonstrate but harder to prove.`  
Response / Lesson: The team added dedicated scripts for latency, conflict convergence, offline reconnect, and persistence restart. The lesson is that non-functional requirements need measurable evidence, not only narrative explanation.

`Challenge 4: Keeping the scope ambitious without becoming fragile.`  
Response / Lesson: The final scope was refined rather than simply reduced. The separate “course designer” runtime role was folded into the teacher workflow, while the codebase retained two student participation models: personal branches and teacher-authorized official-tree editing. The backend supports both, but the frontend currently emphasizes the official-tree path more strongly. The lesson is that parallel workflow models add real integration and UX costs; if both are kept, they should be surfaced coherently end-to-end.

`Challenge 5: Final delivery requires more than code completion.`  
Response / Lesson: The release checklist, evidence matrix, and final sprint board were necessary to coordinate packaging, screenshots, report content, and demo preparation. The lesson is that final submission readiness should be managed explicitly as its own workstream rather than assumed to happen automatically after coding ends.

## 8 Repository Organization, README, and Demo Video

### Repository Organization

The repository organization supports reproducibility and evaluation through clear separation of source code, validation evidence, and run instructions.

| Folder / File | Purpose |
| --- | --- |
| `client/` | React/Vite frontend, UI components, frontend tests, and environment configuration for the user-facing application. |
| `server/` | NestJS backend, Prisma schema/migrations, services/controllers, backend tests, collaboration scripts, and realtime gateway/collab integration code. |
| `docs/final/` | Final evidence documents, validation summaries, appendix materials, release notes, and demo/report support files. |
| `docker-compose.yml` | Local PostgreSQL/pgAdmin support for reproducible development and testing. |
| `.github/workflows/ci.yml` | GitHub Actions quality gate for backend, frontend, and collaboration validation. |
| `README.md` | Main project entry point with setup, installation, configuration, run, and test instructions. |

This structure makes the repository relatively easy to navigate because the product code, evidence artifacts, and supporting documentation are clearly separated. The `docs/final/` folder is especially useful because it centralizes the report and validation evidence rather than scattering it across unrelated directories.

### README Quality and Reproducibility

The root `README.md` is detailed and useful, but it is not perfectly aligned with current `main`. It still documents most of the important setup and feature context:

- project motivation and major delivered features;
- architecture overview;
- local setup for database, backend, and frontend;
- environment variables and demo accounts;
- testing and validation commands;
- CI workflow summary; and
- limitations and future directions.

This is still useful for reproducibility because an evaluator can follow one document to understand the intended setup and test flow. The repository also includes `.env.example` files and seeded demo accounts, which reduce ambiguity during setup.

However, there are now two important caveats. First, `server/README.md` still contains some starter-template material from the NestJS scaffold in addition to project-specific collaboration notes. Second, after the collaboration route migration, the current backend runtime uses `/collab` on the main HTTP service, while the root `README.md` and `client/.env.example` still reference the older `ws://127.0.0.1:3002` pattern. For final evaluation, the code should therefore be treated as the authoritative source when README text and runtime implementation disagree.

### Short Demo Video

`[TEAMMATE INPUT REQUIRED - FINAL DEMO VIDEO DETAILS]`

Use the following structure so this section remains consistent with the rest of the report:

- Final video file name:
- Final video link or storage location:
- Final duration:
- Build / branch / date used for recording:
- Demonstrated sequence:
  1. login and course selection;
  2. official tree editing with DAG validation;
  3. read-only or teacher-authorized official tree access;
  4. assessment generation, approval, and answering;
  5. collaboration or persistence highlight;
  6. short limitations statement.

At the moment, the repository contains a demo script (`docs/final/DEMO_SCRIPT.md`) but no final demo video file was present in the workspace during report drafting.

## 9 Team Contributions Summary

| Team Member | Main Responsibilities | Key Contributions |
| --- | --- | --- |
| Gu Lantian | Backend core, graph integrity, database logic | Implemented the DAG data model, server-side cycle prevention, concurrency-safe edge writes, backend testing, and CI hardening. |
| Wang Minglei | Realtime collaboration and persistence | Implemented Yjs/HocusPocus integration, collaboration persistence, conflict/offline/latency validation, workflow integration, and collaboration appendix evidence. |
| Liu Chang | AI orchestration, fallback strategy, backend integration, deployment support | Implemented Claude/Gemini provider orchestration, fallback logic, business-logic integration, backend AI access workflow, and contributed to report/documentation preparation. Railway deployment details should be finalized in the deployment placeholder section by the deployment owner. |
| Zhang Peng | Frontend canvas, interaction design, and integrated verification | Implemented the student-side/frontend tree workspace, custom node UI, node-state design, canvas interaction, dashboard workflow integration, frontend handling of DAG validation feedback, and end-to-end manual testing across the integrated project workflow to support demo readiness. |

The contribution distribution aligns well with the system architecture, which helped the team maintain ownership clarity while still integrating work through shared pull-request workflows.

## References and Appendices

### References

The following repository artifacts were used as direct evidence when preparing this draft:

- `README.md`
- `.github/workflows/ci.yml`
- `docs/final/VALIDATION_RESULTS_2026-04-18.md`
- `docs/final/BACKEND_ARCHITECTURE.md`
- `docs/final/EVIDENCE_MATRIX.md`
- `docs/final/MEMBER2_COLLAB_APPENDIX.md`
- `docs/final/AI_EVIDENCE_AND_FAILURE_HANDLING.md`
- `docs/final/FINAL_SPRINT_BOARD.md`
- `docs/final/DEMO_SCRIPT.md`
- `docs/final/RELEASE_CHECKLIST.md`
- `server/prisma/schema.prisma`
- `server/src/main.ts`
- `server/src/collab/collab.controller.ts`
- `server/src/collab/hocuspocus.service.ts`
- `server/src/tree/tree.service.ts`
- `server/src/assessment/assessment.service.ts`
- `server/src/courses/course.controller.ts`
- `server/src/courses/course.service.ts`
- `server/test/tree-flow.e2e-spec.ts`
- `client/src/App.tsx`
- `client/src/components/CourseDashboard.tsx`
- `client/src/components/TreeWorkspace.tsx`
- `client/src/components/AssessmentPanel.tsx`

### Appendix A: Manual Figure / Screenshot Insertion Checklist

The following visual materials should be inserted manually based on the current codebase and validation artifacts:

1. Overall architecture diagram derived from `client/src/App.tsx`, `server/src/main.ts`, `server/src/collab/hocuspocus.service.ts`, and `server/prisma/schema.prisma`.
2. Layered module diagram derived from `client/src/components/` and backend controller/service structure in `server/src/`.
3. DAG validation / backend flow diagram derived from `server/src/tree/tree.service.ts` and `server/test/tree-flow.e2e-spec.ts`.
4. Testing / CI evidence screenshots from GitHub Actions runs and local terminal validation commands.
5. Optional restart-recovery or `/collab` route evidence from local or deployed validation artifacts.

### Appendix B: Open Items, Uncertainties, and Required Human Confirmation

The following items were intentionally not written as fully confirmed facts and still require teammate or final-editor input:

1. `Railway deployment details.` The live Railway environment was not accessible from this workspace. Complete the deployment placeholder sections with real URLs, service topology, environment variables, and screenshots.
2. `Demo video.` No final `2-4` minute demo video file or link was present in the repository during drafting.
3. `Appendix screenshots.` CI screenshots, coverage screenshots, collaboration-suite screenshots, and PR-traceability screenshots still need manual insertion into the final PDF package.
4. `Final figure layout.` The report text is complete, but the required professional figures still need to be placed into the final document layout.
5. `Public internet validation.` This draft does not claim public-internet production validation without teammate-supplied deployment evidence.
6. `Collaboration endpoint cleanup.` Current code shows a migration toward `/collab`, but some env examples, README text, and collaboration scripts still reference the earlier standalone websocket-port model and should be synchronized before final packaging.
7. `Final PDF formatting.` This draft is content-complete in Markdown form, but final pagination, table layout, figure numbering, and appendix formatting still need to be done in Word or LaTeX before submission.
