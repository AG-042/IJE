# IJE

IJE is the working name for a universal AI-assisted learning platform. A learner describes what they want to achieve, and the product turns that goal into a personalized learning journey with lessons, verified resources, exercises, feedback, and progress tracking.

The first release is a private MVP for testing whether learners can move from a broad goal to useful, measurable progress. Billing comes after the product has been built and tested.

## What the MVP should do

1. Ask about a learner's goal, starting level, constraints, and preferences.
2. Generate a structured, versioned learning journey.
3. Present activities, lessons, and relevant verified resources.
4. Offer context-aware AI tutoring and exercises with basic feedback.
5. Save competency evidence and let learners resume where they stopped.
6. Evaluate quality across several skill categories in a small private beta.

## Project documents

- [Product and MVP plan](docs/PRODUCT_PLAN.md) — product direction, scope, learning flow, architecture, quality standards, and rollout.
- [Development backlog](docs/DEVELOPMENT_BACKLOG.md) — 18 MVP tasks with deliverables and acceptance criteria.
- [GitHub project board](https://github.com/users/AG-042/projects/1/views/1) — live task status.

## Current state

The Django API and Next.js web app have been scaffolded. PostgreSQL, authentication, and domain APIs are the next implementation task.

## Local development

### Prerequisites

- Python 3.13+ for the API
- Node.js 22+ for the web app
- Docker Desktop (optional, to run both services together)

### Run with Docker

From the repository root:

```bash
docker compose up --build
```

The web app is available at [http://localhost:3000](http://localhost:3000) and the API health endpoint is at [http://localhost:8000/api/health/](http://localhost:8000/api/health/). Stop the services with `Ctrl-C`.

### Run without Docker

In one terminal, install the API dependencies and start Django:

```bash
cd backend
python3 -m venv .venv
source .venv/bin/activate
pip install -r requirements.txt
python manage.py migrate
python manage.py runserver
```

In a second terminal, install and start the web app:

```bash
cd frontend
npm install
npm run dev
```

Copy `backend/.env.example` to `backend/.env` and `frontend/.env.local.example` to `frontend/.env.local` when local configuration is needed. The initial health endpoint intentionally has no database dependency; PostgreSQL setup is planned for backlog item 2.

## Working principles

- Make learning practical: every journey should include activities and evidence of progress.
- Ground recommendations in verified resources and make uncertainty visible.
- Keep the learner in control of their goal and allow plans to be revised.
- Protect learner data and evaluate tutor quality before a wider release.
