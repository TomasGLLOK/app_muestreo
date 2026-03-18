import base64


def _login(client, email, password):
    response = client.post("/api/auth/login", json={"email": email, "password": password})
    assert response.status_code == 200
    token = response.json()["access_token"]
    return {"Authorization": f"Bearer {token}"}


def _execution_start_payload():
    return {
        "field_condition": "Seco",
        "has_erosion": "No",
        "phenological_stage": "Maduración",
        "recent_weather": "Normal",
        "irrigation": "Reciente",
        "drift_risk": "No observado",
        "visible_residues": "Ausentes",
        "perimeter_closure": "Si",
        "sample_count": 3,
        "sample_quantity": 1.5,
        "temperature_c": 19.2,
        "container_type": "Cooler",
        "container_type_other": "",
        "sample_delivery": "Laboratorio",
        "sample_delivery_other": "",
    }


def test_register_login_and_me_flow(client, app_module):
    payload = {
        "email": "new.user@demo.local",
        "full_name": "New User",
        "organization_id": "org-1",
        "country": "Mexico",
        "password": "Strong123!",
    }
    register_response = client.post("/api/auth/register", json=payload)
    assert register_response.status_code == 200
    data = register_response.json()
    assert data["user"]["email"] == payload["email"]
    assert data["user"]["organization_id"] == "org-1"

    row = app_module.conn.execute("SELECT password_hash FROM users WHERE email = ?", (payload["email"],)).fetchone()
    assert row is not None
    assert row["password_hash"] != payload["password"]
    assert ":" in row["password_hash"]

    me_response = client.get(
        "/api/auth/me",
        headers={"Authorization": f"Bearer {data['access_token']}"},
    )
    assert me_response.status_code == 200
    assert me_response.json()["email"] == payload["email"]

    duplicate_response = client.post("/api/auth/register", json=payload)
    assert duplicate_response.status_code == 409
    assert duplicate_response.json()["detail"] == "Email already registered"


def test_register_sampler_login_and_profile_flow(client):
    payload = {
        "rut_dni": "22.222.222-2",
        "first_names": "Maria Jose",
        "last_names": "Campos",
        "experience_description": "Muestreo de fruta fresca",
        "email": "nuevo.sampler@demo.local",
        "phone": "+56977778888",
        "country": "Chile",
        "regions": ["Región Metropolitana", "Valparaíso"],
        "password": "Strong123!",
    }
    register_response = client.post("/api/auth/register-sampler", json=payload)
    assert register_response.status_code == 200
    data = register_response.json()
    assert data["user"]["email"] == payload["email"]
    assert data["user"]["role"] == "sampler"
    assert data["user"]["country"] == "Chile"
    assert data["user"]["organization_id"] == ""

    profile_response = client.get(
        "/api/samplers/me-profile",
        headers={"Authorization": f"Bearer {data['access_token']}"},
    )
    assert profile_response.status_code == 200
    profile = profile_response.json()
    assert profile["rut_dni"] == payload["rut_dni"]
    assert profile["first_names"] == payload["first_names"]
    assert profile["last_names"] == payload["last_names"]
    assert profile["regions"] == payload["regions"]


def test_create_and_list_sampling_request(client, admin_headers):
    producers = client.get("/api/producers", headers=admin_headers).json()
    orchards = client.get("/api/orchards", headers=admin_headers).json()
    species = client.get("/api/species", headers=admin_headers).json()
    varieties = client.get("/api/varieties", headers=admin_headers).json()
    chosen_producer = producers[0]
    chosen_orchard = next(item for item in orchards if item["producer_id"] == chosen_producer["id"])
    chosen_species = species[0]
    chosen_variety = next(item for item in varieties if item["species_id"] == chosen_species["id"])
    payload = {
        "producer_id": chosen_producer["id"],
        "orchard_id": chosen_orchard["id"],
        "species_id": chosen_species["id"],
        "variety_id": chosen_variety["id"],
        "sampler_id": "",
        "scheduled_date": "2026-12-31",
        "scheduled_time": "09:30",
        "priority": "medium",
        "sample_type": "Huerto",
        "sample_kind": "Agua",
        "production_type": "Convencional",
        "sampling_pattern": "Zig Zag",
        "notes": "Test request",
    }
    create_response = client.post("/api/sampling-requests", json=payload, headers=admin_headers)
    assert create_response.status_code == 200
    created = create_response.json()
    assert created["id"].startswith("req-")
    assert created["status"] == "draft"
    assert created["producer_id"] == chosen_producer["id"]

    list_response = client.get("/api/sampling-requests", headers=admin_headers)
    assert list_response.status_code == 200
    request_ids = [item["id"] for item in list_response.json()]
    assert created["id"] in request_ids


