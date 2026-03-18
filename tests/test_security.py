import base64
import json


def _b64url_encode(value: bytes) -> str:
    return base64.urlsafe_b64encode(value).decode("utf-8").rstrip("=")


def _b64url_decode(value: str) -> bytes:
    padding = "=" * (-len(value) % 4)
    return base64.urlsafe_b64decode(value + padding)


def test_protected_endpoint_requires_token(client):
    response = client.get("/api/producers")
    assert response.status_code == 401
    assert response.json()["detail"] == "Authorization required"


def test_invalid_token_signature_is_rejected(client):
    response = client.get(
        "/api/producers",
        headers={"Authorization": "Bearer invalid.token"},
    )
    assert response.status_code == 401


def test_expired_access_token_is_rejected(client, app_module):
    from backend.auth import create_access_token

    expired_token = create_access_token(
        subject="usr-1",
        secret_key=app_module.settings.auth_secret_key,
        expires_minutes=-1,
        issuer=app_module.settings.auth_token_issuer,
        audience=app_module.settings.auth_token_audience,
        extra_claims={"sid": "sess-expired-token-test"},
    )
    response = client.get(
        "/api/producers",
        headers={"Authorization": f"Bearer {expired_token}"},
    )
    assert response.status_code == 401
    assert response.json()["detail"] == "Token expired"


def test_tampered_access_token_payload_is_rejected(client):
    login_response = client.post(
        "/api/auth/login",
        json={"email": "admin@agrosampling.local", "password": "Admin1234"},
    )
    assert login_response.status_code == 200
    valid_token = login_response.json()["access_token"]
    header_b64, payload_b64, signature_b64 = valid_token.split(".")
    payload = json.loads(_b64url_decode(payload_b64).decode("utf-8"))
    payload["sub"] = "usr-attacker"
    tampered_payload = _b64url_encode(
        json.dumps(payload, separators=(",", ":"), sort_keys=True).encode("utf-8")
    )
    tampered_token = f"{header_b64}.{tampered_payload}.{signature_b64}"

    response = client.get(
        "/api/producers",
        headers={"Authorization": f"Bearer {tampered_token}"},
    )
    assert response.status_code == 401
    assert response.json()["detail"] == "Invalid token signature"


def test_register_rejects_weak_password(client):
    payload = {
        "email": "weak@demo.local",
        "full_name": "Weak Password",
        "organization_id": "org-1",
        "country": "Mexico",
        "password": "weakpass",
    }
    response = client.post("/api/auth/register", json=payload)
    assert response.status_code == 400
    assert "uppercase" in response.json()["detail"].lower()


def test_register_rejects_invalid_country(client):
    payload = {
        "email": "user@demo.local",
        "full_name": "Invalid Country",
        "organization_id": "org-1",
        "country": "Atlantis",
        "password": "Strong123!",
    }
    response = client.post("/api/auth/register", json=payload)
    assert response.status_code == 400
    assert response.json()["detail"] == "Invalid country"


def test_register_rejects_invalid_organization(client):
    payload = {
        "email": "invalid-org@demo.local",
        "full_name": "Invalid Org",
        "organization_id": "org-does-not-exist",
        "country": "Mexico",
        "password": "Strong123!",
    }
    response = client.post("/api/auth/register", json=payload)
    assert response.status_code == 400
    assert response.json()["detail"] == "Invalid organization"


def test_register_sampler_rejects_weak_password(client):
    payload = {
        "rut_dni": "11.111.111-1",
        "first_names": "Ana",
        "last_names": "Tester",
        "experience_description": "",
        "email": "sampler-weak@demo.local",
        "phone": "+56911112222",
        "country": "Chile",
        "regions": ["Valparaíso"],
        "password": "weakpass",
    }
    response = client.post("/api/auth/register-sampler", json=payload)
    assert response.status_code == 400
    assert "uppercase" in response.json()["detail"].lower()


def test_sampler_cannot_access_organization_catalogs(client):
    login_response = client.post(
        "/api/auth/login",
        json={"email": "sampler@agrosampling.local", "password": "Sampler1234"},
    )
    token = login_response.json()["access_token"]
    headers = {"Authorization": f"Bearer {token}"}

    response = client.get("/api/producers", headers=headers)
    assert response.status_code == 403
    assert response.json()["detail"] == "Samplers cannot access organization data"


