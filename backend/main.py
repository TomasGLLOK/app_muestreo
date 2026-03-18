from datetime import date, datetime, timezone
from collections import defaultdict, deque
import base64
import binascii
import hashlib
import hmac
import json
import os
from pathlib import Path
import re
import sqlite3
from threading import Lock
from typing import Optional
from urllib import error as urllib_error
from urllib import request as urllib_request
from uuid import uuid4

from fastapi import Depends, FastAPI, HTTPException, Query, Request, Response, status
from fastapi.responses import FileResponse
from fastapi.middleware.cors import CORSMiddleware
from fastapi.security import HTTPAuthorizationCredentials, HTTPBearer
from pydantic import BaseModel, Field

from backend.auth import (
    create_access_token,
    create_refresh_token,
    decode_access_token,
    decode_refresh_token,
    hash_password,
    hash_token_value,
    verify_password,
)
from backend.chile_regions import infer_chile_region_from_coords, list_chile_region_names


def parse_csv_env(value: str) -> list[str]:
    return [item.strip() for item in (value or "").split(",") if item.strip()]


class Settings:
    auth_secret_key: str = os.getenv("APP_AUTH_SECRET_KEY", "").strip()
    auth_access_token_exp_minutes: int = int(os.getenv("APP_AUTH_ACCESS_TOKEN_EXP_MINUTES", "10"))
    auth_refresh_token_exp_minutes: int = int(os.getenv("APP_AUTH_REFRESH_TOKEN_EXP_MINUTES", "43200"))
    auth_token_issuer: str = os.getenv("APP_AUTH_TOKEN_ISSUER", "agro-sampling-api")
    auth_token_audience: str = os.getenv("APP_AUTH_TOKEN_AUDIENCE", "agro-sampling-clients")
    auth_login_rate_limit: int = int(os.getenv("APP_AUTH_LOGIN_RATE_LIMIT", "10"))
    auth_register_rate_limit: int = int(os.getenv("APP_AUTH_REGISTER_RATE_LIMIT", "5"))
    auth_rate_limit_window_seconds: int = int(os.getenv("APP_AUTH_RATE_LIMIT_WINDOW_SECONDS", "300"))
    cors_allowed_origins: list[str] = parse_csv_env(
        os.getenv(
            "APP_CORS_ALLOWED_ORIGINS",
            "http://127.0.0.1:5173,http://localhost:5173,http://127.0.0.1:8081,http://localhost:8081",
        )
    )
    auth_cookie_secure: bool = os.getenv("APP_AUTH_COOKIE_SECURE", "0") == "1"
    auth_cookie_samesite: str = os.getenv("APP_AUTH_COOKIE_SAMESITE", "lax").strip().lower()
    auth_cookie_domain: Optional[str] = os.getenv("APP_AUTH_COOKIE_DOMAIN", "").strip() or None
    auth_access_cookie_name: str = os.getenv("APP_AUTH_ACCESS_COOKIE_NAME", "agro_access")
    auth_refresh_cookie_name: str = os.getenv("APP_AUTH_REFRESH_COOKIE_NAME", "agro_refresh")
    auth_csrf_cookie_name: str = os.getenv("APP_AUTH_CSRF_COOKIE_NAME", "agro_csrf")
    db_path: str = os.getenv("APP_DB_PATH", "backend/agro.db")
    sampler_cert_upload_dir: str = os.getenv("APP_SAMPLER_CERT_UPLOAD_DIR", "backend/uploads/sampler-certificates")
    push_enabled: bool = os.getenv("APP_PUSH_ENABLED", "1") == "1"
    push_timeout_seconds: float = float(os.getenv("APP_PUSH_TIMEOUT_SECONDS", "2"))


settings = Settings()
bearer_scheme = HTTPBearer(auto_error=False)
AUTH_MODE_COOKIE = "cookie"
AUTH_MODE_HEADER_NAME = "x-auth-mode"
AUTH_CSRF_HEADER_NAME = "x-csrf-token"


def validate_settings(cfg: Settings) -> None:
    if not cfg.auth_secret_key:
        raise RuntimeError("APP_AUTH_SECRET_KEY is required")
    if cfg.auth_secret_key == "change-this-in-production":
        raise RuntimeError("APP_AUTH_SECRET_KEY must not use the insecure default placeholder")
    if len(cfg.auth_secret_key) < 32:
        raise RuntimeError("APP_AUTH_SECRET_KEY must be at least 32 characters")
    if cfg.auth_access_token_exp_minutes <= 0:
        raise RuntimeError("APP_AUTH_ACCESS_TOKEN_EXP_MINUTES must be greater than 0")
    if cfg.auth_refresh_token_exp_minutes <= 0:
        raise RuntimeError("APP_AUTH_REFRESH_TOKEN_EXP_MINUTES must be greater than 0")
    if cfg.auth_cookie_samesite not in {"lax", "strict", "none"}:
        raise RuntimeError("APP_AUTH_COOKIE_SAMESITE must be one of: lax, strict, none")
    if cfg.auth_cookie_samesite == "none" and not cfg.auth_cookie_secure:
        raise RuntimeError("APP_AUTH_COOKIE_SECURE must be enabled when APP_AUTH_COOKIE_SAMESITE is none")


validate_settings(settings)


class Organization(BaseModel):
    id: str
    name: str


class Producer(BaseModel):
    id: str
    name: str
    legal_name: Optional[str] = None


class Orchard(BaseModel):
    id: str
    producer_id: str
    name: str
    csg_code: str
    zone: str
    latitude: float
    longitude: float
    clean_address: Optional[str] = None
    status: str = "active"
    owner_name: Optional[str] = None
    crop_type: Optional[str] = None
    region: Optional[str] = None
    country: Optional[str] = None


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
    rut_dni: str = ""
    first_names: str = ""
    last_names: str = ""
    experience_description: str = ""
    email: str = ""
    phone: str = ""
    zones: list[str] = Field(default_factory=list)
    status: str = "active"
    certification_expiry: Optional[str] = None
    photo_url: Optional[str] = None
    country: str = ""
    region: Optional[str] = None
    regions: list[str] = Field(default_factory=list)
    certificates: list[dict] = Field(default_factory=list)


class SamplerProfileUpdate(BaseModel):
    rut_dni: str
    first_names: str
    last_names: str
    experience_description: str = ""
    email: str
    phone: str
    country: str
    regions: list[str] = Field(default_factory=list)
    region: Optional[str] = None


class SamplerCertificateUploadRequest(BaseModel):
    file_name: str
    content_base64: str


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
    sample_kind: str = ""
    production_type: str = ""
    sampling_pattern: str = ""
    sampling_service_type: str = ""
    sampling_stage: str = ""
    sampling_stage_other: str = ""
    notes: str = ""
    request_number: Optional[str] = None
    producer_name: Optional[str] = ""
    orchard_name: Optional[str] = ""
    csg_code: Optional[str] = ""
    zone: Optional[str] = ""
    region: Optional[str] = ""
    country: Optional[str] = ""
    latitude: Optional[float] = None
    longitude: Optional[float] = None
    species_name: Optional[str] = ""
    variety_name: Optional[str] = ""
    sampler_name: Optional[str] = ""
    status: Optional[str] = None
    execution_field_condition: Optional[str] = ""
    execution_has_erosion: Optional[str] = ""
    execution_phenological_stage: Optional[str] = ""
    execution_recent_weather: Optional[str] = ""
    execution_irrigation: Optional[str] = ""
    execution_drift_risk: Optional[str] = ""
    execution_visible_residues: Optional[str] = ""
    execution_perimeter_closure: Optional[str] = ""
    execution_sample_count: Optional[int] = None
    execution_sample_quantity: Optional[float] = None
    execution_temperature_c: Optional[float] = None
    execution_container_type: Optional[str] = ""
    execution_container_type_other: Optional[str] = ""
    execution_sample_delivery: Optional[str] = ""
    execution_sample_delivery_other: Optional[str] = ""


class SamplingRequest(SamplingRequestCreate):
    id: str


class SamplerExecutionStartRequest(BaseModel):
    field_condition: str
    has_erosion: str
    phenological_stage: str
    recent_weather: str
    irrigation: str
    drift_risk: str
    visible_residues: str
    perimeter_closure: str
    sample_count: int
    sample_quantity: float
    temperature_c: float
    container_type: str
    container_type_other: str = ""
    sample_delivery: str
    sample_delivery_other: str = ""


class SamplerDecisionRequest(BaseModel):
    decision: str
    comment: str = ""


class ReassignSamplerRequest(BaseModel):
    sampler_id: str


class NotificationItem(BaseModel):
    id: str
    title: str
    message: str
    type: str = "info"
    is_read: bool = False
    created_at: str
    related_request_id: Optional[str] = None


class PushTokenUpsertRequest(BaseModel):
    token: str
    platform: str = "unknown"


class User(BaseModel):
    id: str
    email: str
    full_name: str
    role: str = "admin"
    is_active: bool = True
    password_hash: str
    organization_id: str = ""
    country: str
    sampler_id: Optional[str] = None


class UserPublic(BaseModel):
    id: str
    email: str
    full_name: str
    role: str
    is_active: bool
    organization_id: str = ""
    organization_name: str
    country: str
    sampler_id: Optional[str] = None


class RegisterRequest(BaseModel):
    email: str
    full_name: str
    organization_id: str
    country: str
    password: str = Field(min_length=8)


class SamplerRegisterRequest(BaseModel):
    rut_dni: str
    first_names: str
    last_names: str
    experience_description: str = ""
    email: str
    phone: str
    country: str
    regions: list[str] = Field(default_factory=list)
    region: Optional[str] = None
    password: str = Field(min_length=8)


class LoginRequest(BaseModel):
    email: str
    password: str


class RefreshTokenRequest(BaseModel):
    refresh_token: Optional[str] = None


class LogoutRequest(BaseModel):
    refresh_token: Optional[str] = None


class AuthResponse(BaseModel):
    access_token: str
    refresh_token: str
    token_type: str = "bearer"
    user: UserPublic


class WebAuthResponse(BaseModel):
    token_type: str = "bearer"
    user: UserPublic


COUNTRIES = [
    "Argentina",
    "Bolivia",
    "Brazil",
    "Canada",
    "Chile",
    "Colombia",
    "Costa Rica",
    "Dominican Republic",
    "Ecuador",
    "El Salvador",
    "Guatemala",
    "Honduras",
    "Mexico",
    "Nicaragua",
    "Panama",
    "Paraguay",
    "Peru",
    "Spain",
    "United States",
    "Uruguay",
    "Venezuela",
]

SPANISH_COUNTRIES = {
    "Argentina",
    "Bolivia",
    "Brazil",
    "Chile",
    "Colombia",
    "Costa Rica",
    "Dominican Republic",
    "Ecuador",
    "El Salvador",
    "Guatemala",
    "Honduras",
    "Mexico",
    "Nicaragua",
    "Panama",
    "Paraguay",
    "Peru",
    "Spain",
    "Uruguay",
    "Venezuela",
}

MEXICO_STATES = [
    "Aguascalientes",
    "Baja California",
    "Baja California Sur",
    "Campeche",
    "Chiapas",
    "Chihuahua",
    "Ciudad de México",
    "Coahuila",
    "Colima",
    "Durango",
    "Estado de México",
    "Guanajuato",
    "Guerrero",
    "Hidalgo",
    "Jalisco",
    "Michoacán",
    "Morelos",
    "Nayarit",
    "Nuevo León",
    "Oaxaca",
    "Puebla",
    "Querétaro",
    "Quintana Roo",
    "San Luis Potosí",
    "Sinaloa",
    "Sonora",
    "Tabasco",
    "Tamaulipas",
    "Tlaxcala",
    "Veracruz",
    "Yucatán",
    "Zacatecas",
]


def validate_password_policy(password: str) -> None:
    checks = [
        (len(password) >= 8, "Password must be at least 8 characters long"),
        (re.search(r"[A-Z]", password) is not None, "Password must include at least one uppercase letter"),
        (re.search(r"[a-z]", password) is not None, "Password must include at least one lowercase letter"),
        (re.search(r"[0-9]", password) is not None, "Password must include at least one number"),
        (re.search(r"[^A-Za-z0-9]", password) is not None, "Password must include at least one special character"),
    ]
    for ok, message in checks:
        if not ok:
            raise HTTPException(status_code=400, detail=message)


def list_regions_by_country(country: str) -> list[str]:
    normalized = country.strip().lower()
    if normalized in {"chile", "cl"}:
        return list_chile_region_names()
    if normalized in {"mexico", "méxico", "mx"}:
        return MEXICO_STATES
    return []


def normalize_spaces(value: str) -> str:
    return re.sub(r"\s+", " ", (value or "").strip())


def build_full_name(first_names: str, last_names: str) -> str:
    combined = f"{normalize_spaces(first_names)} {normalize_spaces(last_names)}".strip()
    return combined


def split_full_name(full_name: str) -> tuple[str, str]:
    tokens = normalize_spaces(full_name).split(" ")
    if not tokens or tokens == [""]:
        return "", ""
    if len(tokens) == 1:
        return tokens[0], ""
    return " ".join(tokens[:-1]), tokens[-1]


def parse_certificates_json(raw: Optional[str]) -> list[dict]:
    if not raw:
        return []
    try:
        value = json.loads(raw)
    except (TypeError, json.JSONDecodeError):
        return []
    if isinstance(value, list):
        return [item for item in value if isinstance(item, dict)]
    return []


def parse_string_list_json(raw: Optional[str]) -> list[str]:
    if not raw:
        return []
    try:
        value = json.loads(raw)
    except (TypeError, json.JSONDecodeError):
        return []
    if isinstance(value, list):
        return [item for item in value if isinstance(item, str) and item.strip()]
    return []


def get_conn() -> sqlite3.Connection:
    conn = sqlite3.connect(settings.db_path, check_same_thread=False)
    conn.row_factory = sqlite3.Row
    conn.execute("PRAGMA foreign_keys = ON")
    return conn


def table_has_column(conn: sqlite3.Connection, table_name: str, column_name: str) -> bool:
    rows = conn.execute(f"PRAGMA table_info({table_name})").fetchall()
    return any(row["name"] == column_name for row in rows)