def test_organization_isolation_for_requests(client, app_module):
    conn = app_module.conn
    conn.execute("INSERT INTO organizations (id, name) VALUES (?, ?)", ("org-a", "Org A Test"))
    conn.execute("INSERT INTO organizations (id, name) VALUES (?, ?)", ("org-b", "Org B Test"))
    app_module.seed_organization_master_data(conn, "org-a")
    app_module.seed_organization_master_data(conn, "org-b")
    conn.commit()

    user_a = {
        "email": "orga@demo.local",
        "full_name": "Org A User",
        "organization_id": "org-a",
        "country": "Mexico",
        "password": "Strong123!",
    }
    user_b = {
        "email": "orgb@demo.local",
        "full_name": "Org B User",
        "organization_id": "org-b",
        "country": "Mexico",
        "password": "Strong123!",
    }
    assert client.post("/api/auth/register", json=user_a).status_code == 200
    assert client.post("/api/auth/register", json=user_b).status_code == 200

    headers_a = _login(client, user_a["email"], user_a["password"])
    headers_b = _login(client, user_b["email"], user_b["password"])

    producers_a = client.get("/api/producers", headers=headers_a).json()
    orchards_a = client.get("/api/orchards", headers=headers_a).json()
    species_a = client.get("/api/species", headers=headers_a).json()
    varieties_a = client.get("/api/varieties", headers=headers_a).json()
    producer_a = producers_a[0]
    orchard_a = next(item for item in orchards_a if item["producer_id"] == producer_a["id"])
    species_item = species_a[0]
    variety_item = next(item for item in varieties_a if item["species_id"] == species_item["id"])
    create_response = client.post(
        "/api/sampling-requests",
        headers=headers_a,
        json={
            "producer_id": producer_a["id"],
            "orchard_id": orchard_a["id"],
            "species_id": species_item["id"],
            "variety_id": variety_item["id"],
            "sampler_id": "",
            "scheduled_date": "2026-07-15",
            "priority": "high",
            "sample_type": "Huerto",
            "sample_kind": "Suelo",
            "production_type": "Orgánico",
            "sampling_pattern": "X",
            "notes": "Org A private request",
        },
    )
    assert create_response.status_code == 200
    created_id = create_response.json()["id"]

    own_list = client.get("/api/sampling-requests", headers=headers_a).json()
    assert any(item["id"] == created_id for item in own_list)

    other_list = client.get("/api/sampling-requests", headers=headers_b).json()
    assert all(item["id"] != created_id for item in other_list)

    forbidden_access = client.get(f"/api/sampling-requests/{created_id}", headers=headers_b)
    assert forbidden_access.status_code == 404