def test_sampler_profile_update_rejects_invalid_country(client):
    login_response = client.post(
        "/api/auth/login",
        json={"email": "sampler@agrosampling.local", "password": "Sampler1234"},
    )
    token = login_response.json()["access_token"]
    headers = {"Authorization": f"Bearer {token}"}

    response = client.put(
        "/api/samplers/me-profile",
        headers=headers,
        json={
            "rut_dni": "11.111.111-1",
            "first_names": "Ana",
            "last_names": "Tester",
            "experience_description": "",
            "email": "sampler@agrosampling.local",
            "phone": "+56911112222",
            "country": "Atlantis",
            "regions": ["Valparaíso"],
        },
    )
    assert response.status_code == 400
    assert response.json()["detail"] == "Invalid country"


def test_login_rejects_invalid_credentials(client):
    response = client.post(
        "/api/auth/login",
        json={"email": "admin@agrosampling.local", "password": "WrongPassword123!"},
    )
    assert response.status_code == 401
    assert response.json()["detail"] == "Invalid credentials"


def test_create_request_rejects_invalid_pattern_for_packing(client):
    login_response = client.post(
        "/api/auth/login",
        json={"email": "admin@agrosampling.local", "password": "Admin1234"},
    )
    token = login_response.json()["access_token"]
    headers = {"Authorization": f"Bearer {token}"}

    producers = client.get("/api/producers", headers=headers).json()
    orchards = client.get("/api/orchards", headers=headers).json()
    species = client.get("/api/species", headers=headers).json()
    varieties = client.get("/api/varieties", headers=headers).json()

    producer = producers[0]
    orchard = next(item for item in orchards if item["producer_id"] == producer["id"])
    specie = species[0]
    variety = next(item for item in varieties if item["species_id"] == specie["id"])

    response = client.post(
        "/api/sampling-requests",
        headers=headers,
        json={
            "producer_id": producer["id"],
            "orchard_id": orchard["id"],
            "species_id": specie["id"],
            "variety_id": variety["id"],
            "sample_type": "Packing",
            "sample_kind": "Agua",
            "production_type": "Convencional",
            "sampling_pattern": "X",
        },
    )
    assert response.status_code == 400
    assert "Packing requires" in response.json()["detail"]


def test_create_request_rejects_sampler_from_other_organization(client, app_module):
    login_response = client.post(
        "/api/auth/login",
        json={"email": "admin@agrosampling.local", "password": "Admin1234"},
    )
    token = login_response.json()["access_token"]
    headers = {"Authorization": f"Bearer {token}"}

    producers = client.get("/api/producers", headers=headers).json()
    orchards = client.get("/api/orchards", headers=headers).json()
    species = client.get("/api/species", headers=headers).json()
    varieties = client.get("/api/varieties", headers=headers).json()

    producer = producers[0]
    orchard = next(item for item in orchards if item["producer_id"] == producer["id"])
    specie = species[0]
    variety = next(item for item in varieties if item["species_id"] == specie["id"])

    app_module.conn.execute(
        """
        INSERT INTO samplers (
            id, full_name, zones_json, certificates_json, status, organization_id, country, regions_json
        ) VALUES (?, ?, ?, ?, ?, ?, ?, ?)
        """,
        (
            "sam-other-org-1",
            "Sampler Externo",
            '["Norte", "Sur", "Centro", "Oriente"]',
            "[]",
            "active",
            "org-external",
            "Mexico",
            "[]",
        ),
    )
    app_module.conn.commit()

    response = client.post(
        "/api/sampling-requests",
        headers=headers,
        json={
            "producer_id": producer["id"],
            "orchard_id": orchard["id"],
            "species_id": specie["id"],
            "variety_id": variety["id"],
            "sampler_id": "sam-other-org-1",
            "sample_type": "Huerto",
            "sample_kind": "Agua",
            "production_type": "Convencional",
            "sampling_pattern": "Zig Zag",
        },
    )
    assert response.status_code == 403
    assert response.json()["detail"] == "Sampler does not belong to this organization"


