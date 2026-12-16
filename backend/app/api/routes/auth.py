"""单用户认证：登录 / 登出 / 状态。

REQUIRE_AUTH 是总开关：关闭时认证不启用（开发/CI 默认行为），
由 main.py 的中间件统一放行；生产由 M6-1d 的启动检查强制要求配置。
"""

from fastapi import APIRouter, HTTPException, Request, Response, status

from app.core.auth import verify_password
from app.core.config import settings
from app.core.session import COOKIE_NAME, TOKEN_TTL_SECONDS, issue_token, verify_token
from app.schemas.auth import AuthStatus, LoginRequest

router = APIRouter(prefix="/api/auth", tags=["auth"])


def _auth_enabled() -> bool:
    return settings.require_auth and bool(settings.auth_password_hash and settings.auth_secret)


@router.get("/status", response_model=AuthStatus, summary="查询登录状态")
async def auth_status(request: Request) -> AuthStatus:
    enabled = _auth_enabled()
    authenticated = enabled and verify_token(
        request.cookies.get(COOKIE_NAME), settings.auth_secret
    )
    return AuthStatus(authenticated=authenticated, auth_enabled=enabled)


@router.post("/login", response_model=AuthStatus, summary="登录")
async def login(payload: LoginRequest, request: Request, response: Response) -> AuthStatus:
    if not _auth_enabled():
        raise HTTPException(
            status_code=status.HTTP_503_SERVICE_UNAVAILABLE,
            detail="认证未配置：请设置 AUTH_PASSWORD_HASH 与 AUTH_SECRET",
        )
    if not verify_password(payload.password, settings.auth_password_hash):
        raise HTTPException(status_code=status.HTTP_401_UNAUTHORIZED, detail="密码错误")

    response.set_cookie(
        key=COOKIE_NAME,
        value=issue_token(settings.auth_secret),
        max_age=TOKEN_TTL_SECONDS,
        httponly=True,
        samesite="lax",
        secure=request.url.scheme == "https",
        path="/",
    )
    return AuthStatus(authenticated=True, auth_enabled=True)


@router.post("/logout", status_code=status.HTTP_204_NO_CONTENT, summary="登出")
async def logout(response: Response) -> None:
    response.delete_cookie(COOKIE_NAME, path="/")
