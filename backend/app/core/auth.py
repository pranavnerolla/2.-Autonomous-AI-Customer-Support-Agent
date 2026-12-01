from dataclasses import dataclass
import time
from typing import Dict, Optional, Tuple
from uuid import UUID

import httpx
import jwt
from fastapi import Depends
from fastapi.security import HTTPAuthorizationCredentials, HTTPBearer

from app.core.config import get_settings
from app.core.exceptions import ServiceNotConfiguredError, UnauthorizedError


security_scheme = HTTPBearer(auto_error=False)

# In-memory short-lived cache for verified Supabase tokens: token -> (AuthUser, expires_at_monotonic)
_TOKEN_CACHE: Dict[str, Tuple["AuthUser", float]] = {}
_CACHE_TTL_SECONDS = 60.0
_MAX_CACHE_ENTRIES = 500


@dataclass(frozen=True)
class AuthUser:
    id: UUID
    email: str
    full_name: Optional[str] = None


def _prune_cache(now: float) -> None:
    if len(_TOKEN_CACHE) < _MAX_CACHE_ENTRIES:
        return
    expired = [k for k, (_, exp) in _TOKEN_CACHE.items() if exp <= now]
    for k in expired:
        _TOKEN_CACHE.pop(k, None)
    if len(_TOKEN_CACHE) >= _MAX_CACHE_ENTRIES:
        _TOKEN_CACHE.clear()


def verify_supabase_token(token: str) -> AuthUser:
    settings = get_settings()

    # 1. Local HS256 verification when SUPABASE_JWT_SECRET is explicitly configured
    if settings.SUPABASE_JWT_SECRET.strip():
        try:
            payload = jwt.decode(
                token,
                settings.SUPABASE_JWT_SECRET.strip(),
                algorithms=["HS256"],
                audience="authenticated",
            )
            sub = payload.get("sub")
            email = payload.get("email", "")
            user_meta = payload.get("user_metadata") or {}
            if not sub:
                raise UnauthorizedError("Invalid token subject")
            return AuthUser(
                id=UUID(str(sub)),
                email=str(email),
                full_name=user_meta.get("full_name") or user_meta.get("name"),
            )
        except jwt.ExpiredSignatureError as exc:
            raise UnauthorizedError("Session expired. Please sign in again.") from exc
        except (jwt.InvalidTokenError, ValueError) as exc:
            raise UnauthorizedError("Invalid authentication token") from exc

    # 2. Supabase Auth introspection endpoint (supports asymmetric & symmetric keys)
    if not settings.is_supabase_configured:
        raise ServiceNotConfiguredError(
            "Supabase Auth is not configured. Set SUPABASE_URL and SUPABASE_ANON_KEY in backend/.env.",
            code="AUTH_NOT_CONFIGURED",
        )

    now = time.monotonic()
    cached = _TOKEN_CACHE.get(token)
    if cached and cached[1] > now:
        return cached[0]

    api_key = settings.SUPABASE_SERVICE_ROLE_KEY.strip() or settings.SUPABASE_ANON_KEY.strip()
    url = f"{settings.SUPABASE_URL.rstrip('/')}/auth/v1/user"

    try:
        with httpx.Client(timeout=8.0) as client:
            resp = client.get(
                url,
                headers={
                    "Authorization": f"Bearer {token}",
                    "apikey": api_key,
                },
            )
    except httpx.RequestError as exc:
        raise ServiceNotConfiguredError(
            f"Unable to reach Supabase Auth service: {exc}",
            code="AUTH_UNREACHABLE",
        ) from exc

    if resp.status_code == 401 or resp.status_code == 403:
        raise UnauthorizedError("Invalid or expired authentication session")
    if resp.status_code >= 400:
        raise UnauthorizedError(f"Authentication verification failed ({resp.status_code})")

    data = resp.json()
    sub = data.get("id")
    if not sub:
        raise UnauthorizedError("Invalid user profile returned from auth provider")

    user_meta = data.get("user_metadata") or {}
    user = AuthUser(
        id=UUID(str(sub)),
        email=str(data.get("email") or ""),
        full_name=user_meta.get("full_name") or user_meta.get("name"),
    )
    _prune_cache(now)
    _TOKEN_CACHE[token] = (user, now + _CACHE_TTL_SECONDS)
    return user


def get_current_user(
    credentials: Optional[HTTPAuthorizationCredentials] = Depends(security_scheme),
) -> AuthUser:
    if credentials is None or not credentials.credentials:
        raise UnauthorizedError("Missing Bearer authentication token")
    return verify_supabase_token(credentials.credentials)
