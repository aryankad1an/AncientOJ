"""Whether the judge and Labs answer, for the status page."""

import time
from concurrent.futures import ThreadPoolExecutor
from threading import Lock

import httpx

from app.core.config import settings
from app.models.schemas import StatusOut

# asked this often at most, however many read the page
KEPT = 5.0
_lock = Lock()
_last: tuple[float, StatusOut] | None = None


def _up(url: str) -> bool:
    try:
        return httpx.get(f"{url}/health", timeout=2).status_code == 200
    except httpx.HTTPError:
        return False


def read() -> StatusOut:
    global _last
    with _lock:
        if _last is None or time.monotonic() - _last[0] > KEPT:
            with ThreadPoolExecutor(2) as pool:
                judge, labs = pool.map(_up, (settings.judge_url, settings.labs_url))
            _last = (time.monotonic(), StatusOut(judge=judge, labs=labs))
        return _last[1]
