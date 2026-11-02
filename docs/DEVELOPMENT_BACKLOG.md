# IJE development backlog

These are the 18 MVP tasks from the Learn Anything checklist. Each item is **To do** unless the [GitHub project board](https://github.com/users/AG-042/projects/1/views/1) shows a newer status. The separate repository-creation task is already Done. The tasks are ordered by the intended build flow; work within a phase can overlap when dependencies allow.

See the [product and MVP plan](PRODUCT_PLAN.md) for scope, learning flow, architecture, and evaluation goals.

## Foundation

### 1. Create Django and Next.js projects

**Status:** To do  
**Deliverable:** Create separate backend and frontend applications with local development instructions.

**Acceptance criteria:** Both apps start locally and provide a basic health or landing route; repository structure and environment setup are documented.

### 2. Configure PostgreSQL, authentication and API structure

**Status:** To do  
**Deliverable:** Connect persistent storage and establish the first authenticated API endpoints.

**Acceptance criteria:** Database migrations run from a clean setup; a signed-in user can access only their own protected API data; API errors use a consistent shape.

### 3. Create initial database models

**Status:** To do  
**Deliverable:** Model the learner, goals, onboarding, plans, activities, resources, conversations, exercises, submissions, feedback, and progress.

**Acceptance criteria:** Models have clear ownership and relationships; migrations apply cleanly; versioned plans and learner progress can be represented without overwriting history.

## Goal onboarding

### 4. Build the conversational goal-entry screen

**Status:** To do  
**Deliverable:** Build the first screen for entering a learning goal and continuing the onboarding conversation.

**Acceptance criteria:** A learner can enter and edit a goal; the interface displays follow-up questions and handles loading or failed responses without losing text.

### 5. Implement goal interpretation and follow-up questions

**Status:** To do  
**Deliverable:** Extract an intended outcome, starting point, constraints, and missing information from the goal.

**Acceptance criteria:** The learner can review or correct the interpretation; only needed follow-up questions are asked; malformed AI output is rejected or retried safely.

### 6. Persist user goals and onboarding responses

**Status:** To do  
**Deliverable:** Save goals, clarifications, and answers under the learner's account.

**Acceptance criteria:** A learner can leave and return to unfinished onboarding; updates do not create accidental duplicate goals; other accounts cannot view the data.

## Curriculum generation

### 7. Define validated curriculum schemas

**Status:** To do  
**Deliverable:** Define the required shape of a journey, milestones, activities, resource references, exercises, and expected evidence.

**Acceptance criteria:** Generated plans pass schema and relationship checks before saving; invalid or incomplete plans surface a recoverable error.

### 8. Generate and version personalized plans

**Status:** To do  
**Deliverable:** Generate a plan from saved onboarding information and retain revisions.

**Acceptance criteria:** A learner can review the generated plan; regeneration creates a new version without deleting the old one; the active version is clear.

### 9. Display a journey and its individual activities

**Status:** To do  
**Deliverable:** Show the overall journey and each activity's objective, order, and progress.

**Acceptance criteria:** A learner can navigate from the journey to an activity and back; current and completed activities are distinguishable; empty or failed states are handled.

## Learning experience

### 10. Build lesson pages and resource panels

**Status:** To do  
**Deliverable:** Present lessons and supporting resources in an activity view.

**Acceptance criteria:** Lesson content is readable and tied to the activity objective; each resource shows its source and a working link where available.

### 11. Integrate verified resource retrieval

**Status:** To do  
**Deliverable:** Retrieve relevant learning resources and verify their identity and availability before display.

**Acceptance criteria:** Displayed resources have real, reachable references and useful metadata; irrelevant or broken results are filtered; failures do not invent links.

### 12. Add persistent context-aware AI chat

**Status:** To do  
**Deliverable:** Provide tutor chat that uses the learner's goal, plan version, current activity, and progress.

**Acceptance criteria:** Conversation history persists across sessions; responses stay anchored to the current activity; the learner can recover from failed requests.

## Practice and progress

### 13. Create exercises and submission workflows

**Status:** To do  
**Deliverable:** Let learners attempt activities and submit practice work.

**Acceptance criteria:** Exercises have clear instructions; submissions are saved with timestamps and ownership; learners can see their submission state.

### 14. Add basic rubric-based feedback

**Status:** To do  
**Deliverable:** Return feedback against simple explicit criteria.

**Acceptance criteria:** Feedback names the relevant criteria, gives actionable next steps, and does not claim evidence absent from the submission; failed feedback generation can be retried.

### 15. Record competency evidence and resume progress

**Status:** To do  
**Deliverable:** Track what the learner has demonstrated and where to continue.

**Acceptance criteria:** Completion and competency evidence link to activities or submissions; the next recommended activity is clear on return; progress survives sign-out and sign-in.

## Validation and beta

### 16. Test across multiple skill categories

**Status:** To do  
**Deliverable:** Exercise complete journeys across different subjects and learner starting points.

**Acceptance criteria:** A documented test set covers several categories; failures and category-specific weaknesses are recorded and prioritized.

### 17. Evaluate hallucinations, resource relevance and tutor quality

**Status:** To do  
**Deliverable:** Review generated plans, links, tutor answers, and feedback with a repeatable rubric.

**Acceptance criteria:** Evaluation criteria and sample cases are documented; observed errors are recorded; serious correctness or safety issues are addressed before beta.

### 18. Run a small private beta and collect feedback

**Status:** To do  
**Deliverable:** Invite a limited group to use the full flow and report outcomes.

**Acceptance criteria:** Participants can onboard, study, submit work, and resume; feedback is collected on usefulness and friction; findings produce a prioritized follow-up list.

## Release gates

- **Foundation ready:** The applications, database, account access, and initial models work from a clean setup.
- **Journey ready:** A learner can enter a goal, answer follow-ups, generate a validated plan, and navigate activities.
- **Learning loop ready:** Lessons, verified resources, tutor chat, exercises, feedback, and progress work together.
- **Beta ready:** Cross-category tests and quality reviews are complete enough for a small private group.

Billing is outside this MVP backlog. One-time and recurring payment options can be planned after the learning experience has been built and tested.
