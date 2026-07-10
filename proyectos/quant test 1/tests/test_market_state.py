import unittest
from src.market_state import MarketState

class TestMarketState(unittest.TestCase):
    def test_update(self):
        market = MarketState()
        self.assertEqual(market.state_vector, [])
        market.update([0.5], [0.3], ['regime'])
        self.assertNotEqual(market.state_vector, [])

