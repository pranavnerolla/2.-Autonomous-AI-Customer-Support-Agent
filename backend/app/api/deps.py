from dataclasses import dataclass
from typing import Any
from fastapi import Depends
import psycopg

from app.core.auth import AuthUser, get_current_user
from app.core.database import get_db
from app.services.workspace_service import get_or_create_workspace_for_user


@dataclass
class WorkspaceContext:
    user: AuthUser
    workspace: dict[str, Any]
    conn: psycopg.Connection


def get_workspace_context(
    user: AuthUser = Depends(get_current_user),
    conn: psycopg.Connection = Depends(get_db),
) -> WorkspaceContext:
    workspace = get_or_create_workspace_for_user(conn, user)
    return WorkspaceContext(user=user, workspace=workspace, conn=conn)
