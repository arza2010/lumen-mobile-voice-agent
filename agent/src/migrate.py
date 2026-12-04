"""Create the tables in Neon. Run: uv run python src/migrate.py
Reads DATABASE_URL from agent/.env.local. Safe to run again."""
from pathlib import Path

import psycopg

from db import database_url

SCHEMA = Path(__file__).resolve().parents[2] / "db" / "schema.sql"


def main() -> None:
    with psycopg.connect(database_url(), autocommit=True) as conn:
        conn.execute(SCHEMA.read_text())
        rows = conn.execute(
            "SELECT table_name FROM information_schema.tables"
            " WHERE table_schema = 'public' ORDER BY table_name"
        ).fetchall()
    print("Tables now in the database:")
    for (name,) in rows:
        print(" -", name)


if __name__ == "__main__":
    main()
