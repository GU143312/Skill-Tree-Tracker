# **Project Progress Report: Skill Tree Tracker Pro**  
## BSAI301 EX1 Team 3

**Date:** April 8, 2026  
**Team ID:** Team 3

---

## Team Members

| **Name** | **Student ID** | **Role** |
|---|---|---|
| Gu Lantian | 1230003640 | Backend Core |
| Wang Minglei | 1230003231 | Real-time Sync |
| Liu Chang | 1230003652 | AI & Business |
| Zhang Peng | 1230014210 | Frontend & DevOps |

---

# 1. Project Summary and Requirements

## 1.1 Finalized Project Summary

The **Skill Tree Tracker Pro** is an interactive, non-linear learning management system designed to visualize knowledge dependencies as a **Directed Acyclic Graph (DAG)**. It serves as a real-time collaborative workspace where instructors and students can edit learning paths on a shared canvas.

The system addresses the "visibility gap" in traditional linear LMS platforms by allowing educators to monitor student progress in real time and provide targeted intervention. Current development focuses on stabilizing the collaborative core engine (**React Flow + Yjs**) and enforcing server-authoritative topology validation.

The project has now evolved beyond a simple visualization tool into a collaborative educational software workflow that combines:

- graph editing,
- progress tracking,
- role-based collaboration,
- intelligent assessment, and
- manual fallback when AI is unavailable.

Primary users are students and instructors. Secondary stakeholders include course designers and teaching assistants who maintain reusable skill structures over time.

## 1.2 Core Functional Requirements

- **FR-1: Collaborative Graph Editing.** The system must support adding, deleting, and dragging nodes on an infinite canvas, while strictly validating topology to prevent circular dependencies.
- **FR-2: Versioning System (Fork).** The system must allow students to create personal copies (forks) of instructor trees, isolating personal data from the original.
- **FR-3: Adaptive Assessment Engine.** The system shall generate AI-powered quizzes based on node metadata when users verify a skill, including scaffold/fallback behavior for failed or unavailable AI paths.
- **FR-4: Real-time Synchronization.** The system must use WebSockets (HocusPocus/Yjs) to broadcast user operations to connected clients with minimal delay.

## 1.3 Core Non-Functional Requirements

- **NFR-1: Performance.** End-to-end collaborative sync latency should remain smooth (target: ideally under 200ms).
- **NFR-2: Data Integrity.** Backend cycle-detection must reliably prevent circular dependencies under concurrent edits.
- **NFR-3: Availability (Offline-First).** Users should continue editing during temporary network outages and merge CRDT updates on reconnection.

Additional supporting quality goals:

- maintainability through service-level separation,
- JWT-based user isolation and authorization boundaries,
- operational clarity through logs/tests/artifacts rather than design intention alone.

---

# 2. System Design Update

## 2.1 Context Model

The context model is represented as a UML use case view in the source PDF, showing system boundaries and major actors:

- **Student**
- **Instructor**
- **Course Designer**
- optional external **Gemini API** dependency

This model highlights responsibilities at the system boundary without mixing internal implementation details.

*Figure 1 in source PDF: UML use case diagram for actors and major services.*

## 2.2 Interaction Model

The interaction model is represented as a UML sequence view in the source PDF, covering:

1. user verification request,
2. frontend/backend submission and validation,
3. assessment generation via AI,
4. fallback behavior when AI fails,
5. persistence and synchronization broadcast,
6. user feedback in quiz/fallback mode.

This confirms that validation and persistence remain backend-authoritative before sync reaches collaborators.

*Figure 2 in source PDF: UML sequence diagram for verification and assessment flow.*

## 2.3 Structural Model

The structural model is represented as a UML class view in the source PDF with key entities:

- `User`
- `SkillTree`
- `SkillNode`
- `SkillEdge`
- `CrdtSnapshot`

This supports fork isolation, graph integrity checks, and offline-first synchronization recovery.

*Figure 3 in source PDF: UML class diagram for persistence and CRDT snapshot storage.*

## 2.4 Behavioral Model

The behavioral model is represented as a UML activity view in the source PDF, showing normal verification flow and exception fallback flow.

It also reflects a practical project-management decision: implement manual exception path and mock-driven workflow first, then finalize AI generation path without blocking UI/backend integration.

*Figure 4 in source PDF: UML activity diagram for assessment + manual fallback.*

---

# 3. Progress Against Plan

## 3.1 Planned vs. Completed Work and Evidence

| **Originally Planned** | **Status** | **Evidence (GitHub PRs)** |
|---|---|---|
| FR-1: Collaborative Graph | Done | PR #8 (ReactFlow setup), PR #15 (Custom Nodes UI) |
| NFR-2: Server DAG Validation | Done | PR #10 (Tree/Node/Edge models + DAG check) |
| FR-4 & NFR-3: Real-time Sync | Done | PR #5 (WebSocket room), PR #11 (HocusPocus + Yjs) |
| FR-3 Exception Flow: Mock API | Done | PR #12 (assessment mock endpoints + prompt templates) |
| FR-2: Fork & Versioning | Done | PR #13 (fork function) |

