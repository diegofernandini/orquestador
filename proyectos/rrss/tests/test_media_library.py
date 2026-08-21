import unittest

class TestMediaLibrary(unittest.TestCase):
    def test_add_media(self):
        media_file_path = "path/to/media/file"
        result = add_media(media_file_path)
        self.assertIsNotNone(result)

    def test_remove_media(self):
        media_id = 1234567890
        result = remove_media(media_id)
        self.assertTrue(result)
