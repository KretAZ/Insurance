"""
Shared domain types and schemas for the Insurance Platform.
Used across all microservices.
"""
from __future__ import annotations
from enum import Enum
from typing import Any, Optional
from datetime import datetime, date
from uuid import UUID
from pydantic import BaseModel, Field


# ─── Enums ────────────────────────────────────────────────────────────────────

class ProductLine(str, Enum):
    PROPERTY = "property"
    LIFE = "life"
    HEALTH = "health"
    AUTO = "auto"
    LIABILITY = "liability"
    TRAVEL = "travel"
    GROUP = "group"


class ProductStatus(str, Enum):
    DRAFT = "draft"
    ACTIVE = "active"
    DEPRECATED = "deprecated"
    WITHDRAWN = "withdrawn"


class PolicyStatus(str, Enum):
    QUOTE = "quote"
    PENDING = "pending"
    ACTIVE = "active"
    SUSPENDED = "suspended"
    CANCELLED = "cancelled"
    EXPIRED = "expired"


class ClaimStatus(str, Enum):
    REGISTERED = "registered"
    IN_REVIEW = "in_review"
    DOCUMENTS_REQUIRED = "documents_required"
    ACCEPTED = "accepted"
    REJECTED = "rejected"
    PAID = "paid"
    CLOSED = "closed"


class PaymentFrequency(str, Enum):
    MONTHLY = "monthly"
    QUARTERLY = "quarterly"
    SEMI_ANNUAL = "semi_annual"
    ANNUAL = "annual"


class PortalType(str, Enum):
    AGENT = "agent"
    CUSTOMER = "customer"
    EMPLOYER = "employer"
    EMPLOYEE = "employee"
    ADMIN = "admin"
    DIRECT = "direct"


class UserRole(str, Enum):
    SUPER_ADMIN = "super_admin"
    TENANT_ADMIN = "tenant_admin"
    UNDERWRITER = "underwriter"
    AGENT = "agent"
    EMPLOYER_HR = "employer_hr"
    CUSTOMER = "customer"
    EMPLOYEE = "employee"
    CLAIMS_HANDLER = "claims_handler"


# ─── Base Schemas ──────────────────────────────────────────────────────────────

class TenantContext(BaseModel):
    tenant_id: UUID
    tenant_code: str
    tenant_name: str


class AuditFields(BaseModel):
    created_at: datetime = Field(default_factory=datetime.utcnow)
    updated_at: datetime = Field(default_factory=datetime.utcnow)
    created_by: Optional[str] = None
    updated_by: Optional[str] = None


class PaginationParams(BaseModel):
    page: int = Field(default=1, ge=1)
    page_size: int = Field(default=20, ge=1, le=100)


class PaginatedResponse(BaseModel):
    items: list[Any]
    total: int
    page: int
    page_size: int
    pages: int


class APIResponse(BaseModel):
    success: bool
    data: Optional[Any] = None
    message: Optional[str] = None
    errors: Optional[list[str]] = None


# ─── Domain Events ─────────────────────────────────────────────────────────────

class DomainEvent(BaseModel):
    event_id: UUID
    event_type: str
    tenant_id: UUID
    aggregate_id: UUID
    aggregate_type: str
    payload: dict[str, Any]
    occurred_at: datetime = Field(default_factory=datetime.utcnow)
    version: int = 1