def ensure_column(conn: sqlite3.Connection, table_name: str, column_name: str, column_sql: str) -> None:
    if not table_has_column(conn, table_name, column_name):
        conn.execute(f"ALTER TABLE {table_name} ADD COLUMN {column_name} {column_sql}")


def create_tables(conn: sqlite3.Connection) -> None:
    conn.executescript(
        """
        CREATE TABLE IF NOT EXISTS organizations (
            id TEXT PRIMARY KEY,
            name TEXT UNIQUE NOT NULL
        );

        CREATE TABLE IF NOT EXISTS users (
            id TEXT PRIMARY KEY,
            email TEXT UNIQUE NOT NULL,
            full_name TEXT NOT NULL,
            role TEXT NOT NULL DEFAULT 'admin',
            is_active INTEGER NOT NULL DEFAULT 1,
            password_hash TEXT NOT NULL,
            sampler_id TEXT
        );

        CREATE TABLE IF NOT EXISTS producers (
            id TEXT PRIMARY KEY,
            name TEXT NOT NULL,
            legal_name TEXT
        );

        CREATE TABLE IF NOT EXISTS orchards (
            id TEXT PRIMARY KEY,
            producer_id TEXT NOT NULL,
            name TEXT NOT NULL,
            csg_code TEXT NOT NULL,
            zone TEXT NOT NULL,
            latitude REAL NOT NULL,
            longitude REAL NOT NULL,
            clean_address TEXT,
            status TEXT NOT NULL DEFAULT 'active',
            owner_name TEXT,
            crop_type TEXT,
            region TEXT,
            country TEXT,
            FOREIGN KEY (producer_id) REFERENCES producers(id)
        );

        CREATE TABLE IF NOT EXISTS species (
            id TEXT PRIMARY KEY,
            name TEXT NOT NULL
        );

        CREATE TABLE IF NOT EXISTS varieties (
            id TEXT PRIMARY KEY,
            species_id TEXT NOT NULL,
            name TEXT NOT NULL,
            FOREIGN KEY (species_id) REFERENCES species(id)
        );

        CREATE TABLE IF NOT EXISTS orchard_species (
            id TEXT PRIMARY KEY,
            orchard_id TEXT NOT NULL,
            species_id TEXT NOT NULL,
            organization_id TEXT NOT NULL,
            UNIQUE (orchard_id, species_id, organization_id),
            FOREIGN KEY (orchard_id) REFERENCES orchards(id),
            FOREIGN KEY (species_id) REFERENCES species(id)
        );

        CREATE TABLE IF NOT EXISTS orchard_varieties (
            id TEXT PRIMARY KEY,
            orchard_id TEXT NOT NULL,
            species_id TEXT NOT NULL,
            variety_id TEXT NOT NULL,
            organization_id TEXT NOT NULL,
            UNIQUE (orchard_id, variety_id, organization_id),
            FOREIGN KEY (orchard_id) REFERENCES orchards(id),
            FOREIGN KEY (species_id) REFERENCES species(id),
            FOREIGN KEY (variety_id) REFERENCES varieties(id)
        );

        CREATE TABLE IF NOT EXISTS sample_types (
            id TEXT PRIMARY KEY,
            name TEXT NOT NULL
        );

        CREATE TABLE IF NOT EXISTS samplers (
            id TEXT PRIMARY KEY,
            full_name TEXT NOT NULL,
            rut_dni TEXT,
            first_names TEXT,
            last_names TEXT,
            experience_description TEXT,
            email TEXT,
            phone TEXT,
            zones_json TEXT NOT NULL DEFAULT '[]',
            certificates_json TEXT NOT NULL DEFAULT '[]',
            status TEXT NOT NULL DEFAULT 'active',
            certification_expiry TEXT,
            photo_url TEXT,
            country TEXT,
            region TEXT,
            regions_json TEXT NOT NULL DEFAULT '[]'
        );

        CREATE TABLE IF NOT EXISTS sampling_requests (
            id TEXT PRIMARY KEY,
            request_number TEXT,
            producer_id TEXT NOT NULL,
            orchard_id TEXT NOT NULL,
            species_id TEXT NOT NULL,
            variety_id TEXT NOT NULL,
            sampler_id TEXT,
            scheduled_date TEXT,
            scheduled_time TEXT,
            priority TEXT NOT NULL DEFAULT 'medium',
            sample_type TEXT,
            sample_kind TEXT,
            production_type TEXT,
            sampling_pattern TEXT,
            sampling_service_type TEXT,
            sampling_stage TEXT,
            sampling_stage_other TEXT,
            execution_field_condition TEXT,
            execution_has_erosion TEXT,
            execution_phenological_stage TEXT,
            execution_recent_weather TEXT,
            execution_irrigation TEXT,
            execution_drift_risk TEXT,
            execution_visible_residues TEXT,
            execution_perimeter_closure TEXT,
            execution_sample_count INTEGER,
            execution_sample_quantity REAL,
            execution_temperature_c REAL,
            execution_container_type TEXT,
            execution_container_type_other TEXT,
            execution_sample_delivery TEXT,
            execution_sample_delivery_other TEXT,
            notes TEXT,
            producer_name TEXT,
            orchard_name TEXT,
            csg_code TEXT,
            zone TEXT,
            region TEXT,
            country TEXT,
            latitude REAL,
            longitude REAL,
            species_name TEXT,
            variety_name TEXT,
            sampler_name TEXT,
            status TEXT,
            created_by_user_id TEXT,
            last_sampler_decision TEXT,
            last_sampler_decision_at TEXT,
            last_sampler_decision_note TEXT,
            FOREIGN KEY (producer_id) REFERENCES producers(id),
            FOREIGN KEY (orchard_id) REFERENCES orchards(id),
            FOREIGN KEY (species_id) REFERENCES species(id),
            FOREIGN KEY (variety_id) REFERENCES varieties(id),
            FOREIGN KEY (sampler_id) REFERENCES samplers(id)
        );

        CREATE TABLE IF NOT EXISTS notifications (
            id TEXT PRIMARY KEY,
            user_id TEXT NOT NULL,
            title TEXT NOT NULL,
            message TEXT NOT NULL,
            type TEXT NOT NULL DEFAULT 'info',
            is_read INTEGER NOT NULL DEFAULT 0,
            created_at TEXT NOT NULL,
            related_request_id TEXT
        );

        CREATE TABLE IF NOT EXISTS push_tokens (
            id TEXT PRIMARY KEY,
            user_id TEXT NOT NULL,
            token TEXT NOT NULL UNIQUE,
            platform TEXT NOT NULL DEFAULT 'unknown',
            is_active INTEGER NOT NULL DEFAULT 1,
            updated_at TEXT NOT NULL
        );

        CREATE TABLE IF NOT EXISTS refresh_tokens (
            id TEXT PRIMARY KEY,
            user_id TEXT NOT NULL,
            session_id TEXT NOT NULL,
            token_hash TEXT NOT NULL UNIQUE,
            expires_at INTEGER NOT NULL,
            created_at TEXT NOT NULL,
            revoked_at TEXT,
            replaced_by_token_id TEXT
        );

        CREATE INDEX IF NOT EXISTS idx_refresh_tokens_user_id ON refresh_tokens(user_id);
        CREATE INDEX IF NOT EXISTS idx_refresh_tokens_expires_at ON refresh_tokens(expires_at);
        CREATE INDEX IF NOT EXISTS idx_refresh_tokens_session_id ON refresh_tokens(session_id);

        CREATE TABLE IF NOT EXISTS auth_sessions (
            id TEXT PRIMARY KEY,
            user_id TEXT NOT NULL,
            user_agent_hash TEXT,
            csrf_token_hash TEXT,
            created_at TEXT NOT NULL,
            revoked_at TEXT
        );

        CREATE INDEX IF NOT EXISTS idx_auth_sessions_user_id ON auth_sessions(user_id);
        """
    )
    conn.commit()


def migrate_organization_model(conn: sqlite3.Connection) -> None:
    ensure_column(conn, "users", "organization_id", "TEXT")
    ensure_column(conn, "users", "country", "TEXT")
    ensure_column(conn, "users", "sampler_id", "TEXT")
    ensure_column(conn, "producers", "organization_id", "TEXT")
    ensure_column(conn, "orchards", "organization_id", "TEXT")
    ensure_column(conn, "species", "organization_id", "TEXT")
    ensure_column(conn, "varieties", "organization_id", "TEXT")
    ensure_column(conn, "sample_types", "organization_id", "TEXT")
    ensure_column(conn, "samplers", "organization_id", "TEXT")
    ensure_column(conn, "sampling_requests", "organization_id", "TEXT")
    ensure_column(conn, "sampling_requests", "sample_kind", "TEXT")
    ensure_column(conn, "sampling_requests", "production_type", "TEXT")
    ensure_column(conn, "sampling_requests", "sampling_pattern", "TEXT")
    ensure_column(conn, "sampling_requests", "sampling_service_type", "TEXT")
    ensure_column(conn, "sampling_requests", "sampling_stage", "TEXT")
    ensure_column(conn, "sampling_requests", "sampling_stage_other", "TEXT")
    ensure_column(conn, "sampling_requests", "execution_field_condition", "TEXT")
    ensure_column(conn, "sampling_requests", "execution_has_erosion", "TEXT")
    ensure_column(conn, "sampling_requests", "execution_phenological_stage", "TEXT")
    ensure_column(conn, "sampling_requests", "execution_recent_weather", "TEXT")
    ensure_column(conn, "sampling_requests", "execution_irrigation", "TEXT")
    ensure_column(conn, "sampling_requests", "execution_drift_risk", "TEXT")
    ensure_column(conn, "sampling_requests", "execution_visible_residues", "TEXT")
    ensure_column(conn, "sampling_requests", "execution_perimeter_closure", "TEXT")
    ensure_column(conn, "sampling_requests", "execution_sample_count", "INTEGER")
    ensure_column(conn, "sampling_requests", "execution_sample_quantity", "REAL")
    ensure_column(conn, "sampling_requests", "execution_temperature_c", "REAL")
    ensure_column(conn, "sampling_requests", "execution_container_type", "TEXT")
    ensure_column(conn, "sampling_requests", "execution_container_type_other", "TEXT")
    ensure_column(conn, "sampling_requests", "execution_sample_delivery", "TEXT")
    ensure_column(conn, "sampling_requests", "execution_sample_delivery_other", "TEXT")
    ensure_column(conn, "sampling_requests", "region", "TEXT")
    ensure_column(conn, "sampling_requests", "country", "TEXT")
    ensure_column(conn, "sampling_requests", "created_by_user_id", "TEXT")
    ensure_column(conn, "sampling_requests", "last_sampler_decision", "TEXT")
    ensure_column(conn, "sampling_requests", "last_sampler_decision_at", "TEXT")
    ensure_column(conn, "sampling_requests", "last_sampler_decision_note", "TEXT")
    ensure_column(conn, "producers", "legal_name", "TEXT")
    ensure_column(conn, "orchards", "clean_address", "TEXT")
    ensure_column(conn, "orchards", "status", "TEXT NOT NULL DEFAULT 'active'")
    ensure_column(conn, "orchards", "region", "TEXT")
    ensure_column(conn, "orchards", "country", "TEXT")
    ensure_column(conn, "samplers", "country", "TEXT")
    ensure_column(conn, "samplers", "region", "TEXT")
    ensure_column(conn, "samplers", "rut_dni", "TEXT")
    ensure_column(conn, "samplers", "first_names", "TEXT")
    ensure_column(conn, "samplers", "last_names", "TEXT")
    ensure_column(conn, "samplers", "experience_description", "TEXT")
    ensure_column(conn, "samplers", "email", "TEXT")
    ensure_column(conn, "samplers", "phone", "TEXT")
    ensure_column(conn, "samplers", "certificates_json", "TEXT NOT NULL DEFAULT '[]'")
    ensure_column(conn, "samplers", "regions_json", "TEXT NOT NULL DEFAULT '[]'")
    ensure_column(conn, "refresh_tokens", "session_id", "TEXT")
    ensure_column(conn, "auth_sessions", "csrf_token_hash", "TEXT")

    default_org = conn.execute("SELECT id FROM organizations ORDER BY id LIMIT 1").fetchone()
    if default_org is None:
        default_org_id = "org-1"
        conn.execute(
            "INSERT INTO organizations (id, name) VALUES (?, ?)",
            (default_org_id, "Organización Principal"),
        )
    else:
        default_org_id = default_org["id"]

    for table_name in [
        "producers",
        "orchards",
        "species",
        "varieties",
        "sample_types",
        "sampling_requests",
    ]:
        conn.execute(
            f"UPDATE {table_name} SET organization_id = ? WHERE organization_id IS NULL OR organization_id = ''",
            (default_org_id,),
        )

    # Keep sampler users as global accounts (no organization).
    conn.execute(
        """
        UPDATE users
        SET organization_id = ?
        WHERE role != 'sampler' AND (organization_id IS NULL OR organization_id = '')
        """,
        (default_org_id,),
    )
    conn.execute(
        "UPDATE users SET organization_id = '' WHERE role = 'sampler'"
    )

    # Keep sampler profiles linked to sampler users as global (no organization).
    conn.execute(
        """
        UPDATE samplers
        SET organization_id = ''
        WHERE id IN (
            SELECT sampler_id
            FROM users
            WHERE role = 'sampler' AND sampler_id IS NOT NULL AND sampler_id != ''
        )
        """
    )

    conn.execute(
        "UPDATE users SET country = 'Mexico' WHERE country IS NULL OR country = ''"
    )
    conn.execute(
        "UPDATE producers SET legal_name = name WHERE legal_name IS NULL OR legal_name = ''"
    )
    conn.execute(
        "UPDATE orchards SET clean_address = '' WHERE clean_address IS NULL"
    )
    conn.execute(
        "UPDATE orchards SET status = 'active' WHERE status IS NULL OR status = ''"
    )
    conn.execute(
        "UPDATE orchards SET country = 'Mexico' WHERE country IS NULL OR country = ''"
    )
    conn.execute(
        "UPDATE samplers SET country = 'Chile' WHERE country IS NULL OR country = ''"
    )
    conn.execute(
        "UPDATE samplers SET certificates_json = '[]' WHERE certificates_json IS NULL OR certificates_json = ''"
    )
    samplers_without_regions = conn.execute(
        """
        SELECT id, region
        FROM samplers
        WHERE (regions_json IS NULL OR regions_json = '' OR regions_json = '[]')
          AND region IS NOT NULL
          AND region != ''
        """
    ).fetchall()
    for sampler in samplers_without_regions:
        conn.execute(
            "UPDATE samplers SET regions_json = ? WHERE id = ?",
            (json.dumps([sampler["region"]], ensure_ascii=False), sampler["id"]),
        )
    conn.execute(
        "UPDATE sampling_requests SET country = 'Mexico' WHERE country IS NULL OR country = ''"
    )
    conn.execute(
        "UPDATE refresh_tokens SET session_id = id WHERE session_id IS NULL OR session_id = ''"
    )

    orchards_without_region = conn.execute(
        """
        SELECT id, latitude, longitude
        FROM orchards
        WHERE region IS NULL OR region = ''
        """
    ).fetchall()
    for orchard in orchards_without_region:
        latitude = orchard["latitude"]
        longitude = orchard["longitude"]
        if latitude is None or longitude is None:
            continue
        inferred_region = infer_chile_region_from_coords(float(latitude), float(longitude))
        if inferred_region:
            conn.execute(
                "UPDATE orchards SET region = ?, country = 'Chile' WHERE id = ?",
                (inferred_region, orchard["id"]),
            )

    chile_regions = list_chile_region_names()
    if chile_regions:
        placeholders = ",".join(["?"] * len(chile_regions))
        conn.execute(
            f"""
            UPDATE orchards
            SET country = 'Chile'
            WHERE region IN ({placeholders})
              AND (country IS NULL OR country = '' OR lower(country) IN ('mexico', 'méxico'))
            """,
            chile_regions,
        )

    samplers_to_split = conn.execute(
        """
        SELECT id, full_name
        FROM samplers
        WHERE (first_names IS NULL OR first_names = '')
           OR (last_names IS NULL OR last_names = '')
        """
    ).fetchall()
    for sampler in samplers_to_split:
        first_names, last_names = split_full_name(sampler["full_name"] or "")
        conn.execute(
            "UPDATE samplers SET first_names = ?, last_names = ? WHERE id = ?",
            (first_names, last_names, sampler["id"]),
        )

    conn.commit()


