# **Project Proposal: Skill Tree Tracker Pro**  
## A Real-Time Collaborative Learning Path System with Adaptive AI Assessment

**Team 3**

---

## Team Members

| **Name** | **Student ID** |
|---|---|
| Liu Chang | 1230003652 |
| Zhang Peng | 1230014210 |
| Gu Lantian | 1230003640 |
| Wang Minglei | 1230003231 |

---

# 1. Project Overview

## 1.1 Project Purpose (Product Description)

The "Skill Tree Tracker Pro" is an interactive, non-linear learning management system designed to visualize knowledge dependencies. Unlike traditional Learning Management Systems (LMS) that present courses as static linear lists, our system models learning paths as a **Directed Acyclic Graph (DAG)**. It serves as a "third space" for education, allowing instructors and students to collaboratively edit learning paths on a shared canvas in real-time, similar to a multiplayer whiteboard, while providing intelligent, adaptive assessments.

The system targets three main user groups:

- **Students**: Who struggle with non-linear learning concepts and require a clear, game-like map to navigate their progress. They need the flexibility to adapt the learning pace (e.g., adding personal review nodes) without losing sight of the core curriculum.
- **Instructors**: Who need to define core curriculum frameworks and provide just-in-time guidance.
- **Course Designers**: Who utilize AI to rapidly generate structured syllabi.

## 1.2 Motivation and Goals (Business Requirements)

### 1.2.1 Motivation

Traditional Learning Management Systems (LMS) present knowledge linearly, failing to capture complex dependencies (e.g., A must precede B). This creates a "visibility gap" in remote learning, where instructors cannot observe student struggles in real-time until assessments are failed.

### 1.2.2 Stakeholders

Students: Require a visual roadmap to navigate non-linear learning paths.

Instructors: Need to identify "at-risk" students instantly during class.

Designers: Need tools to rapidly structure curriculum standards.

### 1.2.3 Overall Goals

**Visualize Complexity**: Transform abstract concepts into an interactive Directed Acyclic Graph (DAG) to reduce cognitive load.

**Just-in-Time Intervention**: Bridge the physical gap by enabling instructors to identify and assist struggling students immediately via real-time monitoring.

**Personalization**: Allow learners to "fork" the core curriculum to create personalized study branches without losing the main track.

---

# 2. Requirements Engineering

## 2.1 User Requirements  
### 2.1.1 Derived from Stakeholder Analysis

- **UR-1 <Visualization>**: Students shall be able to view their learning progress as a visual map, clearly distinguishing between locked, available, and mastered skills.
- **UR-2 <Collaboration>**: Instructors and students shall be able to edit the same skill tree simultaneously, seeing each other's changes without manual refreshing.
- **UR-3 <Personalization>**: Students shall be able to "Fork" a teacher's main tree to add their own supplementary learning nodes without affecting the original curriculum.
- **UR-4 <Assessment>**: Users shall receive instant, AI-generated quizzes when attempting to verify a skill node.
- **UR-5 <AI-Powered Structuring>**: Course Designers shall be able to generate a preliminary, structured skill tree (DAG) by providing a high-level topic, difficulty, and duration to an AI agent, significantly accelerating the initial curriculum design phase.
- **UR-6 <Framework Editing & Validation>**: Course Designers shall be able to efficiently edit (add, remove, re-link) nodes on a collaborative canvas to refine the AI-generated or existing framework, with the system providing real-time, visual feedback to validate the topological integrity (non-circularity) of the graph.

## 2.2 System Requirements

### 2.2.1 Functional Requirements

- **FR-1 <Collaborative Graph Editing>**: The system must support adding, deleting, and dragging nodes on an infinite canvas. It must strictly validate topology to prevent circular dependencies (Loops).
- **FR-2 <Versioning System (Fork & Snapshot)>**: The system must allow users to create personal copies (forks) of shared trees. Data between the original and the fork must remain isolated.
- **FR-3 <Adaptive Assessment Engine>**: Upon clicking "Verify," the system must call the Gemini API to generate questions based on node metadata. If a student fails, the system must generate scaffolding (easier) questions.
- **FR-4 <Real-time Synchronization>**: The system must utilize WebSocket connections to broadcast user operations (cursor movement, node updates) to all connected clients.

### 2.2.2 Non-Functional Requirements

