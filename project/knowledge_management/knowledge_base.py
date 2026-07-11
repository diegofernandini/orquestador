"""
knowledge_base.py
Almacena y organiza la información compartida por los agentes.
Persiste en knowledge_db.json dentro del mismo directorio.
"""
import json
import os
from datetime import datetime

DB_PATH = os.path.join(os.path.dirname(__file__), "knowledge_db.json")
POC_KNOWLEDGE_PATH = os.path.abspath(os.path.join(os.path.dirname(__file__), "..", "..", "PoC Knowledge System"))


def _load_folder_entries():
    entries = []
    if not os.path.exists(POC_KNOWLEDGE_PATH):
        return entries

    for root, _, files in os.walk(POC_KNOWLEDGE_PATH):
        if any(part.startswith(".") for part in root.split(os.sep)):
            continue
        for name in files:
            if not name.lower().endswith((".md", ".txt")):
                continue
            file_path = os.path.join(root, name)
            try:
                with open(file_path, "r", encoding="utf-8") as f:
                    content = f.read().strip()
                if not content:
                    continue
                title = os.path.relpath(file_path, POC_KNOWLEDGE_PATH).replace(os.sep, "/")
                entries.append({
                    "type": "organizational",
                    "title": title,
                    "content": content,
                    "tags": ["poc-knowledge-system"],
                    "projectName": None,
                    "source": "PoC Knowledge System",
                    "createdAt": datetime.utcfromtimestamp(os.path.getmtime(file_path)).isoformat(),
                })
            except Exception:
                continue
    return entries


def _load():
    folder_entries = _load_folder_entries()
    if not os.path.exists(DB_PATH):
        return folder_entries
    with open(DB_PATH, "r", encoding="utf-8") as f:
        try:
            db_entries = json.load(f)
            if not isinstance(db_entries, list):
                db_entries = []
        except Exception:
            db_entries = []
    return db_entries + folder_entries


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