def seed_organization_master_data(conn: sqlite3.Connection, organization_id: str) -> None:
    has_data = conn.execute(
        "SELECT 1 FROM producers WHERE organization_id = ? LIMIT 1",
        (organization_id,),
    ).fetchone()
    if has_data:
        return

    suffix = organization_id.replace("org-", "")[:6]
    prod_1 = f"prod-{suffix}-1"
    prod_2 = f"prod-{suffix}-2"
    orch_1 = f"orch-{suffix}-1"
    orch_2 = f"orch-{suffix}-2"
    sp_1 = f"sp-{suffix}-1"
    sp_2 = f"sp-{suffix}-2"
    var_1 = f"var-{suffix}-1"
    var_2 = f"var-{suffix}-2"
    st_1 = f"st-{suffix}-1"
    st_2 = f"st-{suffix}-2"
    st_3 = f"st-{suffix}-3"
    sam_1 = f"sam-{suffix}-1"
    sam_2 = f"sam-{suffix}-2"

    conn.executemany(
        "INSERT INTO producers (id, name, legal_name, organization_id) VALUES (?, ?, ?, ?)",
        [
            (prod_1, "Agro Norte", "Agro Norte", organization_id),
            (prod_2, "Campos del Sur", "Campos del Sur", organization_id),
        ],
    )
    conn.executemany(
        """
        INSERT INTO orchards (id, producer_id, name, csg_code, zone, latitude, longitude, clean_address, status, owner_name, crop_type, country, organization_id)
        VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)
        """,
        [
            (
                orch_1,
                prod_1,
                "Huerto Primavera",
                "CSG-001",
                "Norte",
                25.6866,
                -100.3161,
                "Carretera Norte 123, Nuevo León",
                "active",
                "Marta López",
                "Cítricos",
                "Mexico",
                organization_id,
            ),
            (
                orch_2,
                prod_2,
                "Valle Verde",
                "CSG-002",
                "Sur",
                19.0413,
                -98.2062,
                "Camino Real 456, Puebla",
                "active",
                "Carlos Ruiz",
                "Uva",
                "Mexico",
                organization_id,
            ),
        ],
    )
    conn.executemany(
        "INSERT INTO species (id, name, organization_id) VALUES (?, ?, ?)",
        [(sp_1, "Naranja", organization_id), (sp_2, "Vid", organization_id)],
    )
    conn.executemany(
        "INSERT INTO varieties (id, species_id, name, organization_id) VALUES (?, ?, ?, ?)",
        [(var_1, sp_1, "Valencia", organization_id), (var_2, sp_2, "Cabernet", organization_id)],
    )
    conn.executemany(
        "INSERT INTO sample_types (id, name, organization_id) VALUES (?, ?, ?)",
        [(st_1, "Suelo", organization_id), (st_2, "Agua", organization_id), (st_3, "Hoja", organization_id)],
    )
    conn.executemany(
        """
        INSERT INTO samplers (
            id, full_name, rut_dni, first_names, last_names, experience_description, email, phone,
            zones_json, certificates_json, status, certification_expiry, photo_url, organization_id, country, region, regions_json
        )
        VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)
        """,
        [
            (
                sam_1,
                "Ana Pérez",
                "12.345.678-9",
                "Ana",
                "Pérez",
                "5 años de experiencia en muestreo de huertos y packing.",
                "ana.perez@agrosampling.local",
                "+56911112222",
                json.dumps(["Norte", "Centro"]),
                "[]",
                "active",
                "2026-12-20",
                None,
                organization_id,
                "Chile",
                None,
                "[]",
            ),
            (
                sam_2,
                "Luis García",
                "98.765.432-1",
                "Luis",
                "García",
                "",
                "luis.garcia@agrosampling.local",
                "+56933334444",
                json.dumps(["Sur", "Oriente"]),
                "[]",
                "active",
                "2026-06-10",
                None,
                organization_id,
                "Chile",
                None,
                "[]",
            ),
        ],
    )
    conn.commit()


def seed_initial_data(conn: sqlite3.Connection) -> None:
    has_users = conn.execute("SELECT 1 FROM users LIMIT 1").fetchone()
    if has_users:
        return

    org_id = "org-1"
    conn.execute(
        "INSERT OR IGNORE INTO organizations (id, name) VALUES (?, ?)",
        (org_id, "Organización Principal"),
    )
    seed_organization_master_data(conn, org_id)
    conn.execute(
        """
        INSERT INTO users (id, email, full_name, role, is_active, password_hash, organization_id, country, sampler_id)
        VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?)
        """,
        ("usr-1", "admin@agrosampling.local", "Admin Agro", "admin", 1, hash_password("Admin1234"), org_id, "Mexico", None),
    )
    conn.execute(
        """
        INSERT INTO users (id, email, full_name, role, is_active, password_hash, organization_id, country, sampler_id)
        VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?)
        """,
        (
            "usr-sam-1",
            "sampler@agrosampling.local",
            "Ana Pérez",
            "sampler",
            1,
            hash_password("Sampler1234"),
            org_id,
            "Chile",
            "sam-1-1",
        ),
    )
    conn.execute(
        """
        INSERT INTO sampling_requests (
            id, request_number, producer_id, orchard_id, species_id, variety_id, sampler_id,
            scheduled_date, scheduled_time, priority, sample_type, sample_kind, production_type, sampling_pattern, notes,
            producer_name, orchard_name, csg_code, zone, region, country, latitude, longitude,
            species_name, variety_name, sampler_name, status, organization_id
        ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)
        """,
        (
            "req-1",
            "SOL-REQ001",
            "prod-1-1",
            "orch-1-1",
            "sp-1-1",
            "var-1-1",
            "sam-1-1",
            str(date.today()),
            "10:00",
            "high",
            "Huerto",
            "Agua",
            "Convencional",
            "Zig Zag",
            "Revisión semanal",
            "Agro Norte",
            "Huerto Primavera",
            "CSG-001",
            "Norte",
            "",
            "Mexico",
            25.6866,
            -100.3161,
            "Naranja",
            "Valencia",
            "Ana Pérez",
            "assigned",
            org_id,
        ),
    )
    conn.commit()


def map_user(row: sqlite3.Row) -> User:
    return User(
        id=row["id"],
        email=row["email"],
        full_name=row["full_name"],
        role=row["role"],
        is_active=bool(row["is_active"]),
        password_hash=row["password_hash"],
        organization_id=row["organization_id"] or "",
        country=row["country"] or "",
        sampler_id=row["sampler_id"],
    )


def map_sampler(row: sqlite3.Row) -> Sampler:
    zones = parse_string_list_json(row["zones_json"])
    certificates = parse_certificates_json(row["certificates_json"])
    regions = parse_string_list_json(row["regions_json"])
    if not regions and (row["region"] or "").strip():
        regions = [row["region"].strip()]
    return Sampler(
        id=row["id"],
        full_name=row["full_name"],
        rut_dni=row["rut_dni"] or "",
        first_names=row["first_names"] or "",
        last_names=row["last_names"] or "",
        experience_description=row["experience_description"] or "",
        email=row["email"] or "",
        phone=row["phone"] or "",
        zones=zones,
        status=row["status"],
        certification_expiry=row["certification_expiry"],
        photo_url=row["photo_url"],
        country=row["country"] or "",
        region=row["region"],
        regions=[item for item in regions if isinstance(item, str)],
        certificates=certificates,
    )


def sampler_available_for_location(
    sampler_row: sqlite3.Row,
    orchard_zone: Optional[str],
    orchard_region: Optional[str],
) -> bool:
    orchard_zone_norm = normalize_spaces(orchard_zone or "").lower()
    orchard_region_norm = normalize_spaces(orchard_region or "").lower()

    sampler_zones = {item.lower() for item in parse_string_list_json(sampler_row["zones_json"])}
    sampler_regions = {item.lower() for item in parse_string_list_json(sampler_row["regions_json"])}
    legacy_region = normalize_spaces(sampler_row["region"] or "").lower()
    if legacy_region:
        sampler_regions.add(legacy_region)

    match_zone = bool(orchard_zone_norm and orchard_zone_norm in sampler_zones)
    match_region = bool(orchard_region_norm and orchard_region_norm in sampler_regions)

    if orchard_zone_norm and orchard_region_norm:
        return match_zone or match_region
    if orchard_zone_norm:
        return match_zone
    if orchard_region_norm:
        return match_region
    return True


def map_sampling_request(row: sqlite3.Row) -> SamplingRequest:
    return SamplingRequest(
        id=row["id"],
        request_number=row["request_number"],
        producer_id=row["producer_id"],
        orchard_id=row["orchard_id"],
        species_id=row["species_id"],
        variety_id=row["variety_id"],
        sampler_id=row["sampler_id"] or "",
        scheduled_date=row["scheduled_date"],
        scheduled_time=row["scheduled_time"] or "",
        priority=row["priority"] or "medium",
        sample_type=row["sample_type"] or "",
        sample_kind=row["sample_kind"] or "",
        production_type=row["production_type"] or "",
        sampling_pattern=row["sampling_pattern"] or "",
        sampling_service_type=row["sampling_service_type"] or "",
        sampling_stage=row["sampling_stage"] or "",
        sampling_stage_other=row["sampling_stage_other"] or "",
        notes=row["notes"] or "",
        producer_name=row["producer_name"] or "",
        orchard_name=row["orchard_name"] or "",
        csg_code=row["csg_code"] or "",
        zone=row["zone"] or "",
        region=row["region"] or "",
        country=row["country"] or "",
        latitude=row["latitude"],
        longitude=row["longitude"],
        species_name=row["species_name"] or "",
        variety_name=row["variety_name"] or "",
        sampler_name=row["sampler_name"] or "",
        status=row["status"] or "draft",
        execution_field_condition=row["execution_field_condition"] or "",
        execution_has_erosion=row["execution_has_erosion"] or "",
        execution_phenological_stage=row["execution_phenological_stage"] or "",
        execution_recent_weather=row["execution_recent_weather"] or "",
        execution_irrigation=row["execution_irrigation"] or "",
        execution_drift_risk=row["execution_drift_risk"] or "",
        execution_visible_residues=row["execution_visible_residues"] or "",
        execution_perimeter_closure=row["execution_perimeter_closure"] or "",
        execution_sample_count=row["execution_sample_count"],
        execution_sample_quantity=row["execution_sample_quantity"],
        execution_temperature_c=row["execution_temperature_c"],
        execution_container_type=row["execution_container_type"] or "",
        execution_container_type_other=row["execution_container_type_other"] or "",
        execution_sample_delivery=row["execution_sample_delivery"] or "",
        execution_sample_delivery_other=row["execution_sample_delivery_other"] or "",
    )


def now_iso_utc() -> str:
    return datetime.now(timezone.utc).isoformat()


def create_notification(
    db_conn: sqlite3.Connection,
    *,
    user_id: str,
    title: str,
    message: str,
    notification_type: str = "info",
    related_request_id: Optional[str] = None,
) -> None:
    db_conn.execute(
        """
        INSERT INTO notifications (
            id, user_id, title, message, type, is_read, created_at, related_request_id
        ) VALUES (?, ?, ?, ?, ?, ?, ?, ?)
        """,
        (
            f"ntf-{uuid4().hex[:12]}",
            user_id,
            title,
            message,
            notification_type,
            0,
            now_iso_utc(),
            related_request_id,
        ),
    )
    send_push_to_user(
        db_conn,
        user_id=user_id,
        title=title,
        message=message,
        related_request_id=related_request_id,
    )


def map_notification(row: sqlite3.Row) -> NotificationItem:
    return NotificationItem(
        id=row["id"],
        title=row["title"] or "",
        message=row["message"] or "",
        type=row["type"] or "info",
        is_read=bool(row["is_read"]),
        created_at=row["created_at"] or "",
        related_request_id=row["related_request_id"],
    )