- **NFR-1 <Performance>**: End-to-end synchronization latency for collaborative editing must ensure a smooth editing experience (e.g., ideally less than 200ms).
- **NFR-2 <Data Integrity>**: The backend must implement a strict cycle-detection algorithm to ensure **100% prevention of circular dependencies**.
- **NFR-3 <Availability (Offline-First)>**: The system must allow users to continue editing when network connectivity is lost and automatically merge changes upon reconnection.
- **NFR-4 <Consistency>**: The system must ensure Strong Eventual Consistency across all clients using CRDTs (Conflict-free Replicated Data Types).

---

# 3. Scenario Description

## 3.1 Scenario: Collaborative Curriculum Refinement with Exception Handling

- **Title:** Instructor Creates a Learning Path & Handles AI Failure.
- **Actors:** Instructor (Alice), Student (Bob), System (AI Engine).
- **Preconditions:** Alice is logged in and has created a "Web Development" canvas. Bob is online viewing the same canvas.

- **Normal Flow:**
  1. Alice drags a new node onto the canvas and names it "React Hooks".
  2. Bob sees the new node appear instantly on his screen with a latency.
  3. Alice clicks the "Generate Assessment" button. The system sends the node context ("React Hooks") to the Gemini API.
  4. The system receives 3 multiple-choice questions from AI, Alice reviews and clicks "Approve".
  5. The node turns green, indicating it is now an active learning task.

- **Exception Flow (AI Service Unavailability):**
  - Step 3a: Alice clicks "Generate Assessment", but the Gemini API is down (returns 503 Error) or the request times out.
  - Step 3b: The system catches the error and displays a warning: **"AI Service Unavailable. Switching to Manual Mode."**
  - Step 3c: A manual input form automatically expands.
  - Step 3d: Alice manually types a question: "When does useEffect run?" and marks the correct answer.
  - Step 3e: The system saves the manual question locally and syncs it to Bob. The workflow proceeds without blocking.

- **Concurrent Activity:** While Alice is handling the AI error, Bob links "JavaScript Basics" to the new "React Hooks" node. The system validates the link (DAG check) and accepts it.

- **End State of the system:** The learning path is successfully updated on the shared canvas with the new validated skill node and its associated assessment. Both the instructor and student see an identical, synchronized view of the curriculum. The graph’s structural integrity is maintained (no circular dependencies), and the newly created data is persistently stored in the database, ready for future learning sessions or personal forking.

![Instructor Creates a Learning Path & Handles AI Failure.](3a.png)

*Figure 1: Instructor Creates a Learning Path & Handles AI Failure.*

---

## 3.2 Students Create Personal Learning Branches and Complete Adaptive Assessments

- **Title:** Students Create Personal Learning Branches and Complete Adaptive Assessments.
- **Actors:** Student (Bob), System (AI Engine, Synchronization Service).
- **Preconditions:** Bob has logged into the system and is currently viewing the "Web Development" core skill tree posted by his mentor Alice.

- **Normal Flow:**
  1. Bob clicked the "Fork" button on the core skill tree to create a personal branch copy that was entirely his own. The original core tree remained unchanged.
  2. On his branch, Bob dragged a "Personal Project: To-Do App" node onto the canvas and linked it to the "React Hooks" node, indicating his intention to solidify this knowledge point through a project.
  3. The system verified this link in real time to ensure no circular dependencies were created.
  4. When Bob was ready to verify the "JavaScript Basics" node, he clicked the "Verify Skill" button on it.
  5. The system invoked the AI engine (Gemini API) to generate three multiple-choice questions based on the node's metadata (such as "variables, functions, loops").
  6. Bob completed the quiz. The system evaluated it in real time and, since he answered all questions correctly, the node was marked as "Mastered" (turned golden) and automatically unlocked the downstream "DOM Operations" node.

- **Exception Flow (AI Service Unavailability):**
  - Step 3a: While Bob was adding a personal project node, the network connection was unexpectedly interrupted.
  - Step 3b: The system interface displays the prompt "Offline editing in progress", but Bob can still drag and edit nodes normally. All operations are recorded in the local CRDT data structure.
  - Step 3c: A few minutes later, the network was restored. The system automatically synchronized the locally accumulated changes to the server via WebSocket and merged them conflict-free with the changes made by other users. Bob saw his canvas instantly align with the server's state.

- **Concurrent Activity:** While Bob is concentrating on his personal branch, his classmate Charlie is linking the "CSS Flexbox" node to the "CSS Grid" node on the same core skill tree. They do not interfere with each other, but both can see the other's activity position on the core canvas in real time through the cursor.

