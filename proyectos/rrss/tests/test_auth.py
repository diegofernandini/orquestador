import unittest
from src.auth import Auth

class TestAuth(unittest.TestCase):
    def test_register_user(self):
        auth = Auth()
        result = auth.register_user('test@example.com', 'password123')
        self.assertTrue(result)

    def test_login_user(self):
        auth = Auth()
        result = auth.login_user('test@example.com', 'password123')
        self.assertTrue(result)
