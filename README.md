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
- [Curriculum generation contract](docs/CURRICULUM_SCHEMA.md) — the validated journey, evidence, rubric, and resource-search schema used before persistence.
- [Curriculum generation and versioning](docs/CURRICULUM_GENERATION.md) — provider configuration, authenticated APIs, retries, and the draft-to-active lifecycle.
- [Adaptive lesson experience](docs/LESSON_EXPERIENCE.md) — lesson generation, saved Markdown, provider settings, retries, and the verified-resource boundary.
- [GitHub project board](https://github.com/users/AG-042/projects/1/views/1) — live task status.

## Current state

The Django API and Next.js web app are scaffolded. The API uses PostgreSQL for persistent storage and provides email/password and Google account access, JWT authentication, a protected current-user endpoint, public stateless goal interpretation, and authenticated curriculum generation with retained versions. The initial learner-owned data model covers goals, onboarding, versioned curricula, activities, resources, tutoring, practice, feedback, and progress. The web app includes a public conversational goal-entry flow at `/onboarding`, an editable interpretation review, authenticated resume support, and a dedicated plan review and activation flow at `/journey/review`.

## Local development

### Prerequisites

- Python 3.13+ for the API
- Node.js 22+ for the web app
- PostgreSQL 17+ when running the API outside Docker
- Docker Desktop (optional, to run both services together)

### Run with Docker

From the repository root:

```bash
cp backend/.env.example backend/.env
# Replace the example secret key and database password in backend/.env.
docker compose up --build
```

Docker Compose loads the Django and PostgreSQL configuration from `backend/.env`, while overriding `POSTGRES_HOST` to the Docker service name `db`. The web app is available at [http://localhost:3000](http://localhost:3000) and the API health endpoint is at [http://localhost:8000/api/health/](http://localhost:8000/api/health/). PostgreSQL data is retained in the `postgres_data` Docker volume. Stop the services with `Ctrl-C`.

### Run without Docker

Create a PostgreSQL database and user matching `backend/.env.example`. In one terminal, install the API dependencies, load the environment, and start Django:

```bash
cd backend
python3 -m venv .venv
source .venv/bin/activate
pip install -r requirements.txt
cp .env.example .env
set -a
source .env
set +a
python manage.py migrate
python manage.py runserver
```

In a second terminal, install and start the web app:

```bash
cd frontend
npm install
npm run dev
```

Copy `frontend/.env.local.example` to `frontend/.env.local` when local frontend configuration is needed.

The Docker frontend installs dependencies from the lockfile at startup. After changing frontend dependencies, run `docker compose restart frontend` to refresh its separate `node_modules` volume. Docker also uses its own `.next` cache so host and container development servers do not overwrite each other's build output.

### Goal onboarding

Open [http://localhost:3000/onboarding](http://localhost:3000/onboarding) or start from the homepage goal input. The Creative Playground flow presents one adaptive question at a time, uses quick choices with custom-answer support, and ends with an editable structured interpretation. A sufficiently detailed goal can complete immediately; otherwise the service asks at most three follow-ups.

`POST /api/v1/onboarding/interpret/` accepts the goal, prior responses, and current step. Every interpretation request contains the complete conversational context, so this public endpoint remains stateless. Learner edits on the final review are authoritative corrections and are not sent back through the model.

Anonymous learners can complete the conversation with a session-scoped browser backup, so a reload or a trip back to the homepage does not restart the current draft. The completion screen connects directly to account creation or sign-in. Once authenticated, the web app moves the full snapshot to `GET/PUT /api/v1/onboarding/session/`, clears the temporary browser copy, and restores the latest unfinished or ready goal on return. A stable client-generated draft ID makes repeated saves idempotent, while every database query is scoped to the authenticated learner. The landing page recognizes returning learners and offers the saved goal before inviting them to start another one.

Local development defaults to the deterministic demo provider:

```env
GOAL_INTERPRETATION_PROVIDER=deterministic
GOAL_INTERPRETATION_THROTTLE=30/hour
```

Demo mode follows predictable heuristics for development and automated tests; it is not AI interpretation. To test the OpenAI provider, set these server-side values in `backend/.env` and restart the backend:

```env
GOAL_INTERPRETATION_PROVIDER=openai
OPENAI_API_KEY=your-server-side-key
OPENAI_MODEL=gpt-6-luna
OPENAI_REASONING_EFFORT=low
OPENAI_TIMEOUT_SECONDS=20
```

Never expose `OPENAI_API_KEY` through a `NEXT_PUBLIC_` variable or commit it. OpenAI mode fails with an explicit configuration error when its key is absent and never falls back to demo mode. `NEXT_PUBLIC_API_BASE_URL` only tells the frontend where to reach Django. The example CORS configuration permits local web servers on ports `3000` and `3001`.

Run the frontend checks with:

```bash
cd frontend
npm run lint
npm test
npm run build
```

### Authentication API

All account routes are versioned under `/api/v1/`:

- `POST /api/v1/auth/register/` creates an account with `email`, `password`, and optional `first_name` and `last_name` fields.
- `POST /api/v1/auth/token/` accepts `email` and `password` and returns access and refresh JWTs.
- `POST /api/v1/auth/token/refresh/` exchanges a refresh JWT for a new access JWT.
- `POST /api/v1/auth/google/` verifies a Google Identity Services ID token and creates or signs in the account.
- `GET /api/v1/me/` returns the signed-in user's account; `PATCH` updates their first or last name.

The browser uses same-origin Next.js route handlers for account access. Access and refresh tokens are stored only in `HttpOnly`, `SameSite=Lax` cookies and are never exposed to client JavaScript. Direct API clients can still send an access token as `Authorization: Bearer <token>`. API failures use one envelope:

```json
{
  "error": {
    "code": "validation_error",
    "message": "Request validation failed.",
    "details": {}
  }
}
```

#### Google account access

Create a Web application OAuth client in [Google Cloud Console](https://console.cloud.google.com/apis/credentials), then add the exact local origins you use, such as `http://localhost:3000` and `http://localhost:3001`, under **Authorized JavaScript origins**. Google sign-up and sign-in use the same button and verified Google identity.

Put the same public OAuth client ID in both local environment files:

```env
# backend/.env
GOOGLE_OAUTH_CLIENT_ID=123456789-example.apps.googleusercontent.com

# frontend/.env.local
NEXT_PUBLIC_GOOGLE_CLIENT_ID=123456789-example.apps.googleusercontent.com
```

Restart both development servers after changing these values. The client ID is public configuration; never place a Google client secret in the frontend. Django verifies the returned ID token's signature, issuer, expiry, and audience before using Google's stable subject identifier. See Google's [web client setup](https://developers.google.com/identity/gsi/web/guides/get-google-api-clientid) and [backend token verification guidance](https://developers.google.com/identity/gsi/web/guides/verify-google-id-token).

Run the backend tests against PostgreSQL with:

```bash
docker compose exec backend python manage.py test
```

### Learning data model

The `learning` Django app separates the MVP domain into related model groups:

- learner profiles, goals, and onboarding responses
- curriculum plans with retained versions, milestones, activities, and verified resources
- activity-scoped tutor conversations and messages
- exercises, submissions, and retained feedback versions
- per-activity progress, competencies, and linked competency evidence

An authenticated learner enters the shared workspace at `/dashboard`: recent unfinished work, real completion totals, and saved ideas. Persistent desktop navigation and a mobile drawer connect the overview, searchable `/journeys` library, plan review, and lessons. Public landing and onboarding remain focused, standalone experiences. The library includes active, completed, still-shaping, ready-for-plan, and archived work. An activated plan opens at `/journey/{goal_id}`. The workspace shows the active version's ordered milestones and activities, derives a suggested current step, and keeps explicit start/completion progress isolated by retained plan version. Individual activity pages at `/journey/{goal_id}/activities/{activity_id}` keep the action brief immediately available, generate and save one adaptive lesson on first open, and show only verified supporting resources. See [the journey workspace contract](docs/JOURNEY_WORKSPACE.md), [lesson experience contract](docs/LESSON_EXPERIENCE.md), and [design system](docs/DESIGN_SYSTEM.md).

Learner-owned records carry an explicit account owner. Model validation prevents relationships from crossing learner accounts, and database constraints protect ordering, version numbers, attempts, scores, and progress ranges.

## Working principles

- Make learning practical: every journey should include activities and evidence of progress.
- Ground recommendations in verified resources and make uncertainty visible.
- Keep the learner in control of their goal and allow plans to be revised.
- Protect learner data and evaluate tutor quality before a wider release.