- **End State of the system:** Bob has a skill tree branch that is personalized and expanded based on the core courses. He has successfully mastered a core skill node, and the system has automatically advanced his learning path. All offline edited content has been silently synchronized in the background, and data integrity is guaranteed.

<div align="center">
  <img src="3b1.jpeg" alt="Students Create Personal Learning Branches - Left" width="49%" />
  <img src="3b2.jpeg" alt="Students Create Personal Learning Branches - Right" width="49%" />
</div>

*Figure 2: Students Create Personal Learning Branches and Complete Adaptive Assessments.*

---

## 3.3 Designers Use AI to Generate and Arrange Skill Trees for Courses

- **Title:** Designers Use AI to Generate and Arrange Skill Trees for Courses.
- **Actors:** Course Designer (Carol), System (AI Engine).
- **Preconditions:** Carol has logged into the system and created a new blank canvas named "Introduction to Data Science".

- **Normal Flow:**
  1. Carol clicked the "AI Generate Course Outline" button in the canvas toolbar.
  2. A form popped up, and Carol entered the topic "Introduction to Data Science", selected the "Beginner" difficulty level and "8 weeks" duration.
  3. The system sent a structured prompt to the Gemini API, requesting to generate a skill tree outline including core knowledge points (such as Python, Pandas, data visualization, and basic statistics) and their dependencies.
  4. The AI returned a JSON structure with approximately 15 nodes and their dependencies. The system parsed it and rendered a preliminary, topologically arranged skill tree sketch on the canvas.
  5. Carol began to fine-tune the sketch: she dragged the "Matplotlib Visualization" node below the "Pandas Data Analysis" node and established a dependency.
  6. The system performed real-time topological checks after each of her adjustments to ensure the sketch remained a valid DAG.

- **Exception Flow (AI Service Unavailability):**
  - Step 3a: The skill tree structure returned by the AI is too broad and includes advanced nodes such as "Deep Learning" that are not suitable for beginner courses.
  - Step 3b: Carol was not satisfied with this result. Instead of making manual modifications, she clicked the "Regenerate" button and entered the following additional instructions: "Please focus on data cleaning, exploratory data analysis, and basic visualization, and exclude machine learning algorithms."
  - Step 3c: The AI generated a second round of proposals based on the new constraints, and this time the structure met Carol's expectations. She continued to edit on this basis.

- **Concurrent Activity:** While Carol was designing the top-level course framework, another teaching assistant designer, David, entered the same canvas and began to refine sub-skills for the "Pandas Data Analysis" node (such as "Data Reading", "Data Filtering", "Grouping and Aggregation"). The two collaborated in different areas of the same infinite canvas, and the system synchronized all their changes in real time.

- **End State of the system:** A clear and well-structured "Introduction to Data Science" skill tree framework that aligns with teaching objectives was efficiently created. This framework serves as a shareable template that can be further refined into specific courses by other teachers (such as Alice), or directly distributed to students for use. The entire creation process featured smooth human-machine interaction, with AI acting as an efficient assistant, while the ultimate control and editing rights remained in the hands of the designer.

<div align="center">
  <img src="3c1.jpeg" alt="Designers Use AI to Generate Skill Trees - Left" width="49%" />
  <img src="3c2.jpeg" alt="Designers Use AI to Generate Skill Trees - Right" width="49%" />
</div>

*Figure 3: Designers Use AI to Generate and Arrange Skill Trees for Courses.*

---

# 4. Feasibility Study

We have conducted a thorough analysis and confirmed the project is feasible within the 14-week semester constraints.

- **Technical Feasibility (Capability & Stack):**
  - **Complexity Reduction:** Instead of writing complex synchronization algorithms from scratch (which is high-risk), we utilize **Yjs**, a battle-tested CRDT library. This reduces the engineering difficulty of real-time collaboration by approximately 70%.
  - **Team Skill Fit:** The team has collective experience in React and TypeScript. Member 1 (Backend) has previous experience with NestJS. The main learning curve is WebSocket handling, which we address by allocating the first 3 weeks solely for a "Tracer Bullet" prototype.

- **Economic & Resource Feasibility:**
  - **Budget:** The project operates on a **$0 budget**. We utilize the **Google Gemini API Free Tier** (60 requests/minute), which is sufficient for development and demo purposes.
  - **Infrastructure:** Development environments are containerized using **Docker** to eliminate "it works on my machine" issues. Deployment will use free-tier hosting (e.g., Vercel for Client, Render/Railway for Server).

