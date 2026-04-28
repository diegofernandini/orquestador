from abc import ABC, abstractmethod

class Strategy(ABC):
    @abstractmethod
    def execute(self, data):
        pass

class SearchFilterSortService:
    _strategy = None
    
    def set_strategy(self, strategy: Strategy):
        self._strategy = strategy
        
    def perform_operation(self, data):
        if self._strategy is not None:
            return self._strategy.execute(data)
        else:
            raise ValueError('Strategy not defined')
