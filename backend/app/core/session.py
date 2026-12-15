"""无状态会话：HMAC 签名的 cookie，服务端不建会话表。

token = <expiry_unix>.<hmac_sha256(secret, expiry_unix)>
轮换 AUTH_SECRET 即让所有旧 cookie 失效；登出只是删 cookie。
"""

import hashlib
import hmac
import time

COOKIE_NAME = "ka_session"
TOKEN_TTL_SECONDS = 7 * 24 * 3600


def _sign(secret: str, payload: str) -> str:
    return hmac.new(secret.encode("utf-8"), payload.encode("utf-8"), hashlib.sha256).hexdigest()


def issue_token(secret: str, ttl: int = TOKEN_TTL_SECONDS) -> str:
    expires = str(int(time.time()) + ttl)
    return f"{expires}.{_sign(secret, expires)}"


def verify_token(token: str | None, secret: str) -> bool:
    """签名正确且未过期才为真；任何格式异常返回 False。"""
    if not token or not secret:
        return False
    try:
        payload, signature = token.split(".", 1)
        if not hmac.compare_digest(signature, _sign(secret, payload)):
            return False
        return int(payload) > int(time.time())
    except (ValueError, TypeError):
        return False