def user_prefers_spanish(db_conn: sqlite3.Connection, user_id: str) -> bool:
    row = db_conn.execute("SELECT country FROM users WHERE id = ?", (user_id,)).fetchone()
    if row is None:
        return True
    country = normalize_spaces(row["country"] or "")
    return country in SPANISH_COUNTRIES


def deactivate_push_tokens(db_conn: sqlite3.Connection, tokens: list[str]) -> None:
    if not tokens:
        return
    placeholders = ",".join("?" for _ in tokens)
    db_conn.execute(
        f"UPDATE push_tokens SET is_active = 0, updated_at = ? WHERE token IN ({placeholders})",
        (now_iso_utc(), *tokens),
    )


def list_active_push_tokens(db_conn: sqlite3.Connection, user_id: str) -> list[str]:
    rows = db_conn.execute(
        """
        SELECT token
        FROM push_tokens
        WHERE user_id = ? AND is_active = 1
        ORDER BY updated_at DESC
        """,
        (user_id,),
    ).fetchall()
    return [str(row["token"] or "").strip() for row in rows if str(row["token"] or "").strip()]


def send_expo_push_messages(messages: list[dict]) -> list[str]:
    if not settings.push_enabled or not messages:
        return []

    invalid_tokens: list[str] = []
    chunk_size = 100
    for start in range(0, len(messages), chunk_size):
        chunk = messages[start : start + chunk_size]
        payload = json.dumps(chunk).encode("utf-8")
        request_obj = urllib_request.Request(
            "https://exp.host/--/api/v2/push/send",
            data=payload,
            headers={"Content-Type": "application/json"},
            method="POST",
        )
        try:
            with urllib_request.urlopen(request_obj, timeout=settings.push_timeout_seconds) as response:
                raw = response.read()
            data = json.loads(raw.decode("utf-8") or "{}")
            ticket_items = data.get("data")
            if isinstance(ticket_items, list):
                for idx, ticket in enumerate(ticket_items):
                    if not isinstance(ticket, dict):
                        continue
                    if ticket.get("status") == "error":
                        details = ticket.get("details") if isinstance(ticket.get("details"), dict) else {}
                        error_code = str(details.get("error") or "")
                        if error_code == "DeviceNotRegistered":
                            token = str(chunk[idx].get("to") or "")
                            if token:
                                invalid_tokens.append(token)
        except (urllib_error.URLError, TimeoutError, OSError, json.JSONDecodeError):
            # Push errors should not break request workflows.
            continue
    return invalid_tokens


def send_push_to_user(
    db_conn: sqlite3.Connection,
    *,
    user_id: str,
    title: str,
    message: str,
    related_request_id: Optional[str] = None,
) -> None:
    tokens = list_active_push_tokens(db_conn, user_id)
    valid_tokens = [token for token in tokens if token.startswith(("ExponentPushToken[", "ExpoPushToken["))]
    if not valid_tokens:
        return
    messages = [
        {
            "to": token,
            "title": title,
            "body": message,
            "data": {"request_id": related_request_id or "", "target": "requests"},
            "sound": "default",
        }
        for token in valid_tokens
    ]
    invalid_tokens = send_expo_push_messages(messages)
    if invalid_tokens:
        deactivate_push_tokens(db_conn, invalid_tokens)


def find_sampler_user_id(db_conn: sqlite3.Connection, sampler_id: str) -> Optional[str]:
    row = db_conn.execute(
        """
        SELECT id
        FROM users
        WHERE role = 'sampler' AND sampler_id = ? AND is_active = 1
        LIMIT 1
        """,
        (sampler_id,),
    ).fetchone()
    if row is None:
        return None
    return row["id"]


def organization_name_by_id(conn: sqlite3.Connection, organization_id: str) -> str:
    row = conn.execute("SELECT name FROM organizations WHERE id = ?", (organization_id,)).fetchone()
    if not row:
        return ""
    return row["name"]


def to_public_user(user: User) -> UserPublic:
    return UserPublic(
        id=user.id,
        email=user.email,
        full_name=user.full_name,
        role=user.role,
        is_active=user.is_active,
        organization_id=user.organization_id,
        organization_name=organization_name_by_id(conn, user.organization_id),
        country=user.country,
        sampler_id=user.sampler_id,
    )


def find_user_by_email(db_conn: sqlite3.Connection, email: str) -> Optional[User]:
    normalized = email.strip().lower()
    row = db_conn.execute("SELECT * FROM users WHERE lower(email) = ?", (normalized,)).fetchone()
    return map_user(row) if row else None


def find_user_by_id(db_conn: sqlite3.Connection, user_id: str) -> Optional[User]:
    row = db_conn.execute("SELECT * FROM users WHERE id = ?", (user_id,)).fetchone()
    return map_user(row) if row else None


AUTH_RATE_LIMIT_BUCKETS: dict[str, deque[float]] = defaultdict(deque)
AUTH_RATE_LIMIT_LOCK = Lock()


def now_unix_utc() -> int:
    return int(datetime.now(timezone.utc).timestamp())


def rate_limit_key(scope: str, request: Request, email: str = "") -> str:
    client_host = "unknown"
    if request.client and request.client.host:
        client_host = request.client.host
    normalized_email = normalize_spaces(email).lower()
    return f"{scope}:{client_host}:{normalized_email}"


def enforce_auth_rate_limit(scope: str, request: Request, *, email: str, max_attempts: int) -> None:
    if max_attempts <= 0:
        return
    key = rate_limit_key(scope, request, email)
    now_ts = float(now_unix_utc())
    window_seconds = max(1, settings.auth_rate_limit_window_seconds)
    with AUTH_RATE_LIMIT_LOCK:
        bucket = AUTH_RATE_LIMIT_BUCKETS[key]
        while bucket and (now_ts - bucket[0]) > window_seconds:
            bucket.popleft()
        if len(bucket) >= max_attempts:
            raise HTTPException(status_code=429, detail="Too many authentication attempts. Try again later.")
        bucket.append(now_ts)


def is_cookie_auth_mode(request: Request) -> bool:
    mode = normalize_spaces(request.headers.get(AUTH_MODE_HEADER_NAME, "")).lower()
    return mode == AUTH_MODE_COOKIE


def user_agent_hash_from_request(request: Request) -> Optional[str]:
    raw_user_agent = normalize_spaces(request.headers.get("user-agent", ""))
    if not raw_user_agent:
        return None
    return hashlib.sha256(raw_user_agent.encode("utf-8")).hexdigest()


def csrf_token_hash(value: str) -> str:
    return hashlib.sha256(value.encode("utf-8")).hexdigest()


def create_csrf_token() -> str:
    return uuid4().hex + uuid4().hex


def resolve_access_token_from_request(
    request: Request,
    credentials: HTTPAuthorizationCredentials | None = None,
) -> str:
    if credentials and credentials.credentials:
        return normalize_spaces(credentials.credentials)
    return normalize_spaces(request.cookies.get(settings.auth_access_cookie_name, ""))


def resolve_refresh_token_from_request(request: Request, payload: Optional[RefreshTokenRequest] = None) -> str:
    if payload and payload.refresh_token:
        token = normalize_spaces(payload.refresh_token)
        if token:
            return token
    return normalize_spaces(request.cookies.get(settings.auth_refresh_cookie_name, ""))


def resolve_csrf_token_from_request(request: Request) -> tuple[str, str]:
    header_token = normalize_spaces(request.headers.get(AUTH_CSRF_HEADER_NAME, ""))
    cookie_token = normalize_spaces(request.cookies.get(settings.auth_csrf_cookie_name, ""))
    return header_token, cookie_token


def set_auth_cookies(response: Response, *, access_token: str, refresh_token: str, csrf_token: str) -> None:
    cookie_kwargs = {
        "httponly": True,
        "secure": settings.auth_cookie_secure,
        "samesite": settings.auth_cookie_samesite,
        "path": "/",
    }
    if settings.auth_cookie_domain:
        cookie_kwargs["domain"] = settings.auth_cookie_domain
    response.set_cookie(
        key=settings.auth_access_cookie_name,
        value=access_token,
        max_age=settings.auth_access_token_exp_minutes * 60,
        **cookie_kwargs,
    )
    response.set_cookie(
        key=settings.auth_refresh_cookie_name,
        value=refresh_token,
        max_age=settings.auth_refresh_token_exp_minutes * 60,
        **cookie_kwargs,
    )
    csrf_cookie_kwargs = {
        "httponly": False,
        "secure": settings.auth_cookie_secure,
        "samesite": settings.auth_cookie_samesite,
        "path": "/",
    }
    if settings.auth_cookie_domain:
        csrf_cookie_kwargs["domain"] = settings.auth_cookie_domain
    response.set_cookie(
        key=settings.auth_csrf_cookie_name,
        value=csrf_token,
        max_age=settings.auth_refresh_token_exp_minutes * 60,
        **csrf_cookie_kwargs,
    )


def clear_auth_cookies(response: Response) -> None:
    delete_kwargs = {"path": "/"}
    if settings.auth_cookie_domain:
        delete_kwargs["domain"] = settings.auth_cookie_domain
    response.delete_cookie(settings.auth_access_cookie_name, **delete_kwargs)
    response.delete_cookie(settings.auth_refresh_cookie_name, **delete_kwargs)
    response.delete_cookie(settings.auth_csrf_cookie_name, **delete_kwargs)


def create_auth_session(db_conn: sqlite3.Connection, *, user_id: str, request: Request) -> tuple[str, str]:
    session_id = f"sess-{uuid4().hex}"
    raw_csrf_token = create_csrf_token()
    db_conn.execute(
        """
        INSERT INTO auth_sessions (id, user_id, user_agent_hash, csrf_token_hash, created_at, revoked_at)
        VALUES (?, ?, ?, ?, ?, NULL)
        """,
        (
            session_id,
            user_id,
            user_agent_hash_from_request(request),
            csrf_token_hash(raw_csrf_token),
            now_iso_utc(),
        ),
    )
    return session_id, raw_csrf_token


def find_auth_session(db_conn: sqlite3.Connection, *, session_id: str, user_id: str) -> Optional[sqlite3.Row]:
    return db_conn.execute(
        """
        SELECT id, user_id, user_agent_hash, csrf_token_hash, created_at, revoked_at
        FROM auth_sessions
        WHERE id = ? AND user_id = ?
        LIMIT 1
        """,
        (session_id, user_id),
    ).fetchone()


def rotate_auth_session_csrf_token(db_conn: sqlite3.Connection, *, session_id: str) -> str:
    raw_csrf_token = create_csrf_token()
    db_conn.execute(
        """
        UPDATE auth_sessions
        SET csrf_token_hash = ?
        WHERE id = ?
        """,
        (csrf_token_hash(raw_csrf_token), session_id),
    )
    return raw_csrf_token


def store_refresh_token(
    db_conn: sqlite3.Connection,
    *,
    token_id: str,
    user_id: str,
    session_id: str,
    refresh_token: str,
    expires_at: int,
) -> None:
    db_conn.execute(
        """
        INSERT INTO refresh_tokens (id, user_id, session_id, token_hash, expires_at, created_at, revoked_at, replaced_by_token_id)
        VALUES (?, ?, ?, ?, ?, ?, NULL, NULL)
        """,
        (token_id, user_id, session_id, hash_token_value(refresh_token), expires_at, now_iso_utc()),
    )


def revoke_refresh_token(
    db_conn: sqlite3.Connection,
    *,
    token_id: str,
    replaced_by_token_id: Optional[str] = None,
) -> None:
    db_conn.execute(
        """
        UPDATE refresh_tokens
        SET revoked_at = COALESCE(revoked_at, ?),
            replaced_by_token_id = COALESCE(?, replaced_by_token_id)
        WHERE id = ?
        """,
        (now_iso_utc(), replaced_by_token_id, token_id),
    )


def revoke_refresh_tokens_for_user(db_conn: sqlite3.Connection, *, user_id: str) -> None:
    db_conn.execute(
        """
        UPDATE refresh_tokens
        SET revoked_at = COALESCE(revoked_at, ?)
        WHERE user_id = ? AND revoked_at IS NULL
        """,
        (now_iso_utc(), user_id),
    )


def revoke_refresh_tokens_for_session(db_conn: sqlite3.Connection, *, session_id: str) -> None:
    db_conn.execute(
        """
        UPDATE refresh_tokens
        SET revoked_at = COALESCE(revoked_at, ?)
        WHERE session_id = ? AND revoked_at IS NULL
        """,
        (now_iso_utc(), session_id),
    )


def revoke_auth_session(db_conn: sqlite3.Connection, *, session_id: str) -> None:
    db_conn.execute(
        """
        UPDATE auth_sessions
        SET revoked_at = COALESCE(revoked_at, ?)
        WHERE id = ?
        """,
        (now_iso_utc(), session_id),
    )
    revoke_refresh_tokens_for_session(db_conn, session_id=session_id)


def revoke_auth_sessions_for_user(db_conn: sqlite3.Connection, *, user_id: str) -> None:
    db_conn.execute(
        """
        UPDATE auth_sessions
        SET revoked_at = COALESCE(revoked_at, ?)
        WHERE user_id = ? AND revoked_at IS NULL
        """,
        (now_iso_utc(), user_id),
    )
    revoke_refresh_tokens_for_user(db_conn, user_id=user_id)


def ensure_valid_auth_session(
    db_conn: sqlite3.Connection,
    *,
    session_id: str,
    user_id: str,
    request: Request,
    revoke_on_mismatch: bool = False,
) -> None:
    session_row = find_auth_session(db_conn, session_id=session_id, user_id=user_id)
    if session_row is None or session_row["revoked_at"]:
        raise HTTPException(status_code=status.HTTP_401_UNAUTHORIZED, detail="Invalid session")

    expected_ua_hash = str(session_row["user_agent_hash"] or "")
    if not expected_ua_hash:
        return
    current_ua_hash = user_agent_hash_from_request(request) or ""
    if hmac.compare_digest(expected_ua_hash, current_ua_hash):
        return
    if revoke_on_mismatch:
        revoke_auth_session(db_conn, session_id=session_id)
        db_conn.commit()
    raise HTTPException(status_code=status.HTTP_401_UNAUTHORIZED, detail="Invalid session")


