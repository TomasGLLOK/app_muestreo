import argparse
import os
import sqlite3
import unicodedata
from uuid import uuid4

from openpyxl import load_workbook


DB_PATH = os.getenv("APP_DB_PATH", "backend/agro.db")


def normalize_header(value: str) -> str:
    text = unicodedata.normalize("NFKD", str(value or "")).encode("ascii", "ignore").decode("ascii")
    return text.strip().lower().replace(" ", "_")


def normalize_name(value: str) -> str:
    text = unicodedata.normalize("NFKD", str(value or "")).encode("ascii", "ignore").decode("ascii")
    return text.strip().lower()


def get_conn(db_path: str) -> sqlite3.Connection:
    conn = sqlite3.connect(db_path)
    conn.row_factory = sqlite3.Row
    conn.execute("PRAGMA foreign_keys = ON")
    return conn


def ensure_link_tables(conn: sqlite3.Connection) -> None:
    conn.executescript(
        """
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
        """
    )
    conn.commit()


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
    if not ({"codigo_sag", "csg"} & available):
        raise ValueError("Falta columna requerida: codigo_sag (o csg)")

    required = {"especie", "variedad"}
    missing = sorted(required - available)
    if missing:
        raise ValueError(f"Faltan columnas requeridas: {', '.join(missing)}")


def load_species_map(conn: sqlite3.Connection, organization_id: str) -> dict[str, str]:
    rows = conn.execute(
        "SELECT id, name FROM species WHERE organization_id = ?",
        (organization_id,),
    ).fetchall()
    return {normalize_name(row["name"]): row["id"] for row in rows}


def load_varieties_map(conn: sqlite3.Connection, organization_id: str) -> dict[tuple[str, str], str]:
    rows = conn.execute(
        "SELECT id, species_id, name FROM varieties WHERE organization_id = ?",
        (organization_id,),
    ).fetchall()
    return {(row["species_id"], normalize_name(row["name"])): row["id"] for row in rows}


def upsert_species(
    conn: sqlite3.Connection,
    species_map: dict[str, str],
    organization_id: str,
    species_name: str,
) -> str:
    key = normalize_name(species_name)
    found = species_map.get(key)
    if found:
        return found

    species_id = f"sp-{uuid4().hex[:8]}"
    conn.execute(
        "INSERT INTO species (id, name, organization_id) VALUES (?, ?, ?)",
        (species_id, species_name.strip(), organization_id),
    )
    species_map[key] = species_id
    return species_id


def upsert_variety(
    conn: sqlite3.Connection,
    varieties_map: dict[tuple[str, str], str],
    organization_id: str,
    species_id: str,
    variety_name: str,
) -> str:
    key = (species_id, normalize_name(variety_name))
    found = varieties_map.get(key)
    if found:
        return found

    variety_id = f"var-{uuid4().hex[:8]}"
    conn.execute(
        "INSERT INTO varieties (id, species_id, name, organization_id) VALUES (?, ?, ?, ?)",
        (variety_id, species_id, variety_name.strip(), organization_id),
    )
    varieties_map[key] = variety_id
    return variety_id


def import_rows(conn: sqlite3.Connection, organization_id: str, rows: list[dict]) -> dict[str, int]:
    org = conn.execute("SELECT id FROM organizations WHERE id = ?", (organization_id,)).fetchone()
    if org is None:
        raise ValueError(f"No existe organization_id='{organization_id}'")

    species_map = load_species_map(conn, organization_id)
    varieties_map = load_varieties_map(conn, organization_id)

    created_species = 0
    created_varieties = 0
    linked_orchard_species = 0
    linked_orchard_varieties = 0
    skipped_without_orchard = 0

    for source in rows:
        csg = str(source.get("codigo_sag") or source.get("csg") or "").strip()
        species_name = str(source.get("especie", "")).strip()
        variety_name = str(source.get("variedad", "")).strip()

        if not csg or not species_name or not variety_name:
            continue

        orchard = conn.execute(
            "SELECT id FROM orchards WHERE organization_id = ? AND csg_code = ? LIMIT 1",
            (organization_id, csg),
        ).fetchone()
        if orchard is None:
            skipped_without_orchard += 1
            continue

        species_key = normalize_name(species_name)
        had_species = species_key in species_map
        species_id = upsert_species(conn, species_map, organization_id, species_name)
        if not had_species:
            created_species += 1

        variety_key = (species_id, normalize_name(variety_name))
        had_variety = variety_key in varieties_map
        variety_id = upsert_variety(conn, varieties_map, organization_id, species_id, variety_name)
        if not had_variety:
            created_varieties += 1

        before_species = conn.total_changes
        conn.execute(
            """
            INSERT OR IGNORE INTO orchard_species (id, orchard_id, species_id, organization_id)
            VALUES (?, ?, ?, ?)
            """,
            (f"os-{uuid4().hex[:10]}", orchard["id"], species_id, organization_id),
        )
        if conn.total_changes > before_species:
            linked_orchard_species += 1

        before_variety = conn.total_changes
        conn.execute(
            """
            INSERT OR IGNORE INTO orchard_varieties (id, orchard_id, species_id, variety_id, organization_id)
            VALUES (?, ?, ?, ?, ?)
            """,
            (f"ov-{uuid4().hex[:10]}", orchard["id"], species_id, variety_id, organization_id),
        )
        if conn.total_changes > before_variety:
            linked_orchard_varieties += 1

    conn.commit()
    return {
        "created_species": created_species,
        "created_varieties": created_varieties,
        "linked_orchard_species": linked_orchard_species,
        "linked_orchard_varieties": linked_orchard_varieties,
        "skipped_without_orchard": skipped_without_orchard,
    }


def main() -> None:
    parser = argparse.ArgumentParser(
        description="Importa especies y variedades por huerto (código SAG/CSG) en AgroSampling (SQLite)."
    )
    parser.add_argument("--file", required=True, help="Ruta del archivo Excel (.xlsx)")
    parser.add_argument("--organization-id", required=True, help="ID de organización destino (ej. org-1)")
    parser.add_argument("--sheet", default=None, help="Nombre de la hoja (opcional)")
    parser.add_argument("--db-path", default=DB_PATH, help=f"Ruta de base de datos SQLite (default: {DB_PATH})")
    args = parser.parse_args()

    conn = get_conn(args.db_path)
    ensure_link_tables(conn)
    rows = load_rows_from_excel(args.file, args.sheet)
    validate_required_columns(rows)
    stats = import_rows(conn, args.organization_id, rows)

    print("Importación completada")
    print(f"- Especies creadas: {stats['created_species']}")
    print(f"- Variedades creadas: {stats['created_varieties']}")
    print(f"- Relaciones huerto-especie creadas: {stats['linked_orchard_species']}")
    print(f"- Relaciones huerto-variedad creadas: {stats['linked_orchard_varieties']}")
    print(f"- Filas omitidas (huerto no encontrado por código): {stats['skipped_without_orchard']}")


if __name__ == "__main__":
    main()
