import { clearAuthCookies, rejectCrossSite } from "../../_lib/backend";

export async function POST(request) {
  const rejected = rejectCrossSite(request);
  if (rejected) return rejected;
  await clearAuthCookies();
  return new Response(null, { status: 204 });
}
