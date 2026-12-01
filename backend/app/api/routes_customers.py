from typing import Optional
from uuid import UUID
from fastapi import APIRouter, Depends, Query

from app.api.deps import WorkspaceContext, get_workspace_context
from app.schemas.customer import CustomerDetailResponse, CustomerOut, CustomerUpdateRequest
from app.services.customer_service import (
    get_customer_detail,
    list_customers,
    update_customer,
)


router = APIRouter(prefix="/api/customers", tags=["customers"])


@router.get("", response_model=list[CustomerOut])
def get_customers(
    search: Optional[str] = Query(default=None),
    limit: int = Query(default=50, ge=1, le=200),
    offset: int = Query(default=0, ge=0),
    ctx: WorkspaceContext = Depends(get_workspace_context),
) -> list[dict]:
    return list_customers(
        conn=ctx.conn,
        workspace_id=ctx.workspace["id"],
        search=search,
        limit=limit,
        offset=offset,
    )


@router.get("/{customer_id}", response_model=CustomerDetailResponse)
def get_customer(
    customer_id: UUID,
    ctx: WorkspaceContext = Depends(get_workspace_context),
) -> dict:
    return get_customer_detail(ctx.conn, ctx.workspace["id"], customer_id)


@router.patch("/{customer_id}", response_model=CustomerDetailResponse)
def patch_customer(
    customer_id: UUID,
    payload: CustomerUpdateRequest,
    ctx: WorkspaceContext = Depends(get_workspace_context),
) -> dict:
    return update_customer(ctx.conn, ctx.workspace["id"], customer_id, payload)