def ensure_valid_csrf_token(request: Request, session_row: sqlite3.Row) -> None:
    if not is_cookie_auth_mode(request):
        return
    if request.method.upper() in {"GET", "HEAD", "OPTIONS"}:
        return
    header_token, cookie_token = resolve_csrf_token_from_request(request)
    if not header_token or not cookie_token:
        raise HTTPException(status_code=status.HTTP_403_FORBIDDEN, detail="Invalid CSRF token")
    if not hmac.compare_digest(header_token, cookie_token):
        raise HTTPException(status_code=status.HTTP_403_FORBIDDEN, detail="Invalid CSRF token")
    expected_csrf_hash = str(session_row["csrf_token_hash"] or "")
    if not expected_csrf_hash:
        raise HTTPException(status_code=status.HTTP_403_FORBIDDEN, detail="Invalid CSRF token")
    if not hmac.compare_digest(expected_csrf_hash, csrf_token_hash(cookie_token)):
        raise HTTPException(status_code=status.HTTP_403_FORBIDDEN, detail="Invalid CSRF token")


def issue_tokens_for_session(
    db_conn: sqlite3.Connection,
    *,
    user: User,
    session_id: str,
) -> tuple[str, str]:
    refresh_token_id = f"rtk-{uuid4().hex}"
    access_token = create_access_token(
        subject=user.id,
        secret_key=settings.auth_secret_key,
        expires_minutes=settings.auth_access_token_exp_minutes,
        issuer=settings.auth_token_issuer,
        audience=settings.auth_token_audience,
        extra_claims={"sid": session_id},
    )
    refresh_token = create_refresh_token(
        subject=user.id,
        secret_key=settings.auth_secret_key,
        expires_minutes=settings.auth_refresh_token_exp_minutes,
        issuer=settings.auth_token_issuer,
        audience=settings.auth_token_audience,
        token_id=refresh_token_id,
        extra_claims={"sid": session_id},
    )
    refresh_expiry = now_unix_utc() + (settings.auth_refresh_token_exp_minutes * 60)
    store_refresh_token(
        db_conn,
        token_id=refresh_token_id,
        user_id=user.id,
        session_id=session_id,
        refresh_token=refresh_token,
        expires_at=refresh_expiry,
    )
    return access_token, refresh_token


def build_auth_response(
    db_conn: sqlite3.Connection,
    *,
    user: User,
    request: Request,
    response: Response,
    cookie_mode: bool,
) -> AuthResponse | WebAuthResponse:
    session_id, raw_csrf_token = create_auth_session(db_conn, user_id=user.id, request=request)
    access_token, refresh_token = issue_tokens_for_session(
        db_conn,
        user=user,
        session_id=session_id,
    )
    db_conn.commit()
    if cookie_mode:
        set_auth_cookies(
            response,
            access_token=access_token,
            refresh_token=refresh_token,
            csrf_token=raw_csrf_token,
        )
        return WebAuthResponse(user=to_public_user(user))
    return AuthResponse(access_token=access_token, refresh_token=refresh_token, user=to_public_user(user))


def validate_refresh_token_record(row: sqlite3.Row, refresh_token: str) -> None:
    expires_at = int(row["expires_at"])
    if now_unix_utc() >= expires_at:
        raise HTTPException(status_code=status.HTTP_401_UNAUTHORIZED, detail="Refresh token expired")
    if str(row["token_hash"] or "") != hash_token_value(refresh_token):
        raise HTTPException(status_code=status.HTTP_401_UNAUTHORIZED, detail="Invalid refresh token")


conn = get_conn()
create_tables(conn)
migrate_organization_model(conn)
seed_initial_data(conn)
Path(settings.sampler_cert_upload_dir).mkdir(parents=True, exist_ok=True)

app = FastAPI(title="Agro Sampling API", version="0.3.0")

app.add_middleware(
    CORSMiddleware,
    allow_origins=settings.cors_allowed_origins or [],
    allow_credentials=True,
    allow_methods=["GET", "POST", "PUT", "DELETE", "OPTIONS"],
    allow_headers=["Authorization", "Content-Type", "X-Auth-Mode", "X-CSRF-Token"],
)


def get_current_user(
    request: Request,
    credentials: HTTPAuthorizationCredentials | None = Depends(bearer_scheme),
) -> User:
    access_token = resolve_access_token_from_request(request, credentials)
    if not access_token:
        raise HTTPException(status_code=status.HTTP_401_UNAUTHORIZED, detail="Authorization required")
    payload = decode_access_token(
        access_token,
        secret_key=settings.auth_secret_key,
        issuer=settings.auth_token_issuer,
        audience=settings.auth_token_audience,
    )
    user_id = str(payload.get("sub") or "")
    session_id = str(payload.get("sid") or "")
    if not user_id or not session_id:
        raise HTTPException(status_code=status.HTTP_401_UNAUTHORIZED, detail="Invalid token claims")
    ensure_valid_auth_session(
        conn,
        session_id=session_id,
        user_id=user_id,
        request=request,
        revoke_on_mismatch=True,
    )
    session_row = find_auth_session(conn, session_id=session_id, user_id=user_id)
    if session_row is None:
        raise HTTPException(status_code=status.HTTP_401_UNAUTHORIZED, detail="Invalid session")
    ensure_valid_csrf_token(request, session_row)
    user = find_user_by_id(conn, user_id)
    if user is None or not user.is_active:
        revoke_auth_session(conn, session_id=session_id)
        conn.commit()
        raise HTTPException(status_code=status.HTTP_401_UNAUTHORIZED, detail="Invalid user")
    return user


def get_current_sampler_row(current_user: User) -> sqlite3.Row:
    sampler_id = (current_user.sampler_id or "").strip()
    if not sampler_id:
        raise HTTPException(status_code=403, detail="Current user is not linked to a sampler profile")
    row = conn.execute("SELECT * FROM samplers WHERE id = ?", (sampler_id,)).fetchone()
    if row is None:
        raise HTTPException(status_code=404, detail="Sampler profile not found")
    return row


def save_sampler_certificate(sampler_row: sqlite3.Row, payload: SamplerCertificateUploadRequest) -> dict:
    file_name = normalize_spaces(payload.file_name)
    if not file_name:
        raise HTTPException(status_code=400, detail="file_name is required")
    if not file_name.lower().endswith(".pdf"):
        raise HTTPException(status_code=400, detail="Only PDF files are allowed")

    try:
        content = base64.b64decode(payload.content_base64, validate=True)
    except (ValueError, binascii.Error):
        raise HTTPException(status_code=400, detail="Invalid base64 content")

    if not content.startswith(b"%PDF"):
        raise HTTPException(status_code=400, detail="Uploaded file is not a valid PDF")

    upload_dir = Path(settings.sampler_cert_upload_dir)
    upload_dir.mkdir(parents=True, exist_ok=True)

    cert_id = f"cert-{uuid4().hex[:12]}"
    stored_name = f"{sampler_row['id']}-{cert_id}.pdf"
    stored_path = upload_dir / stored_name
    stored_path.write_bytes(content)

    item = {
        "id": cert_id,
        "file_name": file_name,
        "stored_name": stored_name,
        "uploaded_at": datetime.now(timezone.utc).isoformat(timespec="seconds").replace("+00:00", "Z"),
    }
    existing = parse_certificates_json(sampler_row["certificates_json"])
    existing.append(item)
    conn.execute(
        "UPDATE samplers SET certificates_json = ? WHERE id = ?",
        (json.dumps(existing, ensure_ascii=False), sampler_row["id"]),
    )
    conn.commit()
    return item


@app.get("/health")
def health():
    return {"status": "ok"}


@app.get("/")
def root():
    return {"message": "Agro Sampling API running", "docs": "/docs", "health": "/health"}


@app.get("/api/public/organizations", response_model=list[Organization])
def list_public_organizations():
    rows = conn.execute("SELECT id, name FROM organizations ORDER BY name").fetchall()
    return [Organization(id=row["id"], name=row["name"]) for row in rows]


@app.get("/api/public/countries", response_model=list[str])
def list_public_countries():
    return COUNTRIES


@app.get("/api/public/regions", response_model=list[str])
def list_public_regions(country: str = Query(default="Chile")):
    return list_regions_by_country(country)


@app.post("/api/auth/register", response_model=AuthResponse | WebAuthResponse)
def register_user(payload: RegisterRequest, request: Request, response: Response):
    enforce_auth_rate_limit(
        "register",
        request,
        email=payload.email,
        max_attempts=settings.auth_register_rate_limit,
    )
    existing_user = find_user_by_email(conn, payload.email)
    if existing_user:
        raise HTTPException(status_code=409, detail="Email already registered")

    validate_password_policy(payload.password)

    organization = conn.execute(
        "SELECT id FROM organizations WHERE id = ?",
        (payload.organization_id,),
    ).fetchone()
    if organization is None:
        raise HTTPException(status_code=400, detail="Invalid organization")

    country = payload.country.strip()
    if country not in COUNTRIES:
        raise HTTPException(status_code=400, detail="Invalid country")

    new_user = User(
        id=f"usr-{uuid4().hex[:8]}",
        email=payload.email.strip().lower(),
        full_name=payload.full_name.strip(),
        role="admin",
        is_active=True,
        password_hash=hash_password(payload.password),
        organization_id=payload.organization_id,
        country=country,
    )
    conn.execute(
        """
        INSERT INTO users (id, email, full_name, role, is_active, password_hash, organization_id, country, sampler_id)
        VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?)
        """,
        (
            new_user.id,
            new_user.email,
            new_user.full_name,
            new_user.role,
            1,
            new_user.password_hash,
            new_user.organization_id,
            new_user.country,
            None,
        ),
    )
    conn.commit()

    return build_auth_response(
        conn,
        user=new_user,
        request=request,
        response=response,
        cookie_mode=is_cookie_auth_mode(request),
    )


@app.post("/api/auth/register-sampler", response_model=AuthResponse | WebAuthResponse)
def register_sampler_user(payload: SamplerRegisterRequest, request: Request, response: Response):
    enforce_auth_rate_limit(
        "register-sampler",
        request,
        email=payload.email,
        max_attempts=settings.auth_register_rate_limit,
    )
    existing_user = find_user_by_email(conn, payload.email)
    if existing_user:
        raise HTTPException(status_code=409, detail="Email already registered")

    validate_password_policy(payload.password)

    country = normalize_spaces(payload.country)
    if country not in COUNTRIES:
        raise HTTPException(status_code=400, detail="Invalid country")

    allowed_regions = list_regions_by_country(country)
    incoming_regions = list(payload.regions)
    if payload.region:
        incoming_regions.append(payload.region)
    regions = [normalize_spaces(item) for item in incoming_regions]
    regions = [item for item in regions if item]
    dedup_regions: list[str] = []
    for item in regions:
        if item not in dedup_regions:
            dedup_regions.append(item)
    regions = dedup_regions
    if not regions:
        raise HTTPException(status_code=400, detail="At least one region is required")
    if allowed_regions and any(item not in allowed_regions for item in regions):
        raise HTTPException(status_code=400, detail="Invalid region")

    first_names = normalize_spaces(payload.first_names)
    last_names = normalize_spaces(payload.last_names)
    rut_dni = normalize_spaces(payload.rut_dni)
    email = payload.email.strip().lower()
    phone = normalize_spaces(payload.phone)
    experience = normalize_spaces(payload.experience_description)

    if not first_names or not last_names or not rut_dni or not email or not phone:
        raise HTTPException(status_code=400, detail="Missing required sampler profile fields")

    full_name = build_full_name(first_names, last_names)
    sampler_id = f"sam-{uuid4().hex[:8]}"
    user_id = f"usr-{uuid4().hex[:8]}"

    conn.execute(
        """
        INSERT INTO samplers (
            id, full_name, rut_dni, first_names, last_names, experience_description, email, phone,
            zones_json, certificates_json, status, certification_expiry, photo_url, organization_id, country, region, regions_json
        ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)
        """,
        (
            sampler_id,
            full_name,
            rut_dni,
            first_names,
            last_names,
            experience,
            email,
            phone,
            "[]",
            "[]",
            "active",
            None,
            None,
            None,
            country,
            regions[0],
            json.dumps(regions, ensure_ascii=False),
        ),
    )

    new_user = User(
        id=user_id,
        email=email,
        full_name=full_name,
        role="sampler",
        is_active=True,
        password_hash=hash_password(payload.password),
        organization_id="",
        country=country,
        sampler_id=sampler_id,
    )

    conn.execute(
        """
        INSERT INTO users (id, email, full_name, role, is_active, password_hash, organization_id, country, sampler_id)
        VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?)
        """,
        (
            new_user.id,
            new_user.email,
            new_user.full_name,
            new_user.role,
            1,
            new_user.password_hash,
            new_user.organization_id,
            new_user.country,
            new_user.sampler_id,
        ),
    )
    conn.commit()

    return build_auth_response(
        conn,
        user=new_user,
        request=request,
        response=response,
        cookie_mode=is_cookie_auth_mode(request),
    )


@app.post("/api/auth/login", response_model=AuthResponse | WebAuthResponse)
def login_user(payload: LoginRequest, request: Request, response: Response):
    enforce_auth_rate_limit(
        "login",
        request,
        email=payload.email,
        max_attempts=settings.auth_login_rate_limit,
    )
    user = find_user_by_email(conn, payload.email)
    if user is None or not verify_password(payload.password, user.password_hash):
        raise HTTPException(status_code=status.HTTP_401_UNAUTHORIZED, detail="Invalid credentials")
    return build_auth_response(
        conn,
        user=user,
        request=request,
        response=response,
        cookie_mode=is_cookie_auth_mode(request),
    )


