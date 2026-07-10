import unittest
from src.regime_detection import regime_classification

class TestRegimeDetection(unittest.TestCase):
    def test_classification(self):
        data = [[-2, -1], [1, 2]]
        regimes = regime_classification(data)
        self.assertIsNotNone(regimes)

