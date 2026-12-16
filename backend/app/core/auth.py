"""单用户认证：scrypt 口令哈希与校验。

明文密码绝不落库、不写日志；.env 里只存 AUTH_PASSWORD_HASH。
格式：scrypt$<n>$<r>$<p>$<salt_b64>$<digest_b64>
参数写进字符串，是为了将来调参后旧 hash 仍可校验。
"""

import base64
import hashlib
import hmac
import secrets

_ALGORITHM = "scrypt"
_N = 1 << 14          # 16384
_R = 8
_P = 1
_DKLEN = 32
_SALT_BYTES = 16
# 校验时拒绝异常参数，避免恶意 hash 触发超大内存分配
_MAX_HASH_BYTES = 64 * 1024 * 1024


def _b64(data: bytes) -> str:
    return base64.b64encode(data).decode("ascii")


def _unb64(text: str) -> bytes:
    return base64.b64decode(text, validate=True)


def hash_password(password: str) -> str:
    """生成可存储的 scrypt 哈希（含随机 salt）。"""
    salt = secrets.token_bytes(_SALT_BYTES)
    digest = hashlib.scrypt(
        password.encode("utf-8"), salt=salt, n=_N, r=_R, p=_P, dklen=_DKLEN
    )
    return "$".join((_ALGORITHM, str(_N), str(_R), str(_P), _b64(salt), _b64(digest)))


def verify_password(password: str, encoded: str) -> bool:
    """常量时间校验；任何格式异常都返回 False，不抛异常。"""
    try:
        algorithm, n, r, p, salt_b64, digest_b64 = encoded.split("$")
        if algorithm != _ALGORITHM:
            return False
        cost_n, cost_r, cost_p = int(n), int(r), int(p)
        if cost_n <= 0 or cost_r <= 0 or cost_p <= 0:
            return False
        if 128 * cost_n * cost_r * cost_p > _MAX_HASH_BYTES:
            return False
        salt = _unb64(salt_b64)
        expected = _unb64(digest_b64)
        if not expected:
            return False
    except (ValueError, TypeError):
        # binascii.Error 是 ValueError 的子类，坏 base64 也落到这里
        return False

    try:
        actual = hashlib.scrypt(
            password.encode("utf-8"),
            salt=salt,
            n=cost_n,
            r=cost_r,
            p=cost_p,
            dklen=len(expected),
        )
    except (ValueError, MemoryError, OverflowError):
        return False
    return hmac.compare_digest(actual, expected)

def validate_auth_config(require_auth: bool, password_hash: str, secret: str) -> None:
    """启动时校验认证配置；REQUIRE_AUTH=true 但凭据不全则直接拒绝启动。"""
    if not require_auth:
        return
    missing = [
        name
        for name, value in (
            ("AUTH_PASSWORD_HASH", password_hash),
            ("AUTH_SECRET", secret),
        )
        if not value
    ]
    if missing:
        raise RuntimeError(f"REQUIRE_AUTH=true 但缺少配置：{', '.join(missing)}")
