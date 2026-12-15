"""口令哈希纯函数测试：不联网、不碰 HTTP。"""

import pytest

from app.core.auth import hash_password, verify_password


def test_hash_format_is_parseable() -> None:
    encoded = hash_password("correct horse battery staple")

    parts = encoded.split("$")
    assert len(parts) == 6
    assert parts[0] == "scrypt"
    assert [int(x) for x in parts[1:4]] == [16384, 8, 1]


def test_hash_uses_random_salt() -> None:
    a = hash_password("same")
    b = hash_password("same")

    assert a != b
    assert verify_password("same", a) is True
    assert verify_password("same", b) is True


def test_verify_correct_password() -> None:
    assert verify_password("hunter2", hash_password("hunter2")) is True


def test_verify_wrong_password() -> None:
    assert verify_password("hunter3", hash_password("hunter2")) is False


def test_unicode_password_roundtrip() -> None:
    encoded = hash_password("灯塔7419")

    assert verify_password("灯塔7419", encoded) is True
    assert verify_password("灯塔", encoded) is False


@pytest.mark.parametrize(
    "encoded",
    [
        "",
        "not-a-hash",
        "bcrypt$16384$8$1$c2FsdA==$ZGlnZXN0",
        "scrypt$x$8$1$c2FsdA==$ZGlnZXN0",
        "scrypt$16384$8$1$!!!bad-base64$ZGlnZXN0",
        "scrypt$1073741824$8$1$c2FsdA==$ZGlnZXN0",
    ],
)
def test_malformed_hash_returns_false(encoded: str) -> None:
    assert verify_password("whatever", encoded) is False
