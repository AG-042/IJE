function mapProgress(progress = {}) {
  return {
    status: progress.status || "not_started",
    percentComplete: progress.percent_complete || 0,
    isCurrent: Boolean(progress.is_current),
    startedAt: progress.started_at || null,
    completedAt: progress.completed_at || null,
  };
}

function mapSummary(progress = {}) {
  return {
    completedActivities: progress.completed_activities || 0,
    totalActivities: progress.total_activities || 0,
    percentComplete: progress.percent_complete || 0,
    isComplete: Boolean(progress.is_complete),
    currentActivityId: progress.current_activity_id || null,
  };
}

function mapActivity(activity = {}) {
  return {
    id: activity.id,
    key: activity.key,
    position: activity.position,
    kind: activity.kind,
    title: activity.title,
    objective: activity.objective,
    estimatedMinutes: activity.estimated_minutes,
    progress: mapProgress(activity.progress),
  };
}

function mapJourneyHeader(goalId, journey = {}) {
  return {
    goalId,
    planId: journey.plan_id,
    versionId: journey.version_id,
    versionNumber: journey.version_number,
    title: journey.title,
    summary: journey.summary,
    estimatedDurationWeeks: journey.estimated_duration_weeks,
    learningOutcomes: journey.learning_outcomes || [],
    progress: mapSummary(journey.progress),
  };
}

export function mapJourneyFromApi(payload) {
  return {
    ...mapJourneyHeader(payload.goal_id, payload.journey),
    milestones: (payload.journey.milestones || []).map((milestone) => ({
      id: milestone.id,
      key: milestone.key,
      position: milestone.position,
      title: milestone.title,
      objective: milestone.objective,
      activities: (milestone.activities || []).map(mapActivity),
    })),
  };
}

export function mapJourneyActivityFromApi(payload) {
  return {
    journey: mapJourneyHeader(payload.goal_id, payload.journey),
    milestone: {
      id: payload.milestone.id,
      key: payload.milestone.key,
      position: payload.milestone.position,
      title: payload.milestone.title,
      objective: payload.milestone.objective,
    },
    activity: {
      ...mapActivity(payload.activity),
      instructions: payload.activity.instructions,
      lessonCoach: payload.activity.lesson_coach === true,
      screenshotFeedback: Boolean(payload.activity.screenshot_feedback),
      expectedEvidence: (payload.activity.expected_evidence || []).map((item) => ({
        key: item.key,
        kind: item.kind,
        description: item.description,
        successCriteria: item.success_criteria || [],
      })),
      exercises: (payload.activity.exercises || []).map((exercise) => ({
        id: exercise.id,
        key: exercise.key,
        position: exercise.position,
        title: exercise.title,
        instructions: exercise.instructions,
        evidenceKeys: exercise.evidence_keys || [],
        rubric: (exercise.rubric || []).map((criterion) => ({
          key: criterion.key,
          label: criterion.label,
          description: criterion.description,
          evidenceKey: criterion.evidence_key,
          weightPercent: criterion.weight_percent,
        })),
        maxAttempts: exercise.max_attempts,
      })),
      lesson: {
        available: Boolean(payload.activity.lesson?.available),
        content: payload.activity.lesson?.content || null,
        schemaVersion: payload.activity.lesson?.schema_version || null,
        generatedAt: payload.activity.lesson?.generated_at || null,
      },
      resources: (payload.activity.resources || []).map((resource) => ({
        id: resource.id,
        title: resource.title,
        url: resource.url,
        sourceName: resource.source_name,
        description: resource.description,
        position: resource.position,
        verifiedAt: resource.verified_at,
      })),
    },
    navigation: {
      previousActivityId: payload.navigation.previous_activity_id,
      nextActivityId: payload.navigation.next_activity_id,
      activityNumber: payload.navigation.activity_number,
      totalActivities: payload.navigation.total_activities,
    },
  };
}

async function read(response, mapper) {
  const payload = await response.json().catch(() => null);
  if (!response.ok) {
    const error = new Error(payload?.error?.message || "We couldn’t open this part of your journey.");
    error.code = payload?.error?.code || "journey_request_failed";
    error.status = response.status;
    error.details = payload?.error?.details || {};
    throw error;
  }
  return mapper(payload);
}

export async function loadJourney(goalId) {
  const response = await fetch(`/api/goals/${encodeURIComponent(goalId)}/journey`, {
    cache: "no-store",
  });
  return read(response, mapJourneyFromApi);
}

export async function loadJourneyActivity(goalId, activityId) {
  const response = await fetch(
    `/api/goals/${encodeURIComponent(goalId)}/journey/activities/${encodeURIComponent(activityId)}`,
    { cache: "no-store" },
  );
  return read(response, mapJourneyActivityFromApi);
}

export async function updateJourneyProgress(goalId, activityId, action) {
  const response = await fetch(
    `/api/goals/${encodeURIComponent(goalId)}/journey/activities/${encodeURIComponent(activityId)}/progress`,
    {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ action }),
    },
  );
  return read(response, mapJourneyActivityFromApi);
}

export function createLessonRequestId() {
  return globalThis.crypto?.randomUUID?.() || `${Date.now()}-${Math.random()}`;
}

export async function generateJourneyLesson(goalId, activityId, requestId) {
  const response = await fetch(
    `/api/goals/${encodeURIComponent(goalId)}/journey/activities/${encodeURIComponent(activityId)}/lesson/generate`,
    {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ request_id: requestId }),
    },
  );
  return read(response, mapJourneyActivityFromApi);
}
