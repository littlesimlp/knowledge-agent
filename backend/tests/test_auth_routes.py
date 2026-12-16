"""认证接口与中间件测试：用 monkeypatch 临时启用认证。"""

import pytest
from httpx import ASGITransport, AsyncClient

from app.core.auth import hash_password
from app.core.config import settings
from app.core.session import COOKIE_NAME, issue_token
from app.main import app

_PASSWORD = "test-password-123"
_SECRET = "test-secret-456"
_HASH = hash_password(_PASSWORD)


@pytest.fixture
def auth_enabled(monkeypatch):
    monkeypatch.setattr(settings, "require_auth", True)
    monkeypatch.setattr(settings, "auth_password_hash", _HASH)
    monkeypatch.setattr(settings, "auth_secret", _SECRET)


async def test_auth_disabled_passes_through(client: AsyncClient) -> None:
    """认证未配置时保持原有行为，保证旧测试不回归。"""
    assert (await client.get("/api/entries")).status_code == 200


async def test_unauthenticated_returns_401(client: AsyncClient, auth_enabled) -> None:
    assert (await client.get("/api/entries")).status_code == 401


async def test_login_then_access(client: AsyncClient, auth_enabled) -> None:
    login = await client.post("/api/auth/login", json={"password": _PASSWORD})
    assert login.status_code == 200
    assert login.json()["authenticated"] is True
    assert COOKIE_NAME in client.cookies
    assert (await client.get("/api/entries")).status_code == 200


async def test_logout_then_401(client: AsyncClient, auth_enabled) -> None:
    await client.post("/api/auth/login", json={"password": _PASSWORD})
    assert (await client.get("/api/entries")).status_code == 200
    assert (await client.post("/api/auth/logout")).status_code == 204
    assert (await client.get("/api/entries")).status_code == 401


async def test_wrong_password_returns_401(client: AsyncClient, auth_enabled) -> None:
    response = await client.post("/api/auth/login", json={"password": "wrong"})
    assert response.status_code == 401


async def test_tampered_cookie_returns_401(client: AsyncClient, auth_enabled) -> None:
    client.cookies.set(COOKIE_NAME, "9999999999.deadbeef")
    assert (await client.get("/api/entries")).status_code == 401


async def test_expired_token_returns_401(client: AsyncClient, auth_enabled) -> None:
    client.cookies.set(COOKIE_NAME, issue_token(_SECRET, ttl=-1))
    assert (await client.get("/api/entries")).status_code == 401


async def test_status_is_public(client: AsyncClient, auth_enabled) -> None:
    response = await client.get("/api/auth/status")
    assert response.status_code == 200
    assert response.json() == {"authenticated": False, "auth_enabled": True}


async def test_login_cookie_secure_when_https(client: AsyncClient, auth_enabled) -> None:
    """转发头链路的回归测试：scheme=https 时登录 cookie 必须带 Secure。"""
    async with AsyncClient(transport=ASGITransport(app=app), base_url="https://test") as c:
        response = await c.post("/api/auth/login", json={"password": _PASSWORD})
    assert response.status_code == 200
    assert "Secure" in response.headers["set-cookie"]


async def test_login_cookie_not_secure_when_http(client: AsyncClient, auth_enabled) -> None:
    """本地 http 直连时不能带 Secure，否则浏览器不会保存 cookie。"""
    response = await client.post("/api/auth/login", json={"password": _PASSWORD})
    assert response.status_code == 200
    assert "Secure" not in response.headers["set-cookie"]
