"""Pictures members add. OpenAI's moderation (platform.openai.com) looks over each one before it is
kept, and is sent the picture alone: not whose it is, nor what it is called."""

import base64
import binascii
import json
import logging

import httpx

from app.core.config import settings
from app.core.errors import TooMany, Unavailable, Unprocessable, WrongType
from app.core.limits import LIMITS
from app.core.security import Throttle

log = logging.getLogger(__name__)
OPENAI = "https://api.openai.com/v1/moderations"
MODEL = "omni-moderation-latest"
# what no picture here may show. Plain "violence" is left out: it takes in a sword or a war film
REFUSED = ("sexual", "violence/graphic", "self-harm", "self-harm/intent", "self-harm/instructions")
AWAY = "pictures cannot be checked right now, so none can be added; try again shortly"
SVG = "image/svg+xml"
# OpenAI takes so many a day from the whole site, which one member could use up
asked = Throttle(limit=LIMITS["picturesAnHour"], window=60 * 60)


def image_type(data: bytes) -> str | None:
    """What a picture is, from its own first bytes. No SVG: it can carry script."""
    if data.startswith(b"\x89PNG\r\n\x1a\n"):
        return "image/png"
    if data.startswith(b"\xff\xd8\xff"):
        return "image/jpeg"
    if data[:6] in (b"GIF87a", b"GIF89a"):
        return "image/gif"
    if data[:4] == b"RIFF" and data[8:12] == b"WEBP":
        return "image/webp"
    return None


def look_over(member: int, data: bytes, kind: str) -> None:
    """Refuses a picture nobody should be shown, and any at all while there is no telling."""
    if not asked.take(str(member)):
        raise TooMany(f"{asked.limit} pictures an hour is the most; try again later")
    key = settings.openai_api_key.get_secret_value()
    if not key:
        if settings.live:
            log.error("no picture can be checked: OPENAI_API_KEY is not set")
            raise Unavailable(AWAY)
        return
    url = f"data:{kind};base64,{base64.b64encode(data).decode()}"
    try:
        r = httpx.post(OPENAI, timeout=15, headers={"Authorization": f"Bearer {key}"}, json={
            "model": MODEL,
            "input": [{"type": "image_url", "image_url": {"url": url}}],
        })
    except httpx.HTTPError as e:
        log.error("a picture was not checked: %s", type(e).__name__)
        raise Unavailable(AWAY) from None
    if r.status_code == 400:
        log.warning("a picture was not checked: OpenAI could not read it")
        raise Unprocessable("this picture could not be read; try another one")
    try:
        found = r.json()["results"][0]["categories"]
        shown = [name for name in REFUSED if found[name]]
    except (ValueError, LookupError, TypeError):
        log.error("a picture was not checked: OpenAI answered %s", r.status_code)
        raise Unavailable(AWAY) from None
    if shown:
        log.warning("a picture from member %s was refused: %s", member, ", ".join(shown))
        raise Unprocessable("this picture looks explicit or graphic, so it cannot be used here; choose another one")


def look_over_upload(member: int, body: bytes) -> None:
    """The same for one on its way to a Labs project's Files, as the page sends it to labs."""
    try:
        upload = json.loads(body)
        data = base64.b64decode(upload["data"].strip(), validate=True)
        said = upload["type"]
    except (ValueError, LookupError, TypeError, AttributeError, RecursionError, binascii.Error):
        raise Unprocessable("expected a picture") from None
    kind = image_type(data)
    if kind:
        return look_over(member, data, kind)
    # a drawing is not one OpenAI reads; an operator sees it before the problemset does
    if said != SVG:
        raise WrongType("a picture has to be a PNG, JPEG, GIF, WebP or SVG")
