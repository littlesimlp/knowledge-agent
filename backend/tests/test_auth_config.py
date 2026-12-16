"""认证启动防线测试：纯函数，不联网、不碰 HTTP。"""

import pytest

from app.core.auth import validate_auth_config


def test_disabled_requires_nothing() -> None:
    validate_auth_config(False, "", "")


def test_enabled_with_full_config() -> None:
    validate_auth_config(True, "scrypt$16384$8$1$c2FsdA==$ZGlnZXN0", "a" * 64)


def test_enabled_missing_hash() -> None:
    with pytest.raises(RuntimeError, match="AUTH_PASSWORD_HASH"):
        validate_auth_config(True, "", "secret")


def test_enabled_missing_secret() -> None:
    with pytest.raises(RuntimeError, match="AUTH_SECRET"):
        validate_auth_config(True, "hash", "")


def test_enabled_missing_both_lists_all() -> None:
    with pytest.raises(RuntimeError) as exc:
        validate_auth_config(True, "", "")
    assert "AUTH_PASSWORD_HASH" in str(exc.value)
    assert "AUTH_SECRET" in str(exc.value)


def test_disabled_ignores_bad_config() -> None:
    """关闭时不校验，保证开发/CI 无凭据也能起。"""
    validate_auth_config(False, "garbage", "garbage")
