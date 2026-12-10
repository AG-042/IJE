import {
  authenticatedBackendFetch,
  rejectCrossSite,
  responseFromBackend,
  unauthenticatedResponse,
} from "../../../../../../_lib/backend";

async function coach(params, options) {
  const { goalId, activityId } = await params;
  const response = await authenticatedBackendFetch(
    `/api/v1/goals/${encodeURIComponent(goalId)}/journey/activities/${encodeURIComponent(activityId)}/coach/`,
    options,
  );
  return response ? responseFromBackend(response) : unauthenticatedResponse();
}

export async function GET(_request, { params }) {
  return coach(params);
}

export async function POST(request, { params }) {
  const rejected = rejectCrossSite(request);
  if (rejected) return rejected;
  const body = await request.json().catch(() => null);
  if (!body || typeof body.message !== "string" || body.message.length > 500) {
    return Response.json({ error: { message: "Enter a message under 500 characters." } }, { status: 400 });
  }
  return coach(params, { method: "POST", body: JSON.stringify(body) });
}
