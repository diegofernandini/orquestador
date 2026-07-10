import unittest
from src.signal_processing import signal_to_complex, extract_metrics

class TestSignalProcessing(unittest.TestCase):
    def test_signal_conversion(self):
        complex_signals = signal_to_complex([1, -2])
        self.assertEqual(complex_signals[0].real, 1.0)
        self.assertEqual(complex_signals[1].imag, -2.0)

    def test_metric_extraction(self):
        metrics = extract_metrics(signal_to_complex([1, -2]))
        self.assertIn('mean', metrics.keys())
        self.assertIn('std_dev', metrics.keys())

