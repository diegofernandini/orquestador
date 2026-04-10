import json

class Decomposer:
    def __init__(self, task_hierarchy):
        self.task_hierarchy = task_hierarchy

    def decompose(self, task_id):
        task = self._get_task(task_id)
        if not task['sub_tasks']:
            return [task]
        else:
            sub_tasks = []
            for sub_task_id in task['sub_tasks']:
                sub_tasks.extend(self.decompose(sub_task_id))
            return sub_tasks

    def _get_task(self, task_id):
        with open('task_hierarchy.json', 'r') as file:
            tasks = json.load(file)
        return next((t for t in tasks if t['id'] == task_id), None)

# Example usage
if __name__ == "__main__":
    decomposer = Decomposer(task_hierarchy="task_hierarchy.json")
    sub_tasks = decomposer.decompose('root_task')
    print(sub_tasks)
