function mapInterpretationToApi(interpretation) {
  return {
    desired_outcome: interpretation.desiredOutcome,
    skill_area: interpretation.skillArea,
    starting_point: interpretation.startingPoint,
    time_available: interpretation.timeAvailable,
    preferred_approach: interpretation.preferredApproach,
    constraints: interpretation.constraints || [],
    deadline: interpretation.deadline,
  };
}

function mapInterpretationFromApi(interpretation) {
  return {
    desiredOutcome: interpretation.desired_outcome,
    skillArea: interpretation.skill_area,
    startingPoint: interpretation.starting_point,
    timeAvailable: interpretation.time_available,
    preferredApproach: interpretation.preferred_approach,
    constraints: interpretation.constraints || [],
    deadline: interpretation.deadline,
  };
}

function mapResponseToApi(response) {
  return {
    question_key: response.questionKey,
    question: response.question,
    answer: response.answer,
    choice: response.choice || null,
    question_definition: response.questionDefinition,
  };
}

function mapResponseFromApi(response) {
  return {
    questionKey: response.question_key,
    question: response.question,
    answer: response.answer,
    choice: response.choice,
    questionDefinition: response.question_definition,
  };
}

async function read(response) {
  if (response.status === 204) return null;
  const payload = await response.json().catch(() => null);
  if (!response.ok) {
    const error = new Error(payload?.error?.message || "We couldn’t save your progress.");
    error.code = payload?.error?.code || "save_failed";
    error.status = response.status;
    throw error;
  }
  return {
    goalId: payload.goal_id,
    goalStatus: payload.goal_status,
    clientDraftId: payload.client_draft_id,
    goal: payload.goal,
    responses: payload.responses.map(mapResponseFromApi),
    currentStep: payload.current_step,
    state: payload.state,
    interpretation: mapInterpretationFromApi(payload.interpretation),
    missingFields: payload.missing_fields || [],
    currentQuestion: payload.current_question,
  };
}

export async function loadOnboardingSession(goalId = null) {
  const query = goalId ? `?goal=${encodeURIComponent(goalId)}` : "";
  return read(await fetch(`/api/onboarding/session${query}`, { cache: "no-store" }));
}

export async function saveOnboardingSession(session) {
  const response = await fetch("/api/onboarding/session", {
    method: "PUT",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify({
      client_draft_id: session.clientDraftId,
      goal: session.goal,
      responses: session.responses.map(mapResponseToApi),
      current_step: session.currentStep,
      state: session.state,
      interpretation: mapInterpretationToApi(session.interpretation),
      missing_fields: session.missingFields || [],
      current_question: session.currentQuestion,
    }),
  });
  return read(response);
}
