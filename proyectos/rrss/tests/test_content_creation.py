import unittest

class TestContentCreation(unittest.TestCase):
    def test_create_post_with_text_only(self):
        post_id = create_post("Hello, world!")
        self.assertIsNotNone(post_id)

    def test_create_post_with_media(self):
        media_file_path = "path/to/media/file"
        post_id = create_post("Check this out!", media=media_file_path)
        self.assertIsNotNone(post_id)
