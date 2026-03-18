import base64
import binascii
import hashlib
import hmac
import json
import os
import secrets
from datetime import UTC, datetime, timedelta
from typing import Literal

from fastapi import HTTPException, status


PBKDF2_ITERATIONS = 120_000
DEFAULT_TOKEN_ISSUER = "agro-sampling-api"
DEFAULT_TOKEN_AUDIENCE = "agro-sampling-clients"


def _b64url_encode(data: bytes) -> str:
    return base64.urlsafe_b64encode(data).decode("utf-8").rstrip("=")


def _b64url_decode(data: str) -> bytes:
    padding = "=" * (-len(data) % 4)
    return base64.urlsafe_b64decode(data + padding)


def hash_password(password: str) -> str:
    salt = os.urandom(16)
    derived = hashlib.pbkdf2_hmac("sha256", password.encode("utf-8"), salt, PBKDF2_ITERATIONS)
    return f"{_b64url_encode(salt)}:{_b64url_encode(derived)}"


def verify_password(plain_password: str, hashed_password: str) -> bool:
    try:
        salt_b64, digest_b64 = hashed_password.split(":", 1)
        salt = _b64url_decode(salt_b64)
        expected_digest = _b64url_decode(digest_b64)
    except ValueError:
        return False

    candidate = hashlib.pbkdf2_hmac("sha256", plain_password.encode("utf-8"), salt, PBKDF2_ITERATIONS)
    return hmac.compare_digest(candidate, expected_digest)


def _json_to_b64url(value: dict) -> str:
    encoded = json.dumps(value, separators=(",", ":"), sort_keys=True).encode("utf-8")
    return _b64url_encode(encoded)


def _decode_b64url_json(value: str) -> dict:
    return json.loads(_b64url_decode(value).decode("utf-8"))


def hash_token_value(token: str) -> str:
    return hashlib.sha256(token.encode("utf-8")).hexdigest()


def create_signed_token(
    subject: str,
    secret_key: str,
    *,
    expires_minutes: int,
    token_type: Literal["access", "refresh"],
    issuer: str = DEFAULT_TOKEN_ISSUER,
    audience: str = DEFAULT_TOKEN_AUDIENCE,
    token_id: str | None = None,
    extra_claims: dict | None = None,
) -> str:
    now = datetime.now(UTC)
    payload = {
        "sub": subject,
        "typ": token_type,
        "iss": issuer,
        "aud": audience,
        "jti": token_id or secrets.token_urlsafe(18),
        "iat": int(now.timestamp()),
        "exp": int((now + timedelta(minutes=expires_minutes)).timestamp()),
    }
    if extra_claims:
        payload.update(extra_claims)
    header_b64 = _json_to_b64url({"alg": "HS256", "typ": "JWT"})
    payload_b64 = _json_to_b64url(payload)
    signing_input = f"{header_b64}.{payload_b64}"
    signature = hmac.new(secret_key.encode("utf-8"), signing_input.encode("utf-8"), hashlib.sha256).digest()
    return f"{signing_input}.{_b64url_encode(signature)}"


def decode_signed_token(
    token: str,
    secret_key: str,
    *,
    expected_type: Literal["access", "refresh"],
    issuer: str = DEFAULT_TOKEN_ISSUER,
    audience: str = DEFAULT_TOKEN_AUDIENCE,
) -> dict:
    try:
        header_b64, payload_b64, signature_b64 = token.split(".", 2)
    except ValueError as exc:
        raise HTTPException(
            status_code=status.HTTP_401_UNAUTHORIZED,
            detail="Invalid token format",
        ) from exc

    signing_input = f"{header_b64}.{payload_b64}"
    expected_sig = hmac.new(secret_key.encode("utf-8"), signing_input.encode("utf-8"), hashlib.sha256).digest()
    try:
        given_sig = _b64url_decode(signature_b64)
    except (binascii.Error, ValueError) as exc:
        raise HTTPException(
            status_code=status.HTTP_401_UNAUTHORIZED,
            detail="Invalid token format",
        ) from exc
    if not hmac.compare_digest(expected_sig, given_sig):
        raise HTTPException(
            status_code=status.HTTP_401_UNAUTHORIZED,
            detail="Invalid token signature",
        )

    try:
        header = _decode_b64url_json(header_b64)
        payload = _decode_b64url_json(payload_b64)
    except (binascii.Error, ValueError, json.JSONDecodeError) as exc:
        raise HTTPException(
            status_code=status.HTTP_401_UNAUTHORIZED,
            detail="Invalid token format",
        ) from exc
    if header.get("alg") != "HS256" or header.get("typ") != "JWT":
        raise HTTPException(
            status_code=status.HTTP_401_UNAUTHORIZED,
            detail="Invalid token header",
        )
    if payload.get("typ") != expected_type:
        raise HTTPException(
            status_code=status.HTTP_401_UNAUTHORIZED,
            detail="Invalid token type",
        )
    if payload.get("iss") != issuer or payload.get("aud") != audience:
        raise HTTPException(
            status_code=status.HTTP_401_UNAUTHORIZED,
            detail="Invalid token claims",
        )
    if not payload.get("sub") or not payload.get("jti"):
        raise HTTPException(
            status_code=status.HTTP_401_UNAUTHORIZED,
            detail="Invalid token claims",
        )
    exp = payload.get("exp")
    now_ts = int(datetime.now(UTC).timestamp())
    try:
        exp_ts = int(exp)
    except (TypeError, ValueError) as exc:
        raise HTTPException(
            status_code=status.HTTP_401_UNAUTHORIZED,
            detail="Invalid token format",
        ) from exc
    if now_ts >= exp_ts:
        raise HTTPException(
            status_code=status.HTTP_401_UNAUTHORIZED,
            detail="Token expired",
        )
    return payload


def create_access_token(
    subject: str,
    secret_key: str,
    expires_minutes: int = 60,
    *,
    issuer: str = DEFAULT_TOKEN_ISSUER,
    audience: str = DEFAULT_TOKEN_AUDIENCE,
    token_id: str | None = None,
    extra_claims: dict | None = None,
) -> str:
    return create_signed_token(
        subject,
        secret_key,
        expires_minutes=expires_minutes,
        token_type="access",
        issuer=issuer,
        audience=audience,
        token_id=token_id,
        extra_claims=extra_claims,
    )


def create_refresh_token(
    subject: str,
    secret_key: str,
    expires_minutes: int,
    *,
    issuer: str = DEFAULT_TOKEN_ISSUER,
    audience: str = DEFAULT_TOKEN_AUDIENCE,
    token_id: str | None = None,
    extra_claims: dict | None = None,
) -> str:
    return create_signed_token(
        subject,
        secret_key,
        expires_minutes=expires_minutes,
        token_type="refresh",
        issuer=issuer,
        audience=audience,
        token_id=token_id,
        extra_claims=extra_claims,
    )


def decode_access_token(
    token: str,
    secret_key: str,
    *,
    issuer: str = DEFAULT_TOKEN_ISSUER,
    audience: str = DEFAULT_TOKEN_AUDIENCE,
) -> dict:
    return decode_signed_token(
        token,
        secret_key,
        expected_type="access",
        issuer=issuer,
        audience=audience,
    )


def decode_refresh_token(
    token: str,
    secret_key: str,
    *,
    issuer: str = DEFAULT_TOKEN_ISSUER,
    audience: str = DEFAULT_TOKEN_AUDIENCE,
) -> dict:
    return decode_signed_token(
        token,
        secret_key,
        expected_type="refresh",
        issuer=issuer,
        audience=audience,
    )
