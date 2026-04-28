class Database:
    def __init__(self):
        self.users = {}
        self.messages = []

    def add_user(self, user_id, username):
        if user_id not in self.users:
            self.users[user_id] = {'username': username}

    def get_user_by_id(self, user_id):
        return self.users.get(user_id)

    def save_message(self, sender_id, receiver_id, content):
        message = {
            'sender_id': sender_id,
            'receiver_id': receiver_id,
            'content': content,
            'timestamp': datetime.utcnow()
        }
        self.messages.append(message)