def test_only_sampler_can_submit_sampler_decision(client):
    admin_login = client.post(
        "/api/auth/login",
        json={"email": "admin@agrosampling.local", "password": "Admin1234"},
    )
    admin_token = admin_login.json()["access_token"]
    admin_headers = {"Authorization": f"Bearer {admin_token}"}

    producers = client.get("/api/producers", headers=admin_headers).json()
    orchards = client.get("/api/orchards", headers=admin_headers).json()
    species = client.get("/api/species", headers=admin_headers).json()
    varieties = client.get("/api/varieties", headers=admin_headers).json()

    producer = producers[0]
    orchard = next(item for item in orchards if item["producer_id"] == producer["id"])
    specie = species[0]
    variety = next(item for item in varieties if item["species_id"] == specie["id"])

    create_response = client.post(
        "/api/sampling-requests",
        headers=admin_headers,
        json={
            "producer_id": producer["id"],
            "orchard_id": orchard["id"],
            "species_id": specie["id"],
            "variety_id": variety["id"],
            "sampler_id": "sam-1-1",
            "sample_type": "Huerto",
            "sample_kind": "Agua",
            "production_type": "Convencional",
            "sampling_pattern": "Zig Zag",
        },
    )
    assert create_response.status_code == 200
    request_id = create_response.json()["id"]

    forbidden = client.post(
        f"/api/sampling-requests/{request_id}/sampler-decision",
        headers=admin_headers,
        json={"decision": "accept"},
    )
    assert forbidden.status_code == 403
    assert forbidden.json()["detail"] == "Only samplers can decide assigned requests"


def test_sampler_cannot_reassign_requests(client):
    admin_login = client.post(
        "/api/auth/login",
        json={"email": "admin@agrosampling.local", "password": "Admin1234"},
    )
    admin_headers = {"Authorization": f"Bearer {admin_login.json()['access_token']}"}

    producers = client.get("/api/producers", headers=admin_headers).json()
    orchards = client.get("/api/orchards", headers=admin_headers).json()
    species = client.get("/api/species", headers=admin_headers).json()
    varieties = client.get("/api/varieties", headers=admin_headers).json()

    producer = producers[0]
    orchard = next(item for item in orchards if item["producer_id"] == producer["id"])
    specie = species[0]
    variety = next(item for item in varieties if item["species_id"] == specie["id"])

    created = client.post(
        "/api/sampling-requests",
        headers=admin_headers,
        json={
            "producer_id": producer["id"],
            "orchard_id": orchard["id"],
            "species_id": specie["id"],
            "variety_id": variety["id"],
            "sampler_id": "",
            "sample_type": "Huerto",
            "sample_kind": "Agua",
            "production_type": "Convencional",
            "sampling_pattern": "Zig Zag",
        },
    )
    assert created.status_code == 200
    request_id = created.json()["id"]

    sampler_login = client.post(
        "/api/auth/login",
        json={"email": "sampler@agrosampling.local", "password": "Sampler1234"},
    )
    sampler_headers = {"Authorization": f"Bearer {sampler_login.json()['access_token']}"}
    forbidden = client.post(
        f"/api/sampling-requests/{request_id}/reassign-sampler",
        headers=sampler_headers,
        json={"sampler_id": "sam-1-1"},
    )
    assert forbidden.status_code == 403
    assert forbidden.json()["detail"] == "Samplers cannot reassign requests"


