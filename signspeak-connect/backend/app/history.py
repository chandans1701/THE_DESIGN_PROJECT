"""Translation history stored in a local SQLite file (text only, never camera frames)."""
import os
import sqlite3
import threading
from datetime import datetime, timezone
from pathlib import Path

DB_PATH = Path(os.getenv("HISTORY_DB") or Path(__file__).resolve().parent.parent / "data" / "history.db")


class History:
    def __init__(self, path=DB_PATH):
        self.path = str(path)
        if self.path != ":memory:":
            Path(self.path).parent.mkdir(parents=True, exist_ok=True)
        self._lock = threading.Lock()
        self._db = sqlite3.connect(self.path, check_same_thread=False)
        self._db.row_factory = sqlite3.Row
        self._db.execute("""CREATE TABLE IF NOT EXISTS history (
            id INTEGER PRIMARY KEY AUTOINCREMENT, created_at TEXT NOT NULL,
            signs TEXT NOT NULL, english TEXT NOT NULL, kannada TEXT NOT NULL, language TEXT NOT NULL)""")
        self._db.commit()

    def add(self, signs, english, kannada, language):
        now = datetime.now(timezone.utc).isoformat()
        with self._lock:
            cur = self._db.execute(
                "INSERT INTO history (created_at, signs, english, kannada, language) VALUES (?,?,?,?,?)",
                (now, " ".join(signs), english, kannada, language))
            self._db.commit()
            return self.get(cur.lastrowid)

    def get(self, item_id):
        row = self._db.execute("SELECT * FROM history WHERE id=?", (item_id,)).fetchone()
        return self._row(row) if row else None

    def list(self, limit=100):
        rows = self._db.execute("SELECT * FROM history ORDER BY id DESC LIMIT ?", (limit,)).fetchall()
        return [self._row(r) for r in rows]

    def delete(self, item_id):
        with self._lock:
            cur = self._db.execute("DELETE FROM history WHERE id=?", (item_id,))
            self._db.commit()
            return cur.rowcount > 0

    def clear(self):
        with self._lock:
            self._db.execute("DELETE FROM history")
            self._db.commit()

    @staticmethod
    def _row(r):
        return {"id": r["id"], "created_at": r["created_at"], "signs": r["signs"].split() if r["signs"] else [],
                "english": r["english"], "kannada": r["kannada"], "language": r["language"]}
