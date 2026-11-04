function mapEvidence(item) {
  return {
    key: item.key,
    kind: item.kind,
    description: item.description,
    successCriteria: item.success_criteria || [],
  };
}

function mapResourceSearch(item) {
  return {
    key: item.key,
    position: item.position,
    title: item.title,
    purpose: item.purpose,
    searchQuery: item.search_query,
    preferredFormats: item.preferred_formats || [],
    selectionCriteria: item.selection_criteria || [],
  };
}

function mapExercise(item) {
  return {
    id: item.id,
    key: item.key,
    position: item.position,
    title: item.title,
    instructions: item.instructions,
    evidenceKeys: item.evidence_keys || [],
    rubric: (item.rubric || []).map((criterion) => ({
      key: criterion.key,
      label: criterion.label,
      description: criterion.description,
      evidenceKey: criterion.evidence_key,
      weightPercent: criterion.weight_percent,
    })),
    maxAttempts: item.max_attempts,
  };
}

function mapActivity(item) {
  return {
    id: item.id,
    key: item.key,
    position: item.position,
    kind: item.kind,
    title: item.title,
    objective: item.objective,
    instructions: item.instructions,
    estimatedMinutes: item.estimated_minutes,
    expectedEvidence: (item.expected_evidence || []).map(mapEvidence),
    resourceSearches: (item.resource_searches || []).map(mapResourceSearch),
    exercises: (item.exercises || []).map(mapExercise),
  };
}

function mapVersion(version) {
  return {
    id: version.id,
    versionNumber: version.version_number,
    status: version.status,
    title: version.title,
    summary: version.summary,
    estimatedDurationWeeks: version.estimated_duration_weeks,
    learningOutcomes: version.learning_outcomes || [],
    schemaVersion: version.schema_version,
    baseVersionId: version.base_version_id,
    changeRequest: version.change_request,
    createdAt: version.created_at,
    publishedAt: version.published_at,
    milestones: (version.milestones || []).map((milestone) => ({
      id: milestone.id,
      key: milestone.key,
      position: milestone.position,
      title: milestone.title,
      objective: milestone.objective,
      activities: (milestone.activities || []).map(mapActivity),
    })),
  };
}

export function mapCurriculumFromApi(payload) {
  return {
    goalId: payload.goal_id,
    plan: {
      id: payload.plan.id,
      title: payload.plan.title,
      summary: payload.plan.summary,
      activeVersionId: payload.plan.active_version_id,
      selectedVersion: mapVersion(payload.plan.selected_version),
      versions: (payload.plan.versions || []).map((version) => ({
        id: version.id,
        versionNumber: version.version_number,
        status: version.status,
        title: version.title,
        changeRequest: version.change_request,
        createdAt: version.created_at,
        publishedAt: version.published_at,
      })),
    },
  };
}

async function read(response) {
  const payload = await response.json().catch(() => null);
  if (!response.ok) {
    const error = new Error(payload?.error?.message || "We couldn’t shape your game plan just yet.");
    error.code = payload?.error?.code || "curriculum_request_failed";
    error.status = response.status;
    error.details = payload?.error?.details || {};
    throw error;
  }
  return mapCurriculumFromApi(payload);
}

export function createGenerationRequestId() {
  return globalThis.crypto?.randomUUID?.()
    || `ije-${Date.now()}-${Math.random().toString(16).slice(2)}`;
}

export async function loadCurriculum(goalId, versionId = null) {
  const query = versionId ? `?version=${encodeURIComponent(versionId)}` : "";
  return read(await fetch(`/api/goals/${encodeURIComponent(goalId)}/curriculum${query}`, { cache: "no-store" }));
}

export async function generateCurriculum(goalId, request) {
  return read(await fetch(`/api/goals/${encodeURIComponent(goalId)}/curriculum/generate`, {
    method: "POST",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify({
      request_id: request.requestId,
      base_version_id: request.baseVersionId || null,
      change_request: request.changeRequest || null,
    }),
  }));
}

export async function activateCurriculum(goalId, versionId) {
  return read(await fetch(
    `/api/goals/${encodeURIComponent(goalId)}/curriculum/versions/${encodeURIComponent(versionId)}/activate`,
    { method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify({}) },
  ));
}
