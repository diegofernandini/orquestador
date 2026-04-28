"""
agent_interface.py
Interfaz para que los agentes envíen mensajes, pensamientos y resultados
a la bóveda de conocimiento y notifiquen al usuario.
"""
import sys
import os

sys.path.insert(0, os.path.join(os.path.dirname(__file__), ".."))

from knowledge_management.knowledge_base import KnowledgeBase
from backend.notification_system import NotificationSystem


class AgentInterface:
    def __init__(self):
        self.knowledge_base = KnowledgeBase()
        self.notifier = NotificationSystem(self.knowledge_base)

    def send_message(self, message: str, agent: str = "agent"):
        """Persiste un mensaje en la bóveda y notifica al usuario."""
        record = self.knowledge_base.add_entry(message, agent=agent)
        self.notifier.notify_user(f"[{agent}] {message}", level="info")
        return record

    def send_thoughts_and_results(self, thoughts: str, results: str, agent: str = "agent"):
        """Persiste pensamientos + resultados como una entrada estructurada."""
        content = f"Thoughts: {thoughts} | Results: {results}"
        return self.send_message(content, agent=agent)
