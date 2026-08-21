import unittest

class TestContentEditing(unittest.TestCase):
    def test_edit_text(self):
        result = edit_text(1234567890, "New text")
        self.assertTrue(result)

    def test_add_media_to_post(self):
        media_file_path = "path/to/new/media/file"
        result = add_media_to_post(1234567890, media_file_path)
        self.assertTrue(result)
