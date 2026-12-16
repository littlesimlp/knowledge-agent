"""Knowledge Agent API 入口。"""

from fastapi import FastAPI, Request
from fastapi.responses import JSONResponse, RedirectResponse

from app.api.routes import ask, auth, entries, imports, search, sources, suggestions
from app.api.routes.settings import router as settings_router
from app.core.auth import validate_auth_config
from app.core.config import settings
from app.core.session import COOKIE_NAME, verify_token

validate_auth_config(settings.require_auth, settings.auth_password_hash, settings.auth_secret)

app = FastAPI(title="Knowledge Agent API", version="0.1.0")

app.include_router(ask.router)
app.include_router(auth.router)
app.include_router(entries.router)
app.include_router(imports.router)
app.include_router(search.router)
app.include_router(settings_router)
app.include_router(sources.router)
app.include_router(suggestions.router)

_AUTH_PUBLIC_PATHS = frozenset(
    {"/health", "/api/auth/login", "/api/auth/logout", "/api/auth/status"}
)


@app.middleware("http")
async def auth_guard(request: Request, call_next):
    """认证默认关闭；启用后保护除白名单外的所有 /api 路径。"""
    path = request.url.path
    enabled = settings.require_auth and bool(settings.auth_password_hash and settings.auth_secret)
    if not enabled or path in _AUTH_PUBLIC_PATHS or not path.startswith("/api/"):
        return await call_next(request)
    if verify_token(request.cookies.get(COOKIE_NAME), settings.auth_secret):
        return await call_next(request)
    return JSONResponse(status_code=401, content={"detail": "未登录或会话已失效"})


@app.get("/", include_in_schema=False)
def root() -> RedirectResponse:
    """访问根路径时跳到交互式文档。"""
    return RedirectResponse(url="/docs")


@app.get("/health")
def health() -> dict[str, str]:
    """存活探针：不查数据库、不调模型，只证明进程活着。"""
    return {"status": "ok"}