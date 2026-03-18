from datetime import date
import os
from typing import Optional
from uuid import uuid4

from fastapi import Depends, FastAPI, HTTPException, Query, status
from fastapi.security import HTTPAuthorizationCredentials, HTTPBearer
from fastapi.middleware.cors import CORSMiddleware
from pydantic import BaseModel, Field

from backend.auth import (
    create_access_token,
    decode_access_token,
    hash_password,
    verify_password,
)


class Settings:
    auth_secret_key: str = os.getenv("APP_AUTH_SECRET_KEY", "change-this-in-production")
    auth_access_token_exp_minutes: int = int(os.getenv("APP_AUTH_ACCESS_TOKEN_EXP_MINUTES", "120"))


settings = Settings()
bearer_scheme = HTTPBearer(auto_error=False)


class Producer(BaseModel):
    id: str
    name: str


class Orchard(BaseModel):
    id: str
    producer_id: str
    name: str
    csg_code: str
    zone: str
    latitude: float
    longitude: float
    owner_name: Optional[str] = None
    crop_type: Optional[str] = None


class Species(BaseModel):
    id: str
    name: str


class Variety(BaseModel):
    id: str
    species_id: str
    name: str


class SampleType(BaseModel):
    id: str
    name: str


class Sampler(BaseModel):
    id: str
    full_name: str
    zones: list[str] = Field(default_factory=list)
    status: str = "active"
    certification_expiry: Optional[str] = None
    photo_url: Optional[str] = None


class SamplingRequestCreate(BaseModel):
    producer_id: str
    orchard_id: str
    species_id: str
    variety_id: str
    sampler_id: str = ""
    scheduled_date: Optional[str] = None
    scheduled_time: str = ""
    priority: str = "medium"
    sample_type: str = ""
    notes: str = ""
    request_number: Optional[str] = None
    producer_name: Optional[str] = ""
    orchard_name: Optional[str] = ""
    csg_code: Optional[str] = ""
    zone: Optional[str] = ""
    latitude: Optional[float] = None
    longitude: Optional[float] = None
    species_name: Optional[str] = ""
    variety_name: Optional[str] = ""
    sampler_name: Optional[str] = ""
    status: Optional[str] = None


class SamplingRequest(SamplingRequestCreate):
    id: str


class User(BaseModel):
    id: str
    email: str
    full_name: str
    role: str = "admin"
    is_active: bool = True
    password_hash: str


class UserPublic(BaseModel):
    id: str
    email: str
    full_name: str
    role: str
    is_active: bool


class RegisterRequest(BaseModel):
    email: str
    full_name: str
    password: str = Field(min_length=8)


class LoginRequest(BaseModel):
    email: str
    password: str


class AuthResponse(BaseModel):
    access_token: str
    token_type: str = "bearer"
    user: UserPublic


def _seed_data() -> dict[str, list]:
    producers = [
        Producer(id="prod-1", name="Agro Norte"),
        Producer(id="prod-2", name="Campos del Sur"),
    ]
    orchards = [
        Orchard(
            id="orch-1",
            producer_id="prod-1",
            name="Huerto Primavera",
            csg_code="CSG-001",
            zone="Norte",
            latitude=25.6866,
            longitude=-100.3161,
            owner_name="Marta López",
            crop_type="Cítricos",
        ),
        Orchard(
            id="orch-2",
            producer_id="prod-2",
            name="Valle Verde",
            csg_code="CSG-002",
            zone="Sur",
            latitude=19.0413,
            longitude=-98.2062,
            owner_name="Carlos Ruiz",
            crop_type="Uva",
        ),
    ]
    species = [
        Species(id="sp-1", name="Naranja"),
        Species(id="sp-2", name="Vid"),
    ]
    varieties = [
        Variety(id="var-1", species_id="sp-1", name="Valencia"),
        Variety(id="var-2", species_id="sp-2", name="Cabernet"),
    ]
    sample_types = [
        SampleType(id="st-1", name="Suelo"),
        SampleType(id="st-2", name="Agua"),
        SampleType(id="st-3", name="Hoja"),
    ]
    samplers = [
        Sampler(
            id="sam-1",
            full_name="Ana Pérez",
            zones=["Norte", "Centro"],
            status="active",
            certification_expiry="2026-12-20",
        ),
        Sampler(
            id="sam-2",
            full_name="Luis García",
            zones=["Sur", "Oriente"],
            status="active",
            certification_expiry="2026-06-10",
        ),
    ]
    requests = [
        SamplingRequest(
            id="req-1",
            request_number="SOL-REQ001",
            producer_id="prod-1",
            producer_name="Agro Norte",
            orchard_id="orch-1",
            orchard_name="Huerto Primavera",
            csg_code="CSG-001",
            zone="Norte",
            latitude=25.6866,
            longitude=-100.3161,
            species_id="sp-1",
            species_name="Naranja",
            variety_id="var-1",
            variety_name="Valencia",
            sampler_id="sam-1",
            sampler_name="Ana Pérez",
            scheduled_date=str(date.today()),
            scheduled_time="10:00",
            priority="high",
            sample_type="st-1",
            notes="Revisión semanal",
            status="assigned",
        ),
        SamplingRequest(
            id="req-2",
            request_number="SOL-REQ002",
            producer_id="prod-2",
            producer_name="Campos del Sur",
            orchard_id="orch-2",
            orchard_name="Valle Verde",
            csg_code="CSG-002",
            zone="Sur",
            latitude=19.0413,
            longitude=-98.2062,
            species_id="sp-2",
            species_name="Vid",
            variety_id="var-2",
            variety_name="Cabernet",
            sampler_id="",
            sampler_name="",
            scheduled_date=None,
            scheduled_time="",
            priority="medium",
            sample_type="st-2",
            notes="Pendiente de asignación",
            status="draft",
        ),
    ]
    users = [
        User(
            id="usr-1",
            email="admin@agrosampling.local",
            full_name="Admin Agro",
            role="admin",
            is_active=True,
            password_hash=hash_password("Admin1234"),
        )
    ]
    return {
        "producers": producers,
        "orchards": orchards,
        "species": species,
        "varieties": varieties,
        "sample_types": sample_types,
        "samplers": samplers,
        "requests": requests,
        "users": users,
    }


store = _seed_data()

app = FastAPI(title="Agro Sampling API", version="0.1.0")

app.add_middleware(
    CORSMiddleware,
    allow_origins=["*"],
    allow_credentials=True,
    allow_methods=["*"],
    allow_headers=["*"],
)


@app.get("/health")
def health():
    return {"status": "ok"}


@app.get("/")
def root():
    return {
        "message": "Agro Sampling API running",
        "docs": "/docs",
        "health": "/health",
    }


def to_public_user(user: User) -> UserPublic:
    return UserPublic(
        id=user.id,
        email=user.email,
        full_name=user.full_name,
        role=user.role,
        is_active=user.is_active,
    )


def find_user_by_email(email: str) -> Optional[User]:
    normalized = email.strip().lower()
    return next((user for user in store["users"] if user.email.lower() == normalized), None)


def get_current_user(
    credentials: HTTPAuthorizationCredentials | None = Depends(bearer_scheme),
) -> User:
    if credentials is None:
        raise HTTPException(
            status_code=status.HTTP_401_UNAUTHORIZED,
            detail="Authorization required",
        )
    payload = decode_access_token(
        credentials.credentials,
        secret_key=settings.auth_secret_key,
    )
    user_id = payload.get("sub")
    user = next((item for item in store["users"] if item.id == user_id), None)
    if user is None or not user.is_active:
        raise HTTPException(
            status_code=status.HTTP_401_UNAUTHORIZED,
            detail="Invalid user",
        )
    return user