def test_sampler_cannot_delete_requests(client):
    admin_login = client.post(
        "/api/auth/login",
        json={"email": "admin@agrosampling.local", "password": "Admin1234"},
    )
    admin_headers = {"Authorization": f"Bearer {admin_login.json()['access_token']}"}

    producers = client.get("/api/producers", headers=admin_headers).json()
    orchards = client.get("/api/orchards", headers=admin_headers).json()
    species = client.get("/api/species", headers=admin_headers).json()
    varieties = client.get("/api/varieties", headers=admin_headers).json()

    producer = producers[0]
    orchard = next(item for item in orchards if item["producer_id"] == producer["id"])
    specie = species[0]
    variety = next(item for item in varieties if item["species_id"] == specie["id"])

    created = client.post(
        "/api/sampling-requests",
        headers=admin_headers,
        json={
            "producer_id": producer["id"],
            "orchard_id": orchard["id"],
            "species_id": specie["id"],
            "variety_id": variety["id"],
            "sample_type": "Huerto",
            "sample_kind": "Agua",
            "production_type": "Convencional",
            "sampling_pattern": "Zig Zag",
        },
    )
    assert created.status_code == 200
    request_id = created.json()["id"]

    sampler_login = client.post(
        "/api/auth/login",
        json={"email": "sampler@agrosampling.local", "password": "Sampler1234"},
    )
    sampler_headers = {"Authorization": f"Bearer {sampler_login.json()['access_token']}"}

    forbidden = client.delete(
        f"/api/sampling-requests/{request_id}",
        headers=sampler_headers,
    )
    assert forbidden.status_code == 403
    assert forbidden.json()["detail"] == "Samplers cannot delete requests"


def test_only_sampler_can_start_assigned_requests(client):
    admin_login = client.post(
        "/api/auth/login",
        json={"email": "admin@agrosampling.local", "password": "Admin1234"},
    )
    admin_headers = {"Authorization": f"Bearer {admin_login.json()['access_token']}"}

    producers = client.get("/api/producers", headers=admin_headers).json()
    orchards = client.get("/api/orchards", headers=admin_headers).json()
    species = client.get("/api/species", headers=admin_headers).json()
    varieties = client.get("/api/varieties", headers=admin_headers).json()

    producer = producers[0]
    orchard = next(item for item in orchards if item["producer_id"] == producer["id"])
    specie = species[0]
    variety = next(item for item in varieties if item["species_id"] == specie["id"])

    created = client.post(
        "/api/sampling-requests",
        headers=admin_headers,
        json={
            "producer_id": producer["id"],
            "orchard_id": orchard["id"],
            "species_id": specie["id"],
            "variety_id": variety["id"],
            "sampler_id": "sam-1-1",
            "sample_type": "Huerto",
            "sample_kind": "Agua",
            "production_type": "Convencional",
            "sampling_pattern": "Zig Zag",
        },
    )
    assert created.status_code == 200
    request_id = created.json()["id"]

    sampler_login = client.post(
        "/api/auth/login",
        json={"email": "sampler@agrosampling.local", "password": "Sampler1234"},
    )
    sampler_headers = {"Authorization": f"Bearer {sampler_login.json()['access_token']}"}
    accepted = client.post(
        f"/api/sampling-requests/{request_id}/sampler-decision",
        headers=sampler_headers,
        json={"decision": "accept"},
    )
    assert accepted.status_code == 200
    assert accepted.json()["status"] == "assigned"

    forbidden = client.post(
        f"/api/sampling-requests/{request_id}/sampler-start",
        headers=admin_headers,
    )
    assert forbidden.status_code == 403
    assert forbidden.json()["detail"] == "Only samplers can start assigned requests"


def test_sampler_complete_requires_in_progress_and_payload(client):
    admin_login = client.post(
        "/api/auth/login",
        json={"email": "admin@agrosampling.local", "password": "Admin1234"},
    )
    admin_headers = {"Authorization": f"Bearer {admin_login.json()['access_token']}"}

    producers = client.get("/api/producers", headers=admin_headers).json()
    orchards = client.get("/api/orchards", headers=admin_headers).json()
    species = client.get("/api/species", headers=admin_headers).json()
    varieties = client.get("/api/varieties", headers=admin_headers).json()

    producer = producers[0]
    orchard = next(item for item in orchards if item["producer_id"] == producer["id"])
    specie = species[0]
    variety = next(item for item in varieties if item["species_id"] == specie["id"])

    created = client.post(
        "/api/sampling-requests",
        headers=admin_headers,
        json={
            "producer_id": producer["id"],
            "orchard_id": orchard["id"],
            "species_id": specie["id"],
            "variety_id": variety["id"],
            "sampler_id": "sam-1-1",
            "sample_type": "Huerto",
            "sample_kind": "Agua",
            "production_type": "Convencional",
            "sampling_pattern": "Zig Zag",
        },
    )
    assert created.status_code == 200
    request_id = created.json()["id"]

    sampler_login = client.post(
        "/api/auth/login",
        json={"email": "sampler@agrosampling.local", "password": "Sampler1234"},
    )
    sampler_headers = {"Authorization": f"Bearer {sampler_login.json()['access_token']}"}
    accepted = client.post(
        f"/api/sampling-requests/{request_id}/sampler-decision",
        headers=sampler_headers,
        json={"decision": "accept"},
    )
    assert accepted.status_code == 200

    complete_before_start = client.post(
        f"/api/sampling-requests/{request_id}/sampler-complete",
        headers=sampler_headers,
    )
    assert complete_before_start.status_code == 422

    start_response = client.post(
        f"/api/sampling-requests/{request_id}/sampler-start",
        headers=sampler_headers,
    )
    assert start_response.status_code == 200
    assert start_response.json()["status"] == "in_progress"

    complete_without_payload = client.post(
        f"/api/sampling-requests/{request_id}/sampler-complete",
        headers=sampler_headers,
    )
    assert complete_without_payload.status_code == 422


