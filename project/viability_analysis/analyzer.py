import json

class Analyzer:
    def __init__(self, resource_tracker):
        self.resource_tracker = resource_tracker

    def is_viable(self, task):
        return self._check_resources(task) and self._check_complexity(task)

    def _check_resources(self, task):
        with open('resource_tracker.json', 'r') as file:
            resources = json.load(file)
        required_resources = task.get('resources', {})
        for resource, amount in required_resources.items():
            if resources.get(resource, 0) < amount:
                return False
        return True

    def _check_complexity(self, task):
        complexity = task.get('complexity', 1)
        max_allowed_complexity = self.resource_tracker.get('max_complexity', float('inf'))
        return complexity <= max_allowed_complexity

# Example usage
if __name__ == "__main__":
    analyzer = Analyzer(resource_tracker="resource_tracker.json")
    task = {
        "id": "sub_task_1",
        "name": "Sub Task 1",
        "resources": {"cpu": 2, "memory": 4},
        "complexity": 3
    }
    print(analyzer.is_viable(task))
