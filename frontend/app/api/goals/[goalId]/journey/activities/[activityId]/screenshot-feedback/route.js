import { authenticatedBackendFetch, rejectCrossSite, responseFromBackend, unauthenticatedResponse } from "../../../../../../_lib/backend";

export const maxDuration = 35;
const MAX_BYTES = 1_800_000;

function pathFor(goalId, activityId) {
  return `/api/v1/goals/${encodeURIComponent(goalId)}/journey/activities/${encodeURIComponent(activityId)}/screenshot-feedback/`;
}

export async function GET(_request, { params }) {
  const { goalId, activityId } = await params;
  const response = await authenticatedBackendFetch(pathFor(goalId, activityId));
  return response ? responseFromBackend(response) : unauthenticatedResponse();
}

function problem(code, message, status) {
  return Response.json({ error: { code, message, details: {} } }, { status });
}

export async function POST(request, { params }) {
  const rejected = rejectCrossSite(request);
  if (rejected) return rejected;
  if (request.headers.get("x-ije-review-consent") !== "1") {
    return problem("review_consent_required", "Confirm that IJE may send the screenshot for AI feedback.", 400);
  }
  const type = request.headers.get("content-type");
  if (!["image/jpeg", "image/png", "image/webp"].includes(type)) {
    return problem("unsupported_image", "Choose a PNG, JPG, or WebP screenshot.", 415);
  }
  const sizeError = () => problem("image_size", "Choose a screenshot smaller than 1.8 MB.", 413);
  if (Number(request.headers.get("content-length")) > MAX_BYTES) return sizeError();

  const reader = request.body?.getReader();
  if (!reader) return problem("invalid_image", "Choose a screenshot first.", 400);
  const chunks = [];
  let size = 0;
  try {
    for (;;) {
      const { done, value } = await reader.read();
      if (done) break;
      size += value.byteLength;
      if (size > MAX_BYTES) {
        void reader.cancel().catch(() => {});
        return sizeError();
      }
      chunks.push(value);
    }
  } catch {
    return problem("invalid_image", "The upload was interrupted. Try again.", 400);
  }
  if (!size) return problem("invalid_image", "Choose a screenshot first.", 400);
  const { goalId, activityId } = await params;
  const response = await authenticatedBackendFetch(pathFor(goalId, activityId), {
    method: "POST",
    headers: { "Content-Type": type, "X-IJE-Review-Consent": "1" },
    body: Buffer.concat(chunks, size),
  });
  return response ? responseFromBackend(response) : unauthenticatedResponse();
}