def test_login_returns_refresh_token(client):
    response = client.post(
        "/api/auth/login",
        json={"email": "admin@agrosampling.local", "password": "Admin1234"},
    )
    assert response.status_code == 200
    data = response.json()
    assert isinstance(data.get("refresh_token"), str)
    assert data["refresh_token"]


def test_refresh_token_rotation_invalidates_previous_refresh_token(client):
    login_response = client.post(
        "/api/auth/login",
        json={"email": "admin@agrosampling.local", "password": "Admin1234"},
    )
    assert login_response.status_code == 200
    first_refresh = login_response.json()["refresh_token"]

    refresh_response = client.post(
        "/api/auth/refresh",
        json={"refresh_token": first_refresh},
    )
    assert refresh_response.status_code == 200
    second_refresh = refresh_response.json()["refresh_token"]
    assert second_refresh != first_refresh

    reused = client.post(
        "/api/auth/refresh",
        json={"refresh_token": first_refresh},
    )
    assert reused.status_code == 401


def test_logout_revokes_refresh_token(client):
    login_response = client.post(
        "/api/auth/login",
        json={"email": "admin@agrosampling.local", "password": "Admin1234"},
    )
    assert login_response.status_code == 200
    access_token = login_response.json()["access_token"]
    refresh_token = login_response.json()["refresh_token"]

    logout_response = client.post(
        "/api/auth/logout",
        headers={"Authorization": f"Bearer {access_token}"},
        json={"refresh_token": refresh_token},
    )
    assert logout_response.status_code == 200

    refresh_after_logout = client.post(
        "/api/auth/refresh",
        json={"refresh_token": refresh_token},
    )
    assert refresh_after_logout.status_code == 401


def test_cookie_auth_flow_uses_http_only_cookies(client):
    login_response = client.post(
        "/api/auth/login",
        headers={"X-Auth-Mode": "cookie"},
        json={"email": "admin@agrosampling.local", "password": "Admin1234"},
    )
    assert login_response.status_code == 200
    body = login_response.json()
    assert "access_token" not in body
    assert "refresh_token" not in body
    assert body["user"]["email"] == "admin@agrosampling.local"
    assert login_response.cookies.get("agro_access")
    assert login_response.cookies.get("agro_refresh")
    csrf_token = login_response.cookies.get("agro_csrf")
    assert csrf_token

    me_response = client.get("/api/auth/me", headers={"X-Auth-Mode": "cookie"})
    assert me_response.status_code == 200
    assert me_response.json()["email"] == "admin@agrosampling.local"

    refresh_response = client.post(
        "/api/auth/refresh",
        headers={"X-Auth-Mode": "cookie", "X-CSRF-Token": csrf_token},
        json={},
    )
    assert refresh_response.status_code == 200
    refresh_body = refresh_response.json()
    assert "access_token" not in refresh_body
    assert "refresh_token" not in refresh_body