## 3.2 Progress Interpretation

The team prioritized architecture-sensitive work (sync, persistence, topology validation) ahead of presentation-oriented polish. This sequencing reduced downstream integration risk and improved traceability between requirements and merged PR evidence.

---

# 4. Current Feature Status and Scope Update

## 4.1 Current Feature Status

| **Feature** | **Status** | **Notes** |
|---|---|---|
| Graph Editing & Topology Validation | Done | Node drag/edit + state display + backend cycle detection functional |
| Real-time Sync | Done | HocusPocus gateway stable; Y.Doc updates persisted in PostgreSQL |
| Versioning System (Fork) | Done | JWT auth and user-tree isolation completed |
| Adaptive AI Assessment | In Progress | Mock endpoints and prompt templates done; full Gemini pathway integration pending completion |

Current architecture supports realistic end-to-end demos. Remaining uncertainty is concentrated in AI assessment completion and quality polish, not in core collaboration foundations.

## 4.2 Updated Timeline

| **Time Period** | **Milestone** | **Outcome / Deliverable** |
|---|---|---|
| Week 8-9 | Auth & DB Fortification | JWT integrated; Yjs offline-first persistence verified |
| Week 9-10 | Intelligence Phase | Gemini API connected; AI assessment workflow completed |
| Week 11-12 | UI & UX Refinement | Custom node interactions and feedback loops polished |
| Week 13 | System Testing | E2E testing, fuzz testing, and final demo preparation |

## 4.3 Scope Changes

No strategic scope change was made. Core goals, user groups, and foundational requirements remained consistent with the proposal.

The only adjustment was tactical: due to a temporary delay on AI module ownership, the team advanced **manual-mode/exception flow** first through mock-driven development (PR #12), allowing frontend and backend integration to continue without blockage.

---

# 5. Testing and CI Status

## 5.1 Current Testing Approach

- Git/GitHub workflow with PR review before merging to `main`.
- Docker Compose standardized local PostgreSQL environment.
- Backend focus on DAG integrity, API, and integration behavior.
- Frontend focus on synchronization behavior under realistic interaction.

## 5.2 Completed Testing Evidence

- **API & integration checks:** concurrent/cycle cases correctly rejected (400 Bad Request).
- **Health checks:** database-backed health probing implemented for NestJS services.
- **CI evidence:** successful pipeline runs and coverage snapshots included in progress report appendix.

*Figure 5 in source PDF: CI pipeline pass and backend coverage evidence.*

## 5.3 Next Testing Steps

- Extend Jest unit coverage for newly established Auth service boundaries.
- Add stronger offline-first recovery scripts (including restart + blob restore behavior).
- Expand from service-level correctness to full user workflow correctness (auth + sync recovery + assessment transitions).

---

# 6. Risks, Issues, and Actions Taken

## 6.1 Issue 1: Unanticipated Key Role Absence (Member 3 Delay)

- **Description:** temporary delay in AI integration ownership risked blocking assessment UI progress.
- **Action Taken:** mock-driven development with simulated latency and response contracts, enabling frontend interaction and backend wiring to continue.
- **Status:** Mitigated.

## 6.2 Issue 2: Circular Dependency Race Conditions

- **Description:** concurrent collaborative edits can create invalid loops if validated only on client.
- **Action Taken:** server-authoritative cycle detection in tree service; conflicting edges rejected at source of truth.
- **Status:** Resolved.

## 6.3 Management Pattern Observed

When a risk appeared, the team reduced coupling between dependent tasks instead of waiting for blocked modules. This pattern preserved measurable progress under uncertainty.

---

# 7. Next Milestones and Task Assignment

| **Milestone** | **Task** | **Owner** | **Target** |
|---|---|---|---|
| Auth & User Isolation | Implement JWT `AuthModule` and link user models to tree fork relations in Prisma | Member 1 | Week 8/9 |
| Offline-First Persistence | Convert Yjs update vectors to buffers and persist as Prisma blob storage | Member 2 | Week 8/9 |
| Custom Node UI Refinement | Improve node interactions and visual feedback for Locked/Available/Mastered states; connect node details to assessment path | Member 4 | Week 8/9 |
| AI Schema & Prompt | Define Zod assessment schema and finalize Gemini system prompt | Member 3 | Week 9/10 |

The team is now in convergence stage: foundational uncertainty has been reduced, and remaining tasks are integration-quality driven.

---

# A. Appendix: Project Evidence

## A.1 GitHub Pull Requests

The source PDF includes merged PR screenshot evidence validating core backend, real-time synchronization, and mock API milestones.

*Figure 6 in source PDF: merged pull-request evidence for completed milestones.*
