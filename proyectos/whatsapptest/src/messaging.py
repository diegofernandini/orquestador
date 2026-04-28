from .database import Database

db = Database()

def send_message(sender_id, receiver_id, content):
    db.save_message(sender_id, receiver_id, content)

def receive_messages(user_id):
    messages = [msg for msg in db.messages if msg['receiver_id'] == user_id]
    return sorted(messages, key=lambda x: x['timestamp'])
