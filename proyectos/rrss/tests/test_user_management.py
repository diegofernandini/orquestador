import unittest
from src.user_management import UserManagement

class TestUserManagement(unittest.TestCase):
    def setUp(self):
        self.manager = UserManagement()

    def test_update_profile(self):
        profile_data = {'name': 'John Doe', 'bio': 'Developer'}
        result = self.manager.update_profile(1234567890, profile_data)
        self.assertTrue(result)

    def test_manage_credentials(self):
        credentials = {'username': 'johndoe', 'password': 'securepass'}
        result = self.manager.manage_credentials('Facebook', credentials)
        self.assertTrue(result)