@app.post("/api/auth/refresh", response_model=AuthResponse | WebAuthResponse)
def refresh_auth_token(request: Request, response: Response, payload: Optional[RefreshTokenRequest] = None):
    refresh_token = resolve_refresh_token_from_request(request, payload)
    if not refresh_token:
        raise HTTPException(status_code=status.HTTP_401_UNAUTHORIZED, detail="Invalid refresh token")
    refresh_payload = decode_refresh_token(
        refresh_token,
        secret_key=settings.auth_secret_key,
        issuer=settings.auth_token_issuer,
        audience=settings.auth_token_audience,
    )
    refresh_token_id = str(refresh_payload.get("jti") or "")
    refresh_session_id = str(refresh_payload.get("sid") or "")
    if not refresh_token_id or not refresh_session_id:
        raise HTTPException(status_code=status.HTTP_401_UNAUTHORIZED, detail="Invalid refresh token")
    row = conn.execute(
        "SELECT * FROM refresh_tokens WHERE id = ?",
        (refresh_token_id,),
    ).fetchone()
    if row is None:
        raise HTTPException(status_code=status.HTTP_401_UNAUTHORIZED, detail="Invalid refresh token")
    db_session_id = str(row["session_id"] or "")
    if row["revoked_at"]:
        if db_session_id:
            revoke_auth_session(conn, session_id=db_session_id)
            conn.commit()
        raise HTTPException(status_code=status.HTTP_401_UNAUTHORIZED, detail="Invalid refresh token")
    if not db_session_id or db_session_id != refresh_session_id:
        if db_session_id:
            revoke_auth_session(conn, session_id=db_session_id)
            conn.commit()
        raise HTTPException(status_code=status.HTTP_401_UNAUTHORIZED, detail="Invalid refresh token")
    validate_refresh_token_record(row, refresh_token)
    user = find_user_by_id(conn, str(row["user_id"]))
    if user is None or not user.is_active:
        revoke_auth_session(conn, session_id=db_session_id)
        conn.commit()
        raise HTTPException(status_code=status.HTTP_401_UNAUTHORIZED, detail="Invalid user")
    ensure_valid_auth_session(
        conn,
        session_id=db_session_id,
        user_id=user.id,
        request=request,
        revoke_on_mismatch=True,
    )
    session_row = find_auth_session(conn, session_id=db_session_id, user_id=user.id)
    if session_row is None:
        raise HTTPException(status_code=status.HTTP_401_UNAUTHORIZED, detail="Invalid session")
    ensure_valid_csrf_token(request, session_row)
    next_refresh_token_id = f"rtk-{uuid4().hex}"
    access_token = create_access_token(
        subject=user.id,
        secret_key=settings.auth_secret_key,
        expires_minutes=settings.auth_access_token_exp_minutes,
        issuer=settings.auth_token_issuer,
        audience=settings.auth_token_audience,
        extra_claims={"sid": db_session_id},
    )
    next_refresh_token = create_refresh_token(
        subject=user.id,
        secret_key=settings.auth_secret_key,
        expires_minutes=settings.auth_refresh_token_exp_minutes,
        issuer=settings.auth_token_issuer,
        audience=settings.auth_token_audience,
        token_id=next_refresh_token_id,
        extra_claims={"sid": db_session_id},
    )
    revoke_refresh_token(
        conn,
        token_id=refresh_token_id,
        replaced_by_token_id=next_refresh_token_id,
    )
    store_refresh_token(
        conn,
        token_id=next_refresh_token_id,
        user_id=user.id,
        session_id=db_session_id,
        refresh_token=next_refresh_token,
        expires_at=now_unix_utc() + (settings.auth_refresh_token_exp_minutes * 60),
    )
    next_csrf_token = rotate_auth_session_csrf_token(conn, session_id=db_session_id)
    conn.commit()
    if is_cookie_auth_mode(request):
        set_auth_cookies(
            response,
            access_token=access_token,
            refresh_token=next_refresh_token,
            csrf_token=next_csrf_token,
        )
        return WebAuthResponse(user=to_public_user(user))
    return AuthResponse(access_token=access_token, refresh_token=next_refresh_token, user=to_public_user(user))


@app.post("/api/auth/logout")
def logout_user(
    request: Request,
    response: Response,
    payload: Optional[LogoutRequest] = None,
    credentials: HTTPAuthorizationCredentials | None = Depends(bearer_scheme),
):
    access_token = resolve_access_token_from_request(request, credentials)
    current_user_id = ""
    current_session_id = ""
    current_session_row: Optional[sqlite3.Row] = None
    if access_token:
        try:
            access_payload = decode_access_token(
                access_token,
                secret_key=settings.auth_secret_key,
                issuer=settings.auth_token_issuer,
                audience=settings.auth_token_audience,
            )
            current_user_id = str(access_payload.get("sub") or "")
            current_session_id = str(access_payload.get("sid") or "")
        except HTTPException:
            current_user_id = ""
            current_session_id = ""
    if current_session_id and current_user_id:
        current_session_row = find_auth_session(
            conn,
            session_id=current_session_id,
            user_id=current_user_id,
        )

    refresh_token = normalize_spaces(payload.refresh_token or "") if payload else ""
    if not refresh_token:
        refresh_token = resolve_refresh_token_from_request(request, payload)
    if refresh_token:
        try:
            refresh_payload = decode_refresh_token(
                refresh_token,
                secret_key=settings.auth_secret_key,
                issuer=settings.auth_token_issuer,
                audience=settings.auth_token_audience,
            )
        except HTTPException:
            # Always return success to avoid leaking token validity details.
            return {"status": "ok"}
        refresh_token_id = str(refresh_payload.get("jti") or "")
        row = conn.execute(
            "SELECT user_id, session_id FROM refresh_tokens WHERE id = ?",
            (refresh_token_id,),
        ).fetchone()
        if row and (not current_user_id or str(row["user_id"]) == current_user_id):
            session_id = str(row["session_id"] or "")
            session_row = None
            if session_id:
                session_row = find_auth_session(
                    conn,
                    session_id=session_id,
                    user_id=str(row["user_id"]),
                )
            if session_row is not None:
                ensure_valid_csrf_token(request, session_row)
            if session_id:
                revoke_auth_session(conn, session_id=session_id)
            else:
                revoke_refresh_token(conn, token_id=refresh_token_id)
            conn.commit()
        clear_auth_cookies(response)
        return {"status": "ok"}

    if current_session_id:
        if current_session_row is not None:
            ensure_valid_csrf_token(request, current_session_row)
        revoke_auth_session(conn, session_id=current_session_id)
        conn.commit()
    elif current_user_id:
        revoke_auth_sessions_for_user(conn, user_id=current_user_id)
        conn.commit()
    clear_auth_cookies(response)
    return {"status": "ok"}


@app.get("/api/auth/me", response_model=UserPublic)
def get_me(current_user: User = Depends(get_current_user)):
    return to_public_user(current_user)


@app.get("/api/producers", response_model=list[Producer])
def list_producers(current_user: User = Depends(get_current_user)):
    if current_user.role == "sampler":
        raise HTTPException(status_code=403, detail="Samplers cannot access organization data")
    rows = conn.execute(
        "SELECT * FROM producers WHERE organization_id = ? ORDER BY name",
        (current_user.organization_id,),
    ).fetchall()
    return [
        Producer(
            id=row["id"],
            name=row["name"],
            legal_name=row["legal_name"] or row["name"],
        )
        for row in rows
    ]


@app.get("/api/orchards", response_model=list[Orchard])
def list_orchards(current_user: User = Depends(get_current_user)):
    if current_user.role == "sampler":
        raise HTTPException(status_code=403, detail="Samplers cannot access organization data")
    rows = conn.execute(
        "SELECT * FROM orchards WHERE organization_id = ? ORDER BY name",
        (current_user.organization_id,),
    ).fetchall()
    return [
        Orchard(
            id=row["id"],
            producer_id=row["producer_id"],
            name=row["name"],
            csg_code=row["csg_code"],
            zone=row["zone"],
            latitude=row["latitude"],
            longitude=row["longitude"],
            clean_address=row["clean_address"] or "",
            status=row["status"] or "active",
            owner_name=row["owner_name"],
            crop_type=row["crop_type"],
            region=row["region"] or None,
            country=row["country"] or None,
        )
        for row in rows
    ]


@app.get("/api/species", response_model=list[Species])
def list_species(
    orchard_id: Optional[str] = Query(default=None),
    current_user: User = Depends(get_current_user),
):
    if current_user.role == "sampler":
        raise HTTPException(status_code=403, detail="Samplers cannot access organization data")
    if orchard_id:
        orchard = conn.execute(
            "SELECT id FROM orchards WHERE id = ? AND organization_id = ?",
            (orchard_id, current_user.organization_id),
        ).fetchone()
        if orchard is None:
            raise HTTPException(status_code=404, detail="Orchard not found")
        rows = conn.execute(
            """
            SELECT s.id, s.name
            FROM species s
            INNER JOIN orchard_species os ON os.species_id = s.id
            WHERE s.organization_id = ?
              AND os.organization_id = ?
              AND os.orchard_id = ?
            ORDER BY s.name
            """,
            (current_user.organization_id, current_user.organization_id, orchard_id),
        ).fetchall()
    else:
        rows = conn.execute(
            "SELECT * FROM species WHERE organization_id = ? ORDER BY name",
            (current_user.organization_id,),
        ).fetchall()
    return [Species(id=row["id"], name=row["name"]) for row in rows]


@app.get("/api/varieties", response_model=list[Variety])
def list_varieties(
    orchard_id: Optional[str] = Query(default=None),
    current_user: User = Depends(get_current_user),
):
    if current_user.role == "sampler":
        raise HTTPException(status_code=403, detail="Samplers cannot access organization data")
    if orchard_id:
        orchard = conn.execute(
            "SELECT id FROM orchards WHERE id = ? AND organization_id = ?",
            (orchard_id, current_user.organization_id),
        ).fetchone()
        if orchard is None:
            raise HTTPException(status_code=404, detail="Orchard not found")
        rows = conn.execute(
            """
            SELECT v.id, v.species_id, v.name
            FROM varieties v
            INNER JOIN orchard_varieties ov ON ov.variety_id = v.id
            WHERE v.organization_id = ?
              AND ov.organization_id = ?
              AND ov.orchard_id = ?
            ORDER BY v.name
            """,
            (current_user.organization_id, current_user.organization_id, orchard_id),
        ).fetchall()
    else:
        rows = conn.execute(
            "SELECT * FROM varieties WHERE organization_id = ? ORDER BY name",
            (current_user.organization_id,),
        ).fetchall()
    return [Variety(id=row["id"], species_id=row["species_id"], name=row["name"]) for row in rows]


@app.get("/api/sample-types", response_model=list[SampleType])
def list_sample_types(current_user: User = Depends(get_current_user)):
    if current_user.role == "sampler":
        raise HTTPException(status_code=403, detail="Samplers cannot access organization data")
    rows = conn.execute(
        "SELECT * FROM sample_types WHERE organization_id = ? ORDER BY name",
        (current_user.organization_id,),
    ).fetchall()
    return [SampleType(id=row["id"], name=row["name"]) for row in rows]


@app.get("/api/samplers", response_model=list[Sampler])
def list_samplers(
    status: Optional[str] = Query(default=None),
    orchard_id: Optional[str] = Query(default=None),
    current_user: User = Depends(get_current_user),
):
    if current_user.role == "sampler":
        raise HTTPException(status_code=403, detail="Samplers cannot access organization data")

    params: list[str] = [current_user.organization_id]
    query = """
        SELECT * FROM samplers
        WHERE (organization_id = ? OR organization_id IS NULL OR organization_id = '')
    """
    if status:
        query += " AND status = ?"
        params.append(status)
    query += " ORDER BY full_name"
    rows = conn.execute(query, tuple(params)).fetchall()

    if orchard_id:
        orchard = conn.execute(
            "SELECT id, zone, region FROM orchards WHERE id = ? AND organization_id = ?",
            (orchard_id, current_user.organization_id),
        ).fetchone()
        if orchard is None:
            raise HTTPException(status_code=404, detail="Orchard not found")
        rows = [
            row
            for row in rows
            if sampler_available_for_location(row, orchard["zone"], orchard["region"])
        ]

    return [map_sampler(row) for row in rows]


@app.get("/api/samplers/me-profile", response_model=Sampler)
def get_my_sampler_profile(current_user: User = Depends(get_current_user)):
    row = get_current_sampler_row(current_user)
    return map_sampler(row)


@app.put("/api/samplers/me-profile", response_model=Sampler)
def update_my_sampler_profile(payload: SamplerProfileUpdate, current_user: User = Depends(get_current_user)):
    row = get_current_sampler_row(current_user)

    first_names = normalize_spaces(payload.first_names)
    last_names = normalize_spaces(payload.last_names)
    rut_dni = normalize_spaces(payload.rut_dni)
    email = normalize_spaces(payload.email).lower()
    phone = normalize_spaces(payload.phone)
    country = normalize_spaces(payload.country)
    if country not in COUNTRIES:
        raise HTTPException(status_code=400, detail="Invalid country")
    allowed_regions = list_regions_by_country(country)
    incoming_regions = list(payload.regions)
    if payload.region:
        incoming_regions.append(payload.region)
    regions = [normalize_spaces(item) for item in incoming_regions]
    regions = [item for item in regions if item]
    dedup_regions: list[str] = []
    for item in regions:
        if item not in dedup_regions:
            dedup_regions.append(item)
    regions = dedup_regions
    experience = normalize_spaces(payload.experience_description)

    if not first_names or not last_names or not rut_dni or not email or not phone or not country or not regions:
        raise HTTPException(status_code=400, detail="Missing required sampler profile fields")
    if allowed_regions and any(item not in allowed_regions for item in regions):
        raise HTTPException(status_code=400, detail="Invalid region")

    full_name = build_full_name(first_names, last_names)
    conn.execute(
        """
        UPDATE samplers
        SET full_name = ?, rut_dni = ?, first_names = ?, last_names = ?,
            experience_description = ?, email = ?, phone = ?, country = ?, region = ?, regions_json = ?
        WHERE id = ?
        """,
        (
            full_name,
            rut_dni,
            first_names,
            last_names,
            experience,
            email,
            phone,
            country,
            regions[0],
            json.dumps(regions, ensure_ascii=False),
            row["id"],
        ),
    )
    conn.execute(
        "UPDATE users SET full_name = ?, country = ? WHERE id = ?",
        (full_name, country, current_user.id),
    )
    conn.commit()
    updated = conn.execute(
        "SELECT * FROM samplers WHERE id = ?",
        (row["id"],),
    ).fetchone()
    return map_sampler(updated)


