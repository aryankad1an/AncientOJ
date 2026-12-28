"""The status page's question: do the judge and Labs answer?"""

import httpx

from app.services import health


def test_a_service_that_is_down_is_said_to_be_and_asked_only_now_and_then(monkeypatch, anon, gql):
    asked = []

    def get(url, **_):
        asked.append(url)
        if "8091" in url:
            raise httpx.ConnectError("refused")
        return httpx.Response(200)

    monkeypatch.setattr(health.httpx, "get", get)
    monkeypatch.setattr(health, "_last", None)
    assert gql(anon, "status") == {"judge": True, "labs": False}
    gql(anon, "status")
    assert len(asked) == 2
