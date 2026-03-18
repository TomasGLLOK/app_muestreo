import argparse
import os
import sqlite3
import unicodedata
from uuid import uuid4

from openpyxl import load_workbook

from backend.chile_regions import infer_chile_region_from_coords


DB_PATH = os.getenv("APP_DB_PATH", "backend/agro.db")


def normalize_header(value: str) -> str:
    text = unicodedata.normalize("NFKD", str(value or "")).encode("ascii", "ignore").decode("ascii")
    text = text.strip().lower().replace(" ", "_")
    return text


def normalize_status(value: str) -> str:
    text = normalize_header(value)
    if text in {"activo", "active", "1", "si", "yes"}:
        return "active"
    if text in {"inactivo", "inactive", "0", "no"}:
        return "inactive"
    return "active"


def as_float(value, field_name: str) -> float:
    if value is None or str(value).strip() == "":
        raise ValueError(f"El campo '{field_name}' es obligatorio")
    try:
        return float(value)
    except ValueError as exc:
        raise ValueError(f"El campo '{field_name}' debe ser numérico: {value}") from exc


def get_conn(db_path: str) -> sqlite3.Connection:
    conn = sqlite3.connect(db_path)
    conn.row_factory = sqlite3.Row
    conn.execute("PRAGMA foreign_keys = ON")
    return conn


def table_has_column(conn: sqlite3.Connection, table_name: str, column_name: str) -> bool:
    rows = conn.execute(f"PRAGMA table_info({table_name})").fetchall()
    return any(row["name"] == column_name for row in rows)


def ensure_column(conn: sqlite3.Connection, table_name: str, column_name: str, column_sql: str) -> None:
    if not table_has_column(conn, table_name, column_name):
        conn.execute(f"ALTER TABLE {table_name} ADD COLUMN {column_name} {column_sql}")


def load_rows_from_excel(file_path: str, sheet_name: str | None) -> list[dict]:
    workbook = load_workbook(filename=file_path, data_only=True)
    ws = workbook[sheet_name] if sheet_name else workbook.active

    rows = list(ws.iter_rows(values_only=True))
    if not rows:
        return []

    headers = [normalize_header(col) for col in rows[0]]
    records: list[dict] = []
    for raw in rows[1:]:
        if raw is None or all(value is None or str(value).strip() == "" for value in raw):
            continue
        item = {headers[idx]: raw[idx] for idx in range(min(len(headers), len(raw)))}
        records.append(item)
    return records


def validate_required_columns(rows: list[dict]) -> None:
    if not rows:
        raise ValueError("El archivo Excel no tiene filas de datos")

    available = set(rows[0].keys())

    # Accept either "csg" or "codigo_sag" from source files.
    if not ({"csg", "codigo_sag"} & available):
        raise ValueError("Falta columna requerida: csg (o codigo_sag)")

    required = {"estado", "razon_social", "predio", "direccion_limpia", "latitud", "longitud"}
    missing = sorted(required - available)
    if missing:
        raise ValueError(f"Faltan columnas requeridas: {', '.join(missing)}")


def upsert_data(conn: sqlite3.Connection, organization_id: str, rows: list[dict]) -> tuple[int, int, int]:
    ensure_column(conn, "orchards", "region", "TEXT")
    ensure_column(conn, "orchards", "country", "TEXT")

    org = conn.execute("SELECT id FROM organizations WHERE id = ?", (organization_id,)).fetchone()
    if org is None:
        raise ValueError(f"No existe organization_id='{organization_id}'")

    producers_by_name: dict[str, str] = {}
    existing = conn.execute(
        "SELECT id, COALESCE(NULLIF(legal_name, ''), name) AS label FROM producers WHERE organization_id = ?",
        (organization_id,),
    ).fetchall()
    for row in existing:
        producers_by_name[str(row["label"]).strip().lower()] = row["id"]

    inserted_producers = 0
    inserted_orchards = 0
    updated_orchards = 0

    for source in rows:
        csg = str(source.get("csg") or source.get("codigo_sag") or "").strip()
        legal_name = str(source.get("razon_social", "")).strip()
        orchard_name = str(source.get("predio", "")).strip()
        clean_address = str(source.get("direccion_limpia", "")).strip()
        status = normalize_status(str(source.get("estado", "")))
        latitude = as_float(source.get("latitud"), "latitud")
        longitude = as_float(source.get("longitud"), "longitud")
        region = infer_chile_region_from_coords(latitude, longitude) or ""
        country = "Chile" if region else ""

        if not csg or not legal_name or not orchard_name:
            raise ValueError("Cada fila requiere csg, razon_social y predio con valor")

        key = legal_name.lower()
        producer_id = producers_by_name.get(key)
        if producer_id is None:
            producer_id = f"prod-{uuid4().hex[:8]}"
            conn.execute(
                """
                INSERT INTO producers (id, name, legal_name, organization_id)
                VALUES (?, ?, ?, ?)
                """,
                (producer_id, legal_name, legal_name, organization_id),
            )
            producers_by_name[key] = producer_id
            inserted_producers += 1

        existing_orchard = conn.execute(
            """
            SELECT id FROM orchards
            WHERE organization_id = ? AND csg_code = ?
            LIMIT 1
            """,
            (organization_id, csg),
        ).fetchone()

        if existing_orchard:
            conn.execute(
                """
                UPDATE orchards
                SET producer_id = ?, name = ?, status = ?, clean_address = ?, latitude = ?, longitude = ?, region = ?, country = ?
                WHERE id = ?
                """,
                (
                    producer_id,
                    orchard_name,
                    status,
                    clean_address,
                    latitude,
                    longitude,
                    region,
                    country,
                    existing_orchard["id"],
                ),
            )
            updated_orchards += 1
        else:
            conn.execute(
                """
                INSERT INTO orchards (
                    id, producer_id, name, csg_code, zone, latitude, longitude,
                    clean_address, status, owner_name, crop_type, region, country, organization_id
                ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)
                """,
                (
                    f"orch-{uuid4().hex[:8]}",
                    producer_id,
                    orchard_name,
                    csg,
                    "Sin zona",
                    latitude,
                    longitude,
                    clean_address,
                    status,
                    None,
                    None,
                    region,
                    country,
                    organization_id,
                ),
            )
            inserted_orchards += 1

    conn.commit()
    return inserted_producers, inserted_orchards, updated_orchards


def main() -> None:
    parser = argparse.ArgumentParser(description="Importa productores/predios desde Excel a AgroSampling (SQLite).")
    parser.add_argument("--file", required=True, help="Ruta del archivo Excel (.xlsx)")
    parser.add_argument("--organization-id", required=True, help="ID de organización destino (ej. org-1)")
    parser.add_argument("--sheet", default=None, help="Nombre de la hoja (opcional)")
    parser.add_argument("--db-path", default=DB_PATH, help=f"Ruta de base de datos SQLite (default: {DB_PATH})")
    args = parser.parse_args()

    conn = get_conn(args.db_path)
    rows = load_rows_from_excel(args.file, args.sheet)
    validate_required_columns(rows)
    inserted_producers, inserted_orchards, updated_orchards = upsert_data(conn, args.organization_id, rows)

    print("Importación completada")
    print(f"- Productores creados: {inserted_producers}")
    print(f"- Predios creados: {inserted_orchards}")
    print(f"- Predios actualizados: {updated_orchards}")


if __name__ == "__main__":
    main()