@app.post("/api/samplers/me-profile/certificates")
def upload_my_sampler_certificate(
    payload: SamplerCertificateUploadRequest,
    current_user: User = Depends(get_current_user),
):
    row = get_current_sampler_row(current_user)
    return save_sampler_certificate(row, payload)


@app.get("/api/samplers/me-profile/certificates/{certificate_id}")
def download_my_sampler_certificate(certificate_id: str, current_user: User = Depends(get_current_user)):
    row = get_current_sampler_row(current_user)
    items = parse_certificates_json(row["certificates_json"])
    cert = next((item for item in items if item.get("id") == certificate_id), None)
    if cert is None:
        raise HTTPException(status_code=404, detail="Certificate not found")
    stored_name = cert.get("stored_name") or ""
    file_path = Path(settings.sampler_cert_upload_dir) / stored_name
    if not file_path.exists():
        raise HTTPException(status_code=404, detail="Certificate file not found")
    return FileResponse(
        path=file_path,
        media_type="application/pdf",
        filename=cert.get("file_name") or stored_name,
    )


@app.delete("/api/samplers/me-profile/certificates/{certificate_id}")
def delete_my_sampler_certificate(certificate_id: str, current_user: User = Depends(get_current_user)):
    row = get_current_sampler_row(current_user)
    items = parse_certificates_json(row["certificates_json"])
    cert = next((item for item in items if item.get("id") == certificate_id), None)
    if cert is None:
        raise HTTPException(status_code=404, detail="Certificate not found")

    stored_name = cert.get("stored_name") or ""
    file_path = Path(settings.sampler_cert_upload_dir) / stored_name
    if file_path.exists():
        file_path.unlink()

    remaining = [item for item in items if item.get("id") != certificate_id]
    conn.execute(
        "UPDATE samplers SET certificates_json = ? WHERE id = ?",
        (json.dumps(remaining, ensure_ascii=False), row["id"]),
    )
    conn.commit()
    return {"ok": True}


@app.get("/api/notifications", response_model=list[NotificationItem])
def list_notifications(
    unread_only: bool = Query(default=False),
    current_user: User = Depends(get_current_user),
):
    if unread_only:
        rows = conn.execute(
            """
            SELECT * FROM notifications
            WHERE user_id = ? AND is_read = 0
            ORDER BY created_at DESC
            """,
            (current_user.id,),
        ).fetchall()
    else:
        rows = conn.execute(
            """
            SELECT * FROM notifications
            WHERE user_id = ?
            ORDER BY created_at DESC
            """,
            (current_user.id,),
        ).fetchall()
    return [map_notification(row) for row in rows]


@app.post("/api/notifications/{notification_id}/read")
def mark_notification_read(notification_id: str, current_user: User = Depends(get_current_user)):
    row = conn.execute(
        "SELECT id FROM notifications WHERE id = ? AND user_id = ?",
        (notification_id, current_user.id),
    ).fetchone()
    if row is None:
        raise HTTPException(status_code=404, detail="Notification not found")
    conn.execute(
        "UPDATE notifications SET is_read = 1 WHERE id = ? AND user_id = ?",
        (notification_id, current_user.id),
    )
    conn.commit()
    return {"ok": True}


@app.post("/api/push-tokens")
def upsert_push_token(payload: PushTokenUpsertRequest, current_user: User = Depends(get_current_user)):
    token = normalize_spaces(payload.token)
    platform = normalize_spaces(payload.platform).lower() or "unknown"
    if not token:
        raise HTTPException(status_code=400, detail="Token is required")
    if len(token) < 10:
        raise HTTPException(status_code=400, detail="Invalid token")
    now = now_iso_utc()
    existing = conn.execute("SELECT id FROM push_tokens WHERE token = ?", (token,)).fetchone()
    if existing is None:
        conn.execute(
            """
            INSERT INTO push_tokens (id, user_id, token, platform, is_active, updated_at)
            VALUES (?, ?, ?, ?, 1, ?)
            """,
            (f"ptk-{uuid4().hex[:12]}", current_user.id, token, platform, now),
        )
    else:
        conn.execute(
            """
            UPDATE push_tokens
            SET user_id = ?, platform = ?, is_active = 1, updated_at = ?
            WHERE token = ?
            """,
            (current_user.id, platform, now, token),
        )
    conn.commit()
    return {"ok": True}


@app.get("/api/sampling-requests", response_model=list[SamplingRequest])
def list_sampling_requests(sort: Optional[str] = Query(default=None), current_user: User = Depends(get_current_user)):
    if current_user.role == "sampler":
        sampler_id = (current_user.sampler_id or "").strip()
        if not sampler_id:
            raise HTTPException(status_code=403, detail="Current user is not linked to a sampler profile")
        rows = conn.execute(
            """
            SELECT * FROM sampling_requests
            WHERE sampler_id = ?
            ORDER BY CASE WHEN scheduled_date IS NULL OR scheduled_date = '' THEN 1 ELSE 0 END,
                     scheduled_date DESC
            """,
            (sampler_id,),
        ).fetchall()
        return [map_sampling_request(row) for row in rows]

    if sort == "-scheduled_date":
        rows = conn.execute(
            """
            SELECT * FROM sampling_requests
            WHERE organization_id = ?
            ORDER BY CASE WHEN scheduled_date IS NULL OR scheduled_date = '' THEN 1 ELSE 0 END,
                     scheduled_date DESC
            """,
            (current_user.organization_id,),
        ).fetchall()
    else:
        rows = conn.execute(
            "SELECT * FROM sampling_requests WHERE organization_id = ?",
            (current_user.organization_id,),
        ).fetchall()
    return [map_sampling_request(row) for row in rows]


@app.get("/api/sampling-requests/{request_id}", response_model=SamplingRequest)
def get_sampling_request(request_id: str, current_user: User = Depends(get_current_user)):
    if current_user.role == "sampler":
        sampler_id = (current_user.sampler_id or "").strip()
        if not sampler_id:
            raise HTTPException(status_code=403, detail="Current user is not linked to a sampler profile")
        row = conn.execute(
            "SELECT * FROM sampling_requests WHERE id = ? AND sampler_id = ?",
            (request_id, sampler_id),
        ).fetchone()
    else:
        row = conn.execute(
            "SELECT * FROM sampling_requests WHERE id = ? AND organization_id = ?",
            (request_id, current_user.organization_id),
        ).fetchone()
    if row is None:
        raise HTTPException(status_code=404, detail="Sampling request not found")
    return map_sampling_request(row)


@app.delete("/api/sampling-requests/{request_id}")
def delete_sampling_request(request_id: str, current_user: User = Depends(get_current_user)):
    if current_user.role == "sampler":
        raise HTTPException(status_code=403, detail="Samplers cannot delete requests")

    row = conn.execute(
        "SELECT * FROM sampling_requests WHERE id = ? AND organization_id = ?",
        (request_id, current_user.organization_id),
    ).fetchone()
    if row is None:
        raise HTTPException(status_code=404, detail="Sampling request not found")

    current_status = normalize_spaces(row["status"] or "").lower()
    if current_status not in {"draft", "pending_sampler"}:
        raise HTTPException(status_code=400, detail="Only draft or pending requests can be deleted")

    sampler_id = normalize_spaces(row["sampler_id"] or "")
    if sampler_id and current_status == "pending_sampler":
        sampler_user_id = find_sampler_user_id(conn, sampler_id)
        if sampler_user_id:
            prefers_es = user_prefers_spanish(conn, sampler_user_id)
            request_number = row["request_number"] or row["id"]
            if prefers_es:
                title = "Solicitud cancelada"
                message = f"La solicitud {request_number} fue eliminada por el solicitante."
            else:
                title = "Request cancelled"
                message = f"Request {request_number} was deleted by the requester."
            create_notification(
                conn,
                user_id=sampler_user_id,
                title=title,
                message=message,
                notification_type="warning",
                related_request_id=row["id"],
            )

    conn.execute("DELETE FROM notifications WHERE related_request_id = ?", (request_id,))
    conn.execute(
        "DELETE FROM sampling_requests WHERE id = ? AND organization_id = ?",
        (request_id, current_user.organization_id),
    )
    conn.commit()
    return {"ok": True}


@app.post("/api/sampling-requests/{request_id}/reassign-sampler", response_model=SamplingRequest)
def reassign_sampling_request_sampler(
    request_id: str,
    payload: ReassignSamplerRequest,
    current_user: User = Depends(get_current_user),
):
    if current_user.role == "sampler":
        raise HTTPException(status_code=403, detail="Samplers cannot reassign requests")

    request_row = conn.execute(
        "SELECT * FROM sampling_requests WHERE id = ? AND organization_id = ?",
        (request_id, current_user.organization_id),
    ).fetchone()
    if request_row is None:
        raise HTTPException(status_code=404, detail="Sampling request not found")
    if (request_row["status"] or "").lower() in {"completed"}:
        raise HTTPException(status_code=400, detail="Completed requests cannot be reassigned")

    sampler_id = normalize_spaces(payload.sampler_id)
    if not sampler_id:
        raise HTTPException(status_code=400, detail="sampler_id is required")

    orchard = conn.execute(
        "SELECT id, zone, region FROM orchards WHERE id = ? AND organization_id = ?",
        (request_row["orchard_id"], current_user.organization_id),
    ).fetchone()
    if orchard is None:
        raise HTTPException(status_code=404, detail="Orchard not found")

    sampler = conn.execute(
        "SELECT * FROM samplers WHERE id = ?",
        (sampler_id,),
    ).fetchone()
    if sampler is None:
        raise HTTPException(status_code=404, detail="Sampler not found")
    sampler_org_id = (sampler["organization_id"] or "").strip()
    if sampler_org_id and sampler_org_id != current_user.organization_id:
        raise HTTPException(status_code=403, detail="Sampler does not belong to this organization")
    if (sampler["status"] or "").lower() != "active":
        raise HTTPException(status_code=400, detail="Sampler is not active")
    if not sampler_available_for_location(sampler, orchard["zone"], orchard["region"]):
        raise HTTPException(status_code=400, detail="Sampler is not available in the orchard zone")

    conn.execute(
        """
        UPDATE sampling_requests
        SET sampler_id = ?,
            sampler_name = ?,
            status = 'pending_sampler'
        WHERE id = ? AND organization_id = ?
        """,
        (sampler_id, sampler["full_name"] or "", request_id, current_user.organization_id),
    )

    sampler_user_id = find_sampler_user_id(conn, sampler_id)
    if sampler_user_id:
        prefers_es = user_prefers_spanish(conn, sampler_user_id)
        request_number = request_row["request_number"] or request_row["id"]
        orchard_name = request_row["orchard_name"] or "-"
        if prefers_es:
            title = "Solicitud reasignada"
            message = f"Tienes una solicitud pendiente de confirmación: {request_number} ({orchard_name})"
        else:
            title = "Reassigned request"
            message = f"You have a request pending confirmation: {request_number} ({orchard_name})"
        create_notification(
            conn,
            user_id=sampler_user_id,
            title=title,
            message=message,
            notification_type="info",
            related_request_id=request_id,
        )

    conn.commit()
    updated = conn.execute(
        "SELECT * FROM sampling_requests WHERE id = ? AND organization_id = ?",
        (request_id, current_user.organization_id),
    ).fetchone()
    return map_sampling_request(updated)


@app.post("/api/sampling-requests/{request_id}/sampler-decision", response_model=SamplingRequest)
def decide_sampling_request(
    request_id: str,
    payload: SamplerDecisionRequest,
    current_user: User = Depends(get_current_user),
):
    if current_user.role != "sampler":
        raise HTTPException(status_code=403, detail="Only samplers can decide assigned requests")
    sampler_id = (current_user.sampler_id or "").strip()
    if not sampler_id:
        raise HTTPException(status_code=403, detail="Current user is not linked to a sampler profile")

    row = conn.execute(
        "SELECT * FROM sampling_requests WHERE id = ? AND sampler_id = ?",
        (request_id, sampler_id),
    ).fetchone()
    if row is None:
        raise HTTPException(status_code=404, detail="Sampling request not found")

    decision = normalize_spaces(payload.decision).lower()
    if decision not in {"accept", "reject"}:
        raise HTTPException(status_code=400, detail="Decision must be 'accept' or 'reject'")

    current_status = normalize_spaces(row["status"] or "").lower()
    if current_status not in {"pending_sampler", "assigned"}:
        raise HTTPException(status_code=400, detail="This request is not awaiting sampler confirmation")

    decision_at = now_iso_utc()
    decision_note = normalize_spaces(payload.comment)
    if decision == "accept":
        next_status = "assigned"
        next_sampler_id = row["sampler_id"]
        next_sampler_name = row["sampler_name"] or current_user.full_name
        decision_label = "accepted"
    else:
        next_status = "draft"
        next_sampler_id = None
        next_sampler_name = ""
        decision_label = "rejected"

    conn.execute(
        """
        UPDATE sampling_requests
        SET status = ?,
            sampler_id = ?,
            sampler_name = ?,
            last_sampler_decision = ?,
            last_sampler_decision_at = ?,
            last_sampler_decision_note = ?
        WHERE id = ?
        """,
        (
            next_status,
            next_sampler_id,
            next_sampler_name,
            decision_label,
            decision_at,
            decision_note,
            request_id,
        ),
    )

    creator_user_id = (row["created_by_user_id"] or "").strip()
    if creator_user_id:
        prefers_es = user_prefers_spanish(conn, creator_user_id)
        if prefers_es:
            title = "Solicitud aceptada" if decision == "accept" else "Solicitud rechazada"
            action_label = "aceptó" if decision == "accept" else "rechazó"
            note_suffix = f" Comentario: {decision_note}" if decision_note else ""
            message = (
                f"El muestreador {current_user.full_name} {action_label} "
                f"la solicitud {row['request_number'] or row['id']}."
                f"{note_suffix}"
            )
        else:
            title = "Request accepted" if decision == "accept" else "Request rejected"
            action_label = "accepted" if decision == "accept" else "rejected"
            note_suffix = f" Comment: {decision_note}" if decision_note else ""
            message = (
                f"The sampler {current_user.full_name} {action_label} "
                f"request {row['request_number'] or row['id']}."
                f"{note_suffix}"
            )
        create_notification(
            conn,
            user_id=creator_user_id,
            title=title,
            message=message,
            notification_type="warning" if decision == "reject" else "info",
            related_request_id=row["id"],
        )

    conn.commit()
    updated = conn.execute(
        "SELECT * FROM sampling_requests WHERE id = ?",
        (request_id,),
    ).fetchone()
    return map_sampling_request(updated)


