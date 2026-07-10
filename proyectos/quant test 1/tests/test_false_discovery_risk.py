import unittest
from src.false_discovery_risk import detect_overfitting, check_instability

class TestFalseDiscoveryRisk(unittest.TestCase):
    def test_detect_overfitting(self):
        data = [[-2], [-1]]
        model = None  # Placeholder for actual trained model object
        overfitted = detect_overfitting(data, model)
        # Add assertions based on expected behavior of overfitting detection logic

    def test_check_instability(self):
        signals = [0.5, -0.3]
        unstable = check_instability(signals)
        # Add assertions based on expected behavior of instability checking logic

