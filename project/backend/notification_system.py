"""
notification_system.py
Envía notificaciones al usuario sobre cambios en la bóveda de conocimiento.
Se integra con el SSE del servidor Express vía un archivo de cola compartido.
"""
import json
import os
from datetime import datetime

QUEUE_PATH = os.path.join(os.path.dirname(__file__), "notification_queue.json")


def _load_queue():
    if not os.path.exists(QUEUE_PATH):
        return []
    with open(QUEUE_PATH, "r", encoding="utf-8") as f:
        return json.load(f)


def _save_queue(queue):
    with open(QUEUE_PATH, "w", encoding="utf-8") as f:
        json.dump(queue, f, ensure_ascii=False, indent=2)


class NotificationSystem:
    def __init__(self, knowledge_base=None):
        self.knowledge_base = knowledge_base

    def notify_user(self, message: str, level: str = "info"):
        """Encola una notificación para que el SSE del backend la emita al frontend."""
        queue = _load_queue()
        notification = {
            "ts": datetime.utcnow().isoformat(),
            "level": level,   # info | success | warning | error
            "message": message,
        }
        queue.append(notification)
        _save_queue(queue)
        print(f"[Notification:{level}] {message}")
        return notification

    def flush(self):
        """Devuelve y limpia la cola de notificaciones pendientes."""
        queue = _load_queue()
        _save_queue([])
        return queue