def test_cookie_auth_rejects_logout_without_csrf_header(client):
    login_response = client.post(
        "/api/auth/login",
        headers={"X-Auth-Mode": "cookie"},
        json={"email": "admin@agrosampling.local", "password": "Admin1234"},
    )
    assert login_response.status_code == 200

    logout_response = client.post(
        "/api/auth/logout",
        headers={"X-Auth-Mode": "cookie"},
        json={},
    )
    assert logout_response.status_code == 403
    assert logout_response.json()["detail"] == "Invalid CSRF token"


def test_cookie_auth_refresh_rotates_csrf_token(client):
    login_response = client.post(
        "/api/auth/login",
        headers={"X-Auth-Mode": "cookie"},
        json={"email": "admin@agrosampling.local", "password": "Admin1234"},
    )
    assert login_response.status_code == 200
    first_csrf = login_response.cookies.get("agro_csrf")
    assert first_csrf

    refresh_response = client.post(
        "/api/auth/refresh",
        headers={"X-Auth-Mode": "cookie", "X-CSRF-Token": first_csrf},
        json={},
    )
    assert refresh_response.status_code == 200
    second_csrf = refresh_response.cookies.get("agro_csrf")
    assert second_csrf
    assert second_csrf != first_csrf

    client.cookies.set("agro_csrf", first_csrf)
    reused_csrf = client.post(
        "/api/auth/refresh",
        headers={"X-Auth-Mode": "cookie", "X-CSRF-Token": first_csrf},
        json={},
    )
    assert reused_csrf.status_code == 403
    assert reused_csrf.json()["detail"] == "Invalid CSRF token"


def test_cookie_auth_rejects_business_post_without_csrf_header(client):
    login_response = client.post(
        "/api/auth/login",
        headers={"X-Auth-Mode": "cookie"},
        json={"email": "admin@agrosampling.local", "password": "Admin1234"},
    )
    assert login_response.status_code == 200

    response = client.post(
        "/api/push-tokens",
        headers={"X-Auth-Mode": "cookie"},
        json={"token": "ExponentPushToken[test-security]", "platform": "web"},
    )
    assert response.status_code == 403
    assert response.json()["detail"] == "Invalid CSRF token"


def test_access_token_user_agent_mismatch_revokes_session(client):
    login_response = client.post(
        "/api/auth/login",
        headers={"User-Agent": "SecurityAgent-A"},
        json={"email": "admin@agrosampling.local", "password": "Admin1234"},
    )
    assert login_response.status_code == 200
    access_token = login_response.json()["access_token"]

    valid_request = client.get(
        "/api/auth/me",
        headers={"Authorization": f"Bearer {access_token}", "User-Agent": "SecurityAgent-A"},
    )
    assert valid_request.status_code == 200

    hijack_attempt = client.get(
        "/api/auth/me",
        headers={"Authorization": f"Bearer {access_token}", "User-Agent": "SecurityAgent-B"},
    )
    assert hijack_attempt.status_code == 401
    assert hijack_attempt.json()["detail"] == "Invalid session"

    revoked_after_mismatch = client.get(
        "/api/auth/me",
        headers={"Authorization": f"Bearer {access_token}", "User-Agent": "SecurityAgent-A"},
    )
    assert revoked_after_mismatch.status_code == 401
    assert revoked_after_mismatch.json()["detail"] == "Invalid session"


def test_refresh_token_reuse_revokes_full_session(client):
    login_response = client.post(
        "/api/auth/login",
        json={"email": "admin@agrosampling.local", "password": "Admin1234"},
    )
    assert login_response.status_code == 200
    first_refresh = login_response.json()["refresh_token"]

    refresh_response = client.post(
        "/api/auth/refresh",
        json={"refresh_token": first_refresh},
    )
    assert refresh_response.status_code == 200
    second_refresh = refresh_response.json()["refresh_token"]
    second_access = refresh_response.json()["access_token"]

    reused = client.post(
        "/api/auth/refresh",
        json={"refresh_token": first_refresh},
    )
    assert reused.status_code == 401

    second_refresh_after_reuse = client.post(
        "/api/auth/refresh",
        json={"refresh_token": second_refresh},
    )
    assert second_refresh_after_reuse.status_code == 401

    me_after_reuse = client.get(
        "/api/auth/me",
        headers={"Authorization": f"Bearer {second_access}"},
    )
    assert me_after_reuse.status_code == 401
