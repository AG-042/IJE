from django.http import JsonResponse


def health_check(request):
    """Return a lightweight liveness response for local tooling and deployments."""
    return JsonResponse({"status": "ok", "service": "ije-api"})