- **Data Availability:**
  - The system does not require large pre-existing datasets. The graph data is user-generated. Initial seed data for testing will be synthesized using standard CS curriculum maps (e.g., copying the structure of roadmap.sh).

---

# 5. System Structure

We will adopt a **Modular Monolith** architecture combined with a **Local-First** approach to balance development efficiency and user experience.

## 5.1 Component Description

- **Frontend (Client):** Built with **React Flow** for graph visualization and **Yjs** for state management. It acts as the "source of truth" for immediate user interactions, ensuring zero-latency editing.

- **Core Service Layer (Backend):**
  - **Real-time Service:** Uses **HocusPocus** (WebSocket) to broadcast incremental updates.
  - **Graph Management Service:** Performs heavy validation logic like topological sorting and Tarjan's cycle detection algorithm.
  - **AI Orchestrator:** Manages prompts and communicates with the external Gemini API.

- **Storage Layer:** Uses **PostgreSQL** in a hybrid manner. It stores binary snapshots (Blobs) for the collaborative documents and relational data for nodes/edges to support recursive SQL queries.

## 5.2 System Architecture Diagram

![System Architecture Diagram](5.png)

*Figure 4: System Architecture Diagram*

---

# 6. Project Plan and Risk Analysis

## 6.1 Project Plan

The development is divided into four phases:

- **Phase 1 (Weeks 1–3): Architecture & Prototype.** Setup Monorepo, Docker, and validate Yjs + WebSocket connection.
- **Phase 2 (Weeks 4–7): Core Collaboration Engine.** Implement collaborative graph editing, loop detection algorithms, and Fork/Snapshot logic.
- **Phase 3 (Weeks 8–11): Intelligence.** Integrate Gemini API for content generation and adaptive assessments.
- **Phase 4 (Weeks 12–14): Polish & Test.** Execute Fuzz Testing, E2E testing, and UI refinement.

## 6.2 Team Responsibilities

- **Member 1 (Backend Core):** Graph algorithms, Database schema, Prisma ORM.
- **Member 2 (Real-time Sync):** Yjs integration, WebSocket gateway, Docker setup.
- **Member 3 (AI & Business):** Gemini API integration, Prompt engineering, Assessment logic.
- **Member 4 (Frontend & DevOps):** React Flow canvas, UI components, CI/CD pipeline.

## 6.3 Risk Identification and Mitigation

| **Risk Category** | **Specific Risk Scenario** | **Impact** | **Mitigation Strategy** |
|---|---|---|---|
| **Technical** | **Circular Dependency Race Condition:** Two users simultaneously create mutual links (`A → B` and `B → A`) that form a loop, bypassing client-side Directed Acyclic Graph validation. | Disrupts the skill tree's dependency logic and hinders the integration with the subsequent AI assessment module, leading to delays in Phase 2 deliverables. | **Server-Authoritative Validation:** The backend executes incremental cycle detection (Tarjan's Algorithm) for every write operation. If a loop is identified, the server rejects the latest conflicting operation and rolls back the state across all connected clients to ensure data consistency. |
| **Dependency** | **LLM API Rate Limiting/Failure:** During classroom demonstrations or concentrated student skill verification (e.g., whole-class simultaneous "Verify" clicks), the LLM API hits rate limits or experiences downtime, preventing most users from generating assessment questions. | The core assessment function malfunctions, disrupting classroom teaching progress and compromising the effectiveness of project demonstrations. | **Manual Mode:** If the LLM API request fails (rate limit, timeout, or service unavailable), the system switches to a manual input form for instructors to create questions and mark the correct answers, ensuring the workflow can continue without blocking. |
| **AI Quality** | **AI Hallucination:** The LLM generates assessment questions containing factual errors or content irrelevant to the target skill node (e.g., questions about "JavaScript functions" for a "React Hooks" node). | It is prone to mislead students and fails to enhance their learning efficiency. | **Human-in-the-Loop Validation:** AI-generated questions are automatically saved to a "Draft" state, visible only to instructors. Instructors must explicitly approve or edit questions before they are released to students. |
| **Team** | **Key Role Absence Risk:** Only Team Member 2 possesses expertise in WebSocket/real-time synchronization logic. Unplanned absence (e.g., illness) stalls the development of Phase 2's core collaborative editing features. | Halts the development of Phase 2's "collaborative editing function" and prevents the planned progression to cycle detection and version control logic, risking project delays against the 14-week timeline. | **Pair Programming:** We enforce a "Code Review" rule where Member 4 (Frontend) must review and understand Member 2's WebSocket code during Phase 2. |
