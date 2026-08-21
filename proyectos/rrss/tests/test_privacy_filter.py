import unittest
from src.privacy_filter import PrivacyFilter

class TestPrivacyFilter(unittest.TestCase):
    def setUp(self):
        self.filter = PrivacyFilter()

    def test_apply_filters(self):
        post_data = {'text': 'Hello, world!', 'media': ['image.jpg']}
        filters = [{'type': 'remove_hashtags'}, {'type': 'blur_faces'}]
        filtered_post = self.filter.apply_filters(post_data, filters)
        self.assertIsNotNone(filtered_post)