@app.get("/api/producers", response_model=list[Producer])
def list_producers(current_user: User = Depends(get_current_user)):
    return store["producers"]


@app.post("/api/auth/register", response_model=AuthResponse)
def register_user(payload: RegisterRequest):
    existing_user = find_user_by_email(payload.email)
    if existing_user:
        raise HTTPException(status_code=409, detail="Email already registered")

    new_user = User(
        id=f"usr-{uuid4().hex[:8]}",
        email=payload.email.strip().lower(),
        full_name=payload.full_name.strip(),
        role="admin",
        is_active=True,
        password_hash=hash_password(payload.password),
    )
    store["users"].append(new_user)

    token = create_access_token(
        subject=new_user.id,
        secret_key=settings.auth_secret_key,
        expires_minutes=settings.auth_access_token_exp_minutes,
    )
    return AuthResponse(access_token=token, user=to_public_user(new_user))


@app.post("/api/auth/login", response_model=AuthResponse)
def login_user(payload: LoginRequest):
    user = find_user_by_email(payload.email)
    if user is None or not verify_password(payload.password, user.password_hash):
        raise HTTPException(
            status_code=status.HTTP_401_UNAUTHORIZED,
            detail="Invalid credentials",
        )
    token = create_access_token(
        subject=user.id,
        secret_key=settings.auth_secret_key,
        expires_minutes=settings.auth_access_token_exp_minutes,
    )
    return AuthResponse(access_token=token, user=to_public_user(user))


@app.get("/api/auth/me", response_model=UserPublic)
def get_me(current_user: User = Depends(get_current_user)):
    return to_public_user(current_user)


@app.get("/api/orchards", response_model=list[Orchard])
def list_orchards(current_user: User = Depends(get_current_user)):
    return store["orchards"]


@app.get("/api/species", response_model=list[Species])
def list_species(current_user: User = Depends(get_current_user)):
    return store["species"]


@app.get("/api/varieties", response_model=list[Variety])
def list_varieties(current_user: User = Depends(get_current_user)):
    return store["varieties"]


@app.get("/api/sample-types", response_model=list[SampleType])
def list_sample_types(current_user: User = Depends(get_current_user)):
    return store["sample_types"]


@app.get("/api/samplers", response_model=list[Sampler])
def list_samplers(status: Optional[str] = Query(default=None), current_user: User = Depends(get_current_user)):
    samplers = store["samplers"]
    if status:
        samplers = [sampler for sampler in samplers if sampler.status == status]
    return samplers


@app.get("/api/sampling-requests", response_model=list[SamplingRequest])
def list_sampling_requests(sort: Optional[str] = Query(default=None), current_user: User = Depends(get_current_user)):
    requests = list(store["requests"])
    if sort == "-scheduled_date":
        with_date = [req for req in requests if req.scheduled_date]
        without_date = [req for req in requests if not req.scheduled_date]
        with_date.sort(key=lambda req: req.scheduled_date, reverse=True)
        requests = with_date + without_date
    return requests


@app.get("/api/sampling-requests/{request_id}", response_model=SamplingRequest)
def get_sampling_request(request_id: str, current_user: User = Depends(get_current_user)):
    request = next((req for req in store["requests"] if req.id == request_id), None)
    if request is None:
        raise HTTPException(status_code=404, detail="Sampling request not found")
    return request


@app.post("/api/sampling-requests", response_model=SamplingRequest)
def create_sampling_request(payload: SamplingRequestCreate, current_user: User = Depends(get_current_user)):
    data = payload.model_dump()
    if not data.get("request_number"):
        data["request_number"] = f"SOL-{uuid4().hex[:8].upper()}"
    if not data.get("status"):
        data["status"] = "assigned" if data.get("sampler_id") else "draft"
    created = SamplingRequest(id=f"req-{uuid4().hex[:8]}", **data)
    store["requests"].append(created)
    return created