@app.post("/api/sampling-requests/{request_id}/sampler-start", response_model=SamplingRequest)
def start_sampling_request(
    request_id: str,
    current_user: User = Depends(get_current_user),
):
    if current_user.role != "sampler":
        raise HTTPException(status_code=403, detail="Only samplers can start assigned requests")
    sampler_id = (current_user.sampler_id or "").strip()
    if not sampler_id:
        raise HTTPException(status_code=403, detail="Current user is not linked to a sampler profile")

    row = conn.execute(
        "SELECT * FROM sampling_requests WHERE id = ? AND sampler_id = ?",
        (request_id, sampler_id),
    ).fetchone()
    if row is None:
        raise HTTPException(status_code=404, detail="Sampling request not found")

    current_status = normalize_spaces(row["status"] or "").lower()
    if current_status != "assigned":
        raise HTTPException(status_code=400, detail="Only assigned requests can be started")

    conn.execute(
        """
        UPDATE sampling_requests
        SET status = ?
        WHERE id = ?
        """,
        ("in_progress", request_id),
    )

    creator_user_id = (row["created_by_user_id"] or "").strip()
    if creator_user_id:
        prefers_es = user_prefers_spanish(conn, creator_user_id)
        request_code = row["request_number"] or row["id"]
        if prefers_es:
            title = "Solicitud en curso"
            message = f"La solicitud {request_code} está en curso"
        else:
            title = "Request in progress"
            message = f"Request {request_code} is in progress"
        create_notification(
            conn,
            user_id=creator_user_id,
            title=title,
            message=message,
            notification_type="info",
            related_request_id=row["id"],
        )

    conn.commit()
    updated = conn.execute(
        "SELECT * FROM sampling_requests WHERE id = ?",
        (request_id,),
    ).fetchone()
    return map_sampling_request(updated)


@app.post("/api/sampling-requests/{request_id}/sampler-complete", response_model=SamplingRequest)
def complete_sampling_request(
    request_id: str,
    payload: SamplerExecutionStartRequest,
    current_user: User = Depends(get_current_user),
):
    if current_user.role != "sampler":
        raise HTTPException(status_code=403, detail="Only samplers can complete assigned requests")
    sampler_id = (current_user.sampler_id or "").strip()
    if not sampler_id:
        raise HTTPException(status_code=403, detail="Current user is not linked to a sampler profile")

    row = conn.execute(
        "SELECT * FROM sampling_requests WHERE id = ? AND sampler_id = ?",
        (request_id, sampler_id),
    ).fetchone()
    if row is None:
        raise HTTPException(status_code=404, detail="Sampling request not found")

    current_status = normalize_spaces(row["status"] or "").lower()
    if current_status != "in_progress":
        raise HTTPException(status_code=400, detail="Only in-progress requests can be completed")

    data = payload.model_dump()
    valid_field_condition = {"Seco", "Húmedo", "Encharcado"}
    valid_yes_no = {"Si", "No"}
    valid_phenological_stage = {"Brotación", "Cuaja", "Desarrollo fruto", "Maduración", "Postcosecha campo"}
    valid_recent_weather = {"Lluvia", "Viento", "Helada", "Normal"}
    valid_irrigation = {"En proceso", "Reciente", "No observado"}
    valid_drift_risk = {"En curso", "Últimas 24 horas", "No observado"}
    valid_visible_residues = {"Ausentes", "Presentes"}
    valid_container_type = {"Sin contenedor", "Cooler", "Refrigerado", "Otro"}
    valid_sample_delivery = {"Currier", "Laboratorio", "Exportadora", "Otro"}

    if data["field_condition"] not in valid_field_condition:
        raise HTTPException(status_code=400, detail="Invalid field condition")
    if data["has_erosion"] not in valid_yes_no:
        raise HTTPException(status_code=400, detail="Invalid erosion value")
    if data["phenological_stage"] not in valid_phenological_stage:
        raise HTTPException(status_code=400, detail="Invalid phenological stage")
    if data["recent_weather"] not in valid_recent_weather:
        raise HTTPException(status_code=400, detail="Invalid recent weather")
    if data["irrigation"] not in valid_irrigation:
        raise HTTPException(status_code=400, detail="Invalid irrigation value")
    if data["drift_risk"] not in valid_drift_risk:
        raise HTTPException(status_code=400, detail="Invalid drift risk value")
    if data["visible_residues"] not in valid_visible_residues:
        raise HTTPException(status_code=400, detail="Invalid visible residues value")
    if data["perimeter_closure"] not in valid_yes_no:
        raise HTTPException(status_code=400, detail="Invalid perimeter closure value")
    if data["sample_count"] < 0:
        raise HTTPException(status_code=400, detail="Sample count must be 0 or greater")
    if data["sample_quantity"] < 0:
        raise HTTPException(status_code=400, detail="Sample quantity must be 0 or greater")
    if data["container_type"] not in valid_container_type:
        raise HTTPException(status_code=400, detail="Invalid container type")
    if data["sample_delivery"] not in valid_sample_delivery:
        raise HTTPException(status_code=400, detail="Invalid sample delivery")
    if data["container_type"] == "Otro" and not normalize_spaces(data["container_type_other"]):
        raise HTTPException(status_code=400, detail="Container type detail is required")
    if data["sample_delivery"] == "Otro" and not normalize_spaces(data["sample_delivery_other"]):
        raise HTTPException(status_code=400, detail="Sample delivery detail is required")

    conn.execute(
        """
        UPDATE sampling_requests
        SET
            status = ?,
            execution_field_condition = ?,
            execution_has_erosion = ?,
            execution_phenological_stage = ?,
            execution_recent_weather = ?,
            execution_irrigation = ?,
            execution_drift_risk = ?,
            execution_visible_residues = ?,
            execution_perimeter_closure = ?,
            execution_sample_count = ?,
            execution_sample_quantity = ?,
            execution_temperature_c = ?,
            execution_container_type = ?,
            execution_container_type_other = ?,
            execution_sample_delivery = ?,
            execution_sample_delivery_other = ?
        WHERE id = ?
        """,
        (
            "completed",
            data["field_condition"],
            data["has_erosion"],
            data["phenological_stage"],
            data["recent_weather"],
            data["irrigation"],
            data["drift_risk"],
            data["visible_residues"],
            data["perimeter_closure"],
            data["sample_count"],
            data["sample_quantity"],
            data["temperature_c"],
            data["container_type"],
            data["container_type_other"] if data["container_type"] == "Otro" else "",
            data["sample_delivery"],
            data["sample_delivery_other"] if data["sample_delivery"] == "Otro" else "",
            request_id,
        ),
    )

    creator_user_id = (row["created_by_user_id"] or "").strip()
    if creator_user_id:
        prefers_es = user_prefers_spanish(conn, creator_user_id)
        request_code = row["request_number"] or row["id"]
        if prefers_es:
            title = "Solicitud finalizada"
            message = f"La solicitud {request_code} fue finalizada por el muestreador"
        else:
            title = "Request completed"
            message = f"Request {request_code} was completed by the sampler"
        create_notification(
            conn,
            user_id=creator_user_id,
            title=title,
            message=message,
            notification_type="info",
            related_request_id=row["id"],
        )

    conn.commit()
    updated = conn.execute(
        "SELECT * FROM sampling_requests WHERE id = ?",
        (request_id,),
    ).fetchone()
    return map_sampling_request(updated)


@app.post("/api/sampling-requests", response_model=SamplingRequest)
def create_sampling_request(payload: SamplingRequestCreate, current_user: User = Depends(get_current_user)):
    if current_user.role == "sampler":
        raise HTTPException(status_code=403, detail="Samplers cannot create sampling requests")
    data = payload.model_dump()
    if not data.get("request_number"):
        data["request_number"] = f"SOL-{uuid4().hex[:8].upper()}"
    if not data.get("status"):
        data["status"] = "pending_sampler" if data.get("sampler_id") else "draft"

    valid_sample_types = {"Huerto", "Packing"}
    valid_sample_kinds = {"Alimento", "Superficie", "Agroquímicos", "Tejido Vegetal", "Agua", "Suelo", "Otros"}
    valid_production_types = {"Orgánico", "Convencional", "En transición"}
    valid_sampling_patterns = {"Zig Zag", "X", "W", "Aleatorio dirigido"}
    valid_sampling_service_types = {"Realizar muestreo completo", "Solo recoger muestra ya tomada"}
    valid_sampling_stages = {"Preventivo", "Pre-cosecha", "Post-cosecha", "Otro"}

    if data.get("sample_type") not in valid_sample_types:
        raise HTTPException(status_code=400, detail="Invalid sample type")
    if data.get("sample_kind") not in valid_sample_kinds:
        raise HTTPException(status_code=400, detail="Invalid sample kind")
    if data.get("production_type") not in valid_production_types:
        raise HTTPException(status_code=400, detail="Invalid production type")
    if data.get("sampling_pattern") not in valid_sampling_patterns:
        raise HTTPException(status_code=400, detail="Invalid sampling pattern")
    if data.get("sample_type") == "Packing" and data.get("sampling_pattern") != "Aleatorio dirigido":
        raise HTTPException(status_code=400, detail="Packing requires 'Aleatorio dirigido' sampling pattern")
    if data.get("sampling_service_type") and data.get("sampling_service_type") not in valid_sampling_service_types:
        raise HTTPException(status_code=400, detail="Invalid sampling service type")
    if data.get("sampling_stage") and data.get("sampling_stage") not in valid_sampling_stages:
        raise HTTPException(status_code=400, detail="Invalid sampling stage")
    if data.get("sampling_stage") == "Otro" and not normalize_spaces(data.get("sampling_stage_other") or ""):
        raise HTTPException(status_code=400, detail="Sampling stage other detail is required")

    if data.get("sampler_id"):
        orchard = conn.execute(
            "SELECT id, zone, region FROM orchards WHERE id = ? AND organization_id = ?",
            (data.get("orchard_id"), current_user.organization_id),
        ).fetchone()
        if orchard is None:
            raise HTTPException(status_code=404, detail="Orchard not found")

        sampler = conn.execute(
            "SELECT * FROM samplers WHERE id = ?",
            (data.get("sampler_id"),),
        ).fetchone()
        if sampler is None:
            raise HTTPException(status_code=404, detail="Sampler not found")
        sampler_org_id = (sampler["organization_id"] or "").strip()
        if sampler_org_id and sampler_org_id != current_user.organization_id:
            raise HTTPException(status_code=403, detail="Sampler does not belong to this organization")
        if (sampler["status"] or "").lower() != "active":
            raise HTTPException(status_code=400, detail="Sampler is not active")
        if not sampler_available_for_location(sampler, orchard["zone"], orchard["region"]):
            raise HTTPException(status_code=400, detail="Sampler is not available in the orchard zone")

        if not data.get("sampler_name"):
            data["sampler_name"] = sampler["full_name"] or ""

    request_id = f"req-{uuid4().hex[:8]}"
    conn.execute(
        """
        INSERT INTO sampling_requests (
            id, request_number, producer_id, orchard_id, species_id, variety_id, sampler_id,
            scheduled_date, scheduled_time, priority, sample_type, sample_kind, production_type, sampling_pattern,
            sampling_service_type, sampling_stage, sampling_stage_other, notes,
            producer_name, orchard_name, csg_code, zone, region, country, latitude, longitude,
            species_name, variety_name, sampler_name, status, organization_id, created_by_user_id
        ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)
        """,
        (
            request_id,
            data.get("request_number"),
            data.get("producer_id"),
            data.get("orchard_id"),
            data.get("species_id"),
            data.get("variety_id"),
            data.get("sampler_id") or None,
            data.get("scheduled_date"),
            data.get("scheduled_time") or "",
            data.get("priority") or "medium",
            data.get("sample_type") or "",
            data.get("sample_kind") or "",
            data.get("production_type") or "",
            data.get("sampling_pattern") or "",
            data.get("sampling_service_type") or "",
            data.get("sampling_stage") or "",
            data.get("sampling_stage_other") or "",
            data.get("notes") or "",
            data.get("producer_name") or "",
            data.get("orchard_name") or "",
            data.get("csg_code") or "",
            data.get("zone") or "",
            data.get("region") or "",
            data.get("country") or current_user.country,
            data.get("latitude"),
            data.get("longitude"),
            data.get("species_name") or "",
            data.get("variety_name") or "",
            data.get("sampler_name") or "",
            data.get("status") or "draft",
            current_user.organization_id,
            current_user.id,
        ),
    )

    if data.get("sampler_id"):
        sampler_user_id = find_sampler_user_id(conn, data.get("sampler_id"))
        if sampler_user_id:
            prefers_es = user_prefers_spanish(conn, sampler_user_id)
            if prefers_es:
                title = "Nueva solicitud asignada"
                message = (
                    f"Tienes una solicitud pendiente de confirmación: "
                    f"{data.get('request_number') or request_id} ({data.get('orchard_name') or '-'})"
                )
            else:
                title = "New assigned request"
                message = (
                    f"You have a request pending confirmation: "
                    f"{data.get('request_number') or request_id} ({data.get('orchard_name') or '-'})"
                )
            create_notification(
                conn,
                user_id=sampler_user_id,
                title=title,
                message=message,
                notification_type="info",
                related_request_id=request_id,
            )

    conn.commit()
    row = conn.execute(
        "SELECT * FROM sampling_requests WHERE id = ? AND organization_id = ?",
        (request_id, current_user.organization_id),
    ).fetchone()
    return map_sampling_request(row)
