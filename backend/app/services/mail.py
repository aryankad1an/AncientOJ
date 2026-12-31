"""Mail the site sends, through Resend (resend.com)."""

import logging
from concurrent.futures import ThreadPoolExecutor
from html import escape

import httpx

from app.core.config import settings

log = logging.getLogger(__name__)
RESEND = "https://api.resend.com/emails"
# no request waits for mail, nor shows by how long it took whether there was any to send
outbox = ThreadPoolExecutor(1, thread_name_prefix="mail")


def send(to: str, subject: str, before: str, link: str, after: str) -> None:
    """Sends one message: a link, with a few words on either side of it."""
    key = settings.resend_api_key.get_secret_value()
    if not key:
        if settings.live:
            log.error("no mail can be sent: RESEND_API_KEY is not set")
        else:
            # on one's own machine the link is followed from here
            log.warning("mail to %s: %s\n%s", to, subject, link)
        return
    href = escape(link)
    try:
        r = httpx.post(RESEND, timeout=10, headers={"Authorization": f"Bearer {key}"}, json={
            "from": settings.mail_from,
            "to": [to],
            "subject": subject,
            "text": f"{before}\n\n{link}\n\n{after}\n",
            "html": f'<p>{escape(before)}</p><p><a href="{href}">{href}</a></p><p>{escape(after)}</p>',
        })
    except httpx.HTTPError as e:
        log.error("mail was not sent: %s", type(e).__name__)
        return
    if r.is_error:
        # the answer can quote the address, so only its status is kept
        log.error("mail was not sent: Resend answered %s", r.status_code)
