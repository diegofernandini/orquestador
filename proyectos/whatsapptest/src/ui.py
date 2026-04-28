from .authentication import generate_token, verify_token

def login(username):
    user_id = hash(username)  # Simplified example of generating unique ID based on username
    token = generate_token(user_id)
    return {'token': token}

def logout(token):
    if not verify_token(token):
        return True
    else:
        return False