def test_species_and_varieties_are_filtered_by_selected_orchard(client, app_module):
    headers = _login(client, "admin@agrosampling.local", "Admin1234")
    conn = app_module.conn

    orchard = conn.execute(
        "SELECT id, organization_id FROM orchards WHERE organization_id = ? LIMIT 1",
        ("org-1",),
    ).fetchone()
    species = conn.execute(
        "SELECT id, name, organization_id FROM species WHERE organization_id = ? LIMIT 2",
        ("org-1",),
    ).fetchall()

    assert orchard is not None
    assert len(species) >= 2

    s1 = species[0]
    s2 = species[1]
    v1 = conn.execute(
        "SELECT id, species_id FROM varieties WHERE organization_id = ? AND species_id = ? LIMIT 1",
        ("org-1", s1["id"]),
    ).fetchone()
    v2 = conn.execute(
        "SELECT id, species_id FROM varieties WHERE organization_id = ? AND species_id = ? LIMIT 1",
        ("org-1", s2["id"]),
    ).fetchone()

    assert v1 is not None
    assert v2 is not None

    conn.execute(
        """
        INSERT OR IGNORE INTO orchard_species (id, orchard_id, species_id, organization_id)
        VALUES (?, ?, ?, ?)
        """,
        ("os-test-1", orchard["id"], s1["id"], orchard["organization_id"]),
    )
    conn.execute(
        """
        INSERT OR IGNORE INTO orchard_varieties (id, orchard_id, species_id, variety_id, organization_id)
        VALUES (?, ?, ?, ?, ?)
        """,
        ("ov-test-1", orchard["id"], s1["id"], v1["id"], orchard["organization_id"]),
    )
    conn.commit()

    species_filtered = client.get(
        f"/api/species?orchard_id={orchard['id']}",
        headers=headers,
    )
    assert species_filtered.status_code == 200
    species_ids = [item["id"] for item in species_filtered.json()]
    assert s1["id"] in species_ids
    assert s2["id"] not in species_ids

    varieties_filtered = client.get(
        f"/api/varieties?orchard_id={orchard['id']}",
        headers=headers,
    )
    assert varieties_filtered.status_code == 200
    variety_ids = [item["id"] for item in varieties_filtered.json()]
    assert v1["id"] in variety_ids
    assert v2["id"] not in variety_ids


def test_public_regions_endpoint_returns_local_chile_dataset(client):
    response = client.get("/api/public/regions?country=Chile")
    assert response.status_code == 200
    regions = response.json()
    assert "Región Metropolitana" in regions
    assert "Valparaíso" in regions

    mexico_response = client.get("/api/public/regions?country=Mexico")
    assert mexico_response.status_code == 200
    mexico_states = mexico_response.json()
    assert "Jalisco" in mexico_states
    assert "Ciudad de México" in mexico_states

    unknown_country_response = client.get("/api/public/regions?country=Atlantis")
    assert unknown_country_response.status_code == 200
    assert unknown_country_response.json() == []


def test_orchard_region_is_inferred_from_chile_coordinates_on_migration(client, app_module):
    conn = app_module.conn
    producer = conn.execute(
        "SELECT id FROM producers WHERE organization_id = ? LIMIT 1",
        ("org-1",),
    ).fetchone()
    assert producer is not None

    conn.execute(
        """
        INSERT INTO orchards (
            id, producer_id, name, csg_code, zone, latitude, longitude,
            clean_address, status, owner_name, crop_type, region, organization_id
        ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)
        """,
        (
            "orch-test-region",
            producer["id"],
            "Huerto Test Región",
            "CSG-REGION-001",
            "Centro",
            -33.4489,
            -70.6693,
            "Santiago",
            "active",
            None,
            None,
            "",
            "org-1",
        ),
    )
    conn.commit()

    app_module.migrate_organization_model(conn)
    row = conn.execute("SELECT region FROM orchards WHERE id = ?", ("orch-test-region",)).fetchone()
    assert row is not None
    assert row["region"] == "Región Metropolitana"


def test_sampler_can_read_and_update_own_profile(client):
    headers = _login(client, "sampler@agrosampling.local", "Sampler1234")

    profile_response = client.get("/api/samplers/me-profile", headers=headers)
    assert profile_response.status_code == 200
    profile = profile_response.json()
    assert profile["email"] == "ana.perez@agrosampling.local"

    update_response = client.put(
        "/api/samplers/me-profile",
        headers=headers,
        json={
            "rut_dni": "11.111.111-1",
            "first_names": "Ana Maria",
            "last_names": "Perez Soto",
            "experience_description": "Muestreo en campo y packing",
            "email": "ana.muestreadora@demo.local",
            "phone": "+56955556666",
            "country": "Chile",
            "regions": ["Valparaíso", "Biobío"],
        },
    )
    assert update_response.status_code == 200
    updated = update_response.json()
    assert updated["first_names"] == "Ana Maria"
    assert updated["regions"] == ["Valparaíso", "Biobío"]
    assert updated["email"] == "ana.muestreadora@demo.local"


