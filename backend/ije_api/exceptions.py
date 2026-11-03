"""Consistent error responses for the public API."""

from rest_framework.exceptions import ValidationError
from rest_framework.response import Response
from rest_framework.views import exception_handler


STATUS_CODES = {
    400: "bad_request",
    401: "not_authenticated",
    403: "permission_denied",
    404: "not_found",
    405: "method_not_allowed",
    429: "throttled",
}


def api_exception_handler(exc, context):
    """Wrap DRF errors in a stable, machine-readable envelope."""

    response = exception_handler(exc, context)
    if response is None:
        return Response(
            {
                "error": {
                    "code": "internal_error",
                    "message": "An unexpected error occurred.",
                    "details": None,
                }
            },
            status=500,
        )

    details = response.data
    if isinstance(details, dict) and "detail" in details:
        message = str(details["detail"])
    elif isinstance(exc, ValidationError):
        message = "Request validation failed."
    else:
        message = "The request could not be completed."

    if isinstance(details, dict) and isinstance(details.get("code"), str):
        code = details["code"]
    elif isinstance(exc, ValidationError):
        code = "validation_error"
    else:
        code = STATUS_CODES.get(response.status_code, "api_error")

    response.data = {
        "error": {
            "code": code,
            "message": message,
            "details": details,
        }
    }
    return response
