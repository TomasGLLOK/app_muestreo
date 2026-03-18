import importlib
import sys
from pathlib import Path

import pytest
from fastapi.testclient import TestClient


@pytest.fixture
def app_module(tmp_path, monkeypatch):
    project_root = Path(__file__).resolve().parents[1]
    if str(project_root) not in sys.path:
        sys.path.insert(0, str(project_root))

    db_path = tmp_path / "test_agro.db"
    monkeypatch.setenv("APP_DB_PATH", str(db_path))
    monkeypatch.setenv("APP_AUTH_SECRET_KEY", "test-secret-key-with-minimum-32-characters!")
    monkeypatch.setenv("APP_AUTH_ACCESS_TOKEN_EXP_MINUTES", "60")
    monkeypatch.setenv("APP_PUSH_ENABLED", "0")

    sys.modules.pop("backend.main", None)
    module = importlib.import_module("backend.main")

    yield module

    module.conn.close()
    sys.modules.pop("backend.main", None)


@pytest.fixture
def client(app_module):
    return TestClient(app_module.app)


@pytest.fixture
def admin_headers(client):
    response = client.post(
        "/api/auth/login",
        json={"email": "admin@agrosampling.local", "password": "Admin1234"},
    )
    assert response.status_code == 200
    token = response.json()["access_token"]
    return {"Authorization": f"Bearer {token}"}