def test_sampler_only_sees_assigned_sampling_requests(client):
    headers = _login(client, "sampler@agrosampling.local", "Sampler1234")
    response = client.get("/api/sampling-requests", headers=headers)
    assert response.status_code == 200
    items = response.json()
    assert len(items) >= 1
    assert all(item["sampler_id"] == "sam-1-1" for item in items)


def test_sampler_can_upload_pdf_certificate(client):
    headers = _login(client, "sampler@agrosampling.local", "Sampler1234")
    pdf_bytes = b"%PDF-1.4\\n1 0 obj\\n<<>>\\nendobj\\ntrailer\\n<<>>\\n%%EOF"
    pdf_base64 = base64.b64encode(pdf_bytes).decode("ascii")

    upload_response = client.post(
        "/api/samplers/me-profile/certificates",
        headers=headers,
        json={"file_name": "certificado_prueba.pdf", "content_base64": pdf_base64},
    )
    assert upload_response.status_code == 200
    cert = upload_response.json()
    assert cert["file_name"] == "certificado_prueba.pdf"
    assert cert["id"].startswith("cert-")

    profile_response = client.get("/api/samplers/me-profile", headers=headers)
    assert profile_response.status_code == 200
    profile = profile_response.json()
    names = [item["file_name"] for item in profile["certificates"]]
    assert "certificado_prueba.pdf" in names

    delete_response = client.delete(
        f"/api/samplers/me-profile/certificates/{cert['id']}",
        headers=headers,
    )
    assert delete_response.status_code == 200
    assert delete_response.json()["ok"] is True

    profile_after_delete = client.get("/api/samplers/me-profile", headers=headers)
    assert profile_after_delete.status_code == 200
    names_after_delete = [item["file_name"] for item in profile_after_delete.json()["certificates"]]
    assert "certificado_prueba.pdf" not in names_after_delete


def test_list_samplers_filters_by_orchard_zone_or_region_and_includes_global_profiles(client, app_module):
    headers = _login(client, "admin@agrosampling.local", "Admin1234")
    conn = app_module.conn
    producer = conn.execute(
        "SELECT id FROM producers WHERE organization_id = ? LIMIT 1",
        ("org-1",),
    ).fetchone()
    assert producer is not None

    conn.execute(
        """
        INSERT INTO orchards (
            id, producer_id, name, csg_code, zone, latitude, longitude,
            clean_address, status, owner_name, crop_type, region, country, organization_id
        ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)
        """,
        (
            "orch-sampler-filter-1",
            producer["id"],
            "Huerto Filtro Sampler",
            "CSG-FILTER-001",
            "Zona QA",
            -33.4489,
            -70.6693,
            "Santiago Centro",
            "active",
            None,
            None,
            "Región Metropolitana",
            "Chile",
            "org-1",
        ),
    )
    conn.execute(
        """
        INSERT INTO samplers (
            id, full_name, zones_json, certificates_json, status, organization_id, country, regions_json
        ) VALUES (?, ?, ?, ?, ?, ?, ?, ?)
        """,
        (
            "sam-qa-org-zone",
            "Sampler Zona Org",
            '["Zona QA"]',
            "[]",
            "active",
            "org-1",
            "Chile",
            "[]",
        ),
    )
    conn.execute(
        """
        INSERT INTO samplers (
            id, full_name, zones_json, certificates_json, status, organization_id, country, regions_json
        ) VALUES (?, ?, ?, ?, ?, ?, ?, ?)
        """,
        (
            "sam-qa-global-region",
            "Sampler Global Region",
            "[]",
            "[]",
            "active",
            "",
            "Chile",
            '["Región Metropolitana"]',
        ),
    )
    conn.execute(
        """
        INSERT INTO samplers (
            id, full_name, zones_json, certificates_json, status, organization_id, country, regions_json
        ) VALUES (?, ?, ?, ?, ?, ?, ?, ?)
        """,
        (
            "sam-qa-other",
            "Sampler Otra Zona",
            '["Zona Distinta"]',
            "[]",
            "active",
            "org-1",
            "Chile",
            '["Valparaíso"]',
        ),
    )
    conn.commit()

    response = client.get(
        "/api/samplers",
        headers=headers,
        params={"status": "active", "orchard_id": "orch-sampler-filter-1"},
    )
    assert response.status_code == 200
    sampler_ids = {item["id"] for item in response.json()}

    assert "sam-qa-org-zone" in sampler_ids
    assert "sam-qa-global-region" in sampler_ids
    assert "sam-qa-other" not in sampler_ids


