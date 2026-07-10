import unittest
from src.geometric_embedding import geometric_embedding

class TestGeometricEmbedding(unittest.TestCase):
    def test_embedding(self):
        data = [[0, 0], [1, 1]]
        embedded_data = geometric_embedding(data)
        self.assertIsNotNone(embedded_data)

