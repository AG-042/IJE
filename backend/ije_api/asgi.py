"""ASGI config for IJE."""

import os

from django.core.asgi import get_asgi_application

os.environ.setdefault("DJANGO_SETTINGS_MODULE", "ije_api.settings")

application = get_asgi_application()