def test_assigned_request_creates_sampler_notification_and_requires_confirmation(client):
    admin_headers = _login(client, "admin@agrosampling.local", "Admin1234")
    sampler_headers = _login(client, "sampler@agrosampling.local", "Sampler1234")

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
    created = create_response.json()
    assert created["status"] == "pending_sampler"

    notifications_response = client.get("/api/notifications?unread_only=true", headers=sampler_headers)
    assert notifications_response.status_code == 200
    notifications = notifications_response.json()
    related = [item for item in notifications if item.get("related_request_id") == created["id"]]
    assert len(related) == 1
    assert "Nueva solicitud asignada" in related[0]["title"]


def test_sampler_can_accept_or_reject_and_creator_is_notified(client):
    admin_headers = _login(client, "admin@agrosampling.local", "Admin1234")
    sampler_headers = _login(client, "sampler@agrosampling.local", "Sampler1234")

    producers = client.get("/api/producers", headers=admin_headers).json()
    orchards = client.get("/api/orchards", headers=admin_headers).json()
    species = client.get("/api/species", headers=admin_headers).json()
    varieties = client.get("/api/varieties", headers=admin_headers).json()

    producer = producers[0]
    orchard = next(item for item in orchards if item["producer_id"] == producer["id"])
    specie = species[0]
    variety = next(item for item in varieties if item["species_id"] == specie["id"])

    # Accept flow
    create_accept = client.post(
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
    assert create_accept.status_code == 200
    req_accept = create_accept.json()

    accept_response = client.post(
        f"/api/sampling-requests/{req_accept['id']}/sampler-decision",
        headers=sampler_headers,
        json={"decision": "accept", "comment": "Disponible para la visita"},
    )
    assert accept_response.status_code == 200
    assert accept_response.json()["status"] == "assigned"

    admin_notifications = client.get("/api/notifications?unread_only=true", headers=admin_headers).json()
    assert any(
        item.get("related_request_id") == req_accept["id"] and "aceptada" in item.get("title", "").lower()
        for item in admin_notifications
    )

    # Reject flow
    create_reject = client.post(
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
    assert create_reject.status_code == 200
    req_reject = create_reject.json()

    reject_response = client.post(
        f"/api/sampling-requests/{req_reject['id']}/sampler-decision",
        headers=sampler_headers,
        json={"decision": "reject", "comment": "No tengo disponibilidad"},
    )
    assert reject_response.status_code == 200
    rejected = reject_response.json()
    assert rejected["status"] == "draft"
    assert rejected["sampler_id"] == ""

    admin_notifications_after_reject = client.get("/api/notifications?unread_only=true", headers=admin_headers).json()
    assert any(
        item.get("related_request_id") == req_reject["id"] and "rechazada" in item.get("title", "").lower()
        for item in admin_notifications_after_reject
    )


def test_push_token_registration_and_mark_notification_read(client):
    headers = _login(client, "sampler@agrosampling.local", "Sampler1234")
    admin_headers = _login(client, "admin@agrosampling.local", "Admin1234")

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

    token_response = client.post(
        "/api/push-tokens",
        headers=headers,
        json={"token": "ExponentPushToken[test-token-123]", "platform": "ios"},
    )
    assert token_response.status_code == 200
    assert token_response.json()["ok"] is True

    notifications_response = client.get("/api/notifications?unread_only=true", headers=headers)
    assert notifications_response.status_code == 200
    notifications = notifications_response.json()
    assert len(notifications) >= 1
    notification_id = notifications[0]["id"]

    read_response = client.post(f"/api/notifications/{notification_id}/read", headers=headers)
    assert read_response.status_code == 200
    assert read_response.json()["ok"] is True


def test_reassign_request_after_reject_sets_pending_and_notifies_sampler(client, app_module):
    admin_headers = _login(client, "admin@agrosampling.local", "Admin1234")
    sampler_headers = _login(client, "sampler@agrosampling.local", "Sampler1234")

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

    reject_response = client.post(
        f"/api/sampling-requests/{request_id}/sampler-decision",
        headers=sampler_headers,
        json={"decision": "reject", "comment": "Sin disponibilidad"},
    )
    assert reject_response.status_code == 200
    assert reject_response.json()["status"] == "draft"

    conn = app_module.conn
    conn.execute(
        """
        INSERT INTO samplers (
            id, full_name, zones_json, certificates_json, status, organization_id, country, regions_json
        ) VALUES (?, ?, ?, ?, ?, ?, ?, ?)
        """,
        (
            "sam-reassign-1",
            "Sampler Reasignado",
            '["Norte"]',
            "[]",
            "active",
            "",
            "Mexico",
            "[]",
        ),
    )
    conn.execute(
        """
        INSERT INTO users (id, email, full_name, role, is_active, password_hash, organization_id, country, sampler_id)
        VALUES (?, ?, ?, 'sampler', 1, ?, '', ?, ?)
        """,
        (
            "usr-sam-reassign-1",
            "sampler.reassign@test.local",
            "Sampler Reasignado",
            app_module.hash_password("Strong123!"),
            "Mexico",
            "sam-reassign-1",
        ),
    )
    conn.commit()

    reassign_response = client.post(
        f"/api/sampling-requests/{request_id}/reassign-sampler",
        headers=admin_headers,
        json={"sampler_id": "sam-reassign-1"},
    )
    assert reassign_response.status_code == 200
    reassigned = reassign_response.json()
    assert reassigned["status"] == "pending_sampler"
    assert reassigned["sampler_id"] == "sam-reassign-1"
    assert reassigned["sampler_name"] == "Sampler Reasignado"

    new_sampler_headers = _login(client, "sampler.reassign@test.local", "Strong123!")
    notifications = client.get("/api/notifications?unread_only=true", headers=new_sampler_headers).json()
    assert any(item.get("related_request_id") == request_id for item in notifications)


def test_delete_draft_request_removes_it(client):
    admin_headers = _login(client, "admin@agrosampling.local", "Admin1234")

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
    assert created.json()["status"] == "draft"

    deleted = client.delete(f"/api/sampling-requests/{request_id}", headers=admin_headers)
    assert deleted.status_code == 200
    assert deleted.json()["ok"] is True

    not_found = client.get(f"/api/sampling-requests/{request_id}", headers=admin_headers)
    assert not_found.status_code == 404


def test_delete_assigned_request_is_rejected(client):
    admin_headers = _login(client, "admin@agrosampling.local", "Admin1234")
    sampler_headers = _login(client, "sampler@agrosampling.local", "Sampler1234")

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

    accepted = client.post(
        f"/api/sampling-requests/{request_id}/sampler-decision",
        headers=sampler_headers,
        json={"decision": "accept"},
    )
    assert accepted.status_code == 200
    assert accepted.json()["status"] == "assigned"

    rejected_delete = client.delete(f"/api/sampling-requests/{request_id}", headers=admin_headers)
    assert rejected_delete.status_code == 400
    assert rejected_delete.json()["detail"] == "Only draft or pending requests can be deleted"


def test_sampler_can_start_assigned_request_and_creator_is_notified(client):
    admin_headers = _login(client, "admin@agrosampling.local", "Admin1234")
    sampler_headers = _login(client, "sampler@agrosampling.local", "Sampler1234")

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

    accepted = client.post(
        f"/api/sampling-requests/{request_id}/sampler-decision",
        headers=sampler_headers,
        json={"decision": "accept"},
    )
    assert accepted.status_code == 200
    assert accepted.json()["status"] == "assigned"

    started = client.post(
        f"/api/sampling-requests/{request_id}/sampler-start",
        headers=sampler_headers,
    )
    assert started.status_code == 200
    assert started.json()["status"] == "in_progress"

    admin_notifications = client.get("/api/notifications?unread_only=true", headers=admin_headers).json()
    assert any(
        item.get("related_request_id") == request_id and "en curso" in item.get("message", "").lower()
        for item in admin_notifications
    )

    completed = client.post(
        f"/api/sampling-requests/{request_id}/sampler-complete",
        headers=sampler_headers,
        json=_execution_start_payload(),
    )
    assert completed.status_code == 200
    assert completed.json()["status"] == "completed"
