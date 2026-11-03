const API_BASE_URL = (process.env.NEXT_PUBLIC_API_BASE_URL || "http://localhost:8000").replace(/\/$/, "");

export class OnboardingProviderError extends Error {
  constructor(message, { code = "request_failed", status = 0 } = {}) {
    super(message);
    this.name = "OnboardingProviderError";
    this.code = code;
    this.status = status;
  }
}

function mapResponse(response) {
  return {
    question_key: response.questionKey,
    question: response.question,
    answer: response.answer,
    choice: response.choice || null,
  };
}

function mapInterpretation(interpretation) {
  if (!interpretation) return null;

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

function readError(payload, status) {
  const error = payload?.error;
  return new OnboardingProviderError(
    error?.message || "We couldn’t interpret that goal just yet.",
    { code: error?.code || "request_failed", status },
  );
}

export async function getNextOnboardingStep({ goal, responses, currentStep }) {
  let response;

  try {
    response = await fetch(`${API_BASE_URL}/api/v1/onboarding/interpret/`, {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({
        goal,
        responses: responses.map(mapResponse),
        current_step: currentStep,
      }),
    });
  } catch {
    throw new OnboardingProviderError("We couldn’t reach IJE. Check your connection and try again.");
  }

  let payload;
  try {
    payload = await response.json();
  } catch {
    throw new OnboardingProviderError("IJE returned an unreadable response.", { status: response.status });
  }

  if (!response.ok) throw readError(payload, response.status);

  return {
    type: payload.type,
    interpretation: mapInterpretation(payload.interpretation),
    missingFields: payload.missing_fields || [],
    applicableResponseKeys: payload.applicable_response_keys || [],
    question: payload.question,
  };
}
