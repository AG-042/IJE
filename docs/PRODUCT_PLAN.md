# IJE product and MVP plan

IJE is a working name for a universal AI-assisted learning platform. The product helps a person turn a learning goal into a guided journey, practice the skill, receive feedback, and see evidence of progress.

This document captures the current product direction. It is a planning document, not a claim that these features are implemented. See [the development backlog](DEVELOPMENT_BACKLOG.md) for the build tasks.

## Product goal

A learner should be able to say what they want to learn, explain their current situation, and receive a plan that feels relevant, achievable, and adaptable. The product should then help them complete activities rather than merely produce a list of topics.

Success for the private MVP means a learner can:

- Start with a natural-language goal and answer useful follow-up questions.
- Review a coherent journey with milestones and activities.
- Open a lesson, use relevant resources, ask questions, and complete an exercise.
- Receive feedback tied to a simple rubric.
- Return later and resume with saved context and progress.

## Who the MVP is for

The initial audience is self-directed learners with a concrete outcome in mind, including beginners and people changing or extending an existing skill. The MVP should be tested across multiple categories rather than tuned to only one subject.

Early onboarding should capture the desired outcome, prior knowledge, available time, preferred learning style or constraints, and any deadline. The learner should be able to correct the system's interpretation before a plan is generated.

## MVP learning flow

1. **Describe the goal.** The learner enters a goal conversationally.
2. **Clarify it.** The system extracts an outcome, skill area, starting point, constraints, and open questions. It asks only the follow-ups needed to make a useful plan.
3. **Create the journey.** The system generates a structured curriculum with milestones, activities, resources, exercises, and expected evidence. The learner can review and regenerate a version.
4. **Work through activities.** Each activity provides a lesson, resource panel, tutor chat, and a practical task where appropriate.
5. **Practice and get feedback.** The learner submits an exercise. A basic rubric produces actionable feedback and records what the submission demonstrates.
6. **Resume and adjust.** Progress, submissions, conversation context, and plan versions persist. The learner can return to the next useful activity or revise the plan.

## MVP scope

### In scope

- Account access and saved learner data.
- Conversational onboarding with goal interpretation and follow-up questions.
- Validated, versioned personalized learning plans.
- Journey, activity, and lesson views.
- Verified resource retrieval and clear resource attribution.
- Persistent AI chat scoped to the learner's current goal, plan, and activity.
- Exercises, submissions, rubric-based feedback, competency evidence, and resume progress.
- Testing across several skill categories, quality evaluation, and a small private beta.

### Later phases

- One-time and recurring payment options. Build and test the learning experience before billing.
- Broader public launch, advanced assessments, social features, and integrations beyond what the private beta needs.

## Proposed architecture

The planned stack is **Next.js** for the learner-facing web app, **Django** for the API and business logic, and **PostgreSQL** for persistent data. This is a starting design and should be confirmed during setup.

The API should separate authentication, goals and onboarding, curriculum versions, activities and resources, tutor conversations, exercises and feedback, and progress or competency evidence. AI output must be validated before it becomes a curriculum or stored feedback. Long-running generation and retrieval work may need background jobs as the MVP matures.

An initial data model can include User, Goal, OnboardingResponse, CurriculumPlan, PlanVersion, Milestone, Activity, Resource, Conversation, Message, Exercise, Submission, Feedback, Competency, and CompetencyEvidence. Exact fields and relationships should be settled during implementation.

## AI and content quality

- Use explicit schemas for generated plans and validate required fields, activity ordering, and references before saving.
- Keep original and revised plan versions so a learner can understand what changed.
- Retrieve resources from a defined set of trustworthy sources or verify them before display; do not present invented links as real resources.
- Give the tutor the relevant goal, plan, activity, and progress context while limiting unnecessary personal data.
- Have feedback cite rubric criteria and the learner's submission, and make uncertainty clear when evidence is weak.
- Keep a way to report poor resources, misleading guidance, or unhelpful feedback during the beta.

## Privacy and reliability

Use normal account protections, least-privilege access to learner records, and clear retention rules for conversations and submissions. Avoid storing more personal detail than the learning experience needs. Handle failed generation, missing resources, and incomplete AI output gracefully so the learner can retry without losing work.

## Evaluation plan

Before the private beta, run end-to-end journeys in several skill categories and at different starting levels. Review:

- Goal interpretation and whether follow-up questions improve the plan.
- Curriculum coherence, difficulty, and activity usefulness.
- Resource validity and relevance.
- Tutor correctness, grounding, and ability to stay in context.
- Feedback quality, rubric consistency, and whether competency evidence is justified.
- Whether learners can resume without losing context or progress.

Use a mix of scripted cases, human review, and actual learner feedback. Record failure examples and improve the system before widening access.

## Private beta and decision points

Invite a small group of learners, observe where they stop or become confused, and collect feedback on plan quality, resources, tutoring, exercises, and progress. The beta should inform whether the product helps people make measurable progress and which skill categories work best.

After the beta, decide which gaps to fix before a wider release. Revisit billing only after the core learning flow has been built, tested, and shown to be useful.

## Open questions

- Which skill categories and learner profiles should be included in the first beta?
- Which resource sources can be verified reliably and used legally?
- What level of human review is needed for generated plans and feedback?
- How should competency evidence be judged for subjects without an objective answer?
- What retention and deletion controls should learners have for chat and submissions?
