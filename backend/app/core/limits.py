"""How long, how many and how often: `frontend/data/limits.json`, which the site's forms read too."""

import json

from app.core.config import BACKEND

LIMITS = json.loads((BACKEND / "data" / "limits.json").read_text())
