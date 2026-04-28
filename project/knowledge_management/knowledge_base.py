"""
knowledge_base.py
Almacena y organiza la información compartida por los agentes.
Persiste en knowledge_db.json dentro del mismo directorio.
"""
import json
import os
from datetime import datetime

DB_PATH = os.path.join(os.path.dirname(__file__), "knowledge_db.json")


def _load():
    if not os.path.exists(DB_PATH):
        return []
    with open(DB_PATH, "r", encoding="utf-8") as f:
        return json.load(f)


def _save(entries):
    with open(DB_PATH, "w", encoding="utf-8") as f:
        json.dump(entries, f, ensure_ascii=False, indent=2)


class KnowledgeBase:
    def __init__(self):
        self.entries = _load()

    def add_entry(self, entry: str, agent: str = "system"):
        record = {"ts": datetime.utcnow().isoformat(), "agent": agent, "content": entry}
        self.entries.append(record)
        _save(self.entries)
        return record

    def get_entries(self):
        return self.entries

    def clear(self):
        self.entries = []
        _save(self.entries)
