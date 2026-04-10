import json

class ReportGenerator:
    def generate_report(self, task_plan):
        report = self._generate_html(task_plan)
        with open('task_plan.html', 'w') as file:
            file.write(report)

    def _generate_html(self, task_plan):
        html = "<html><head><title>Task Plan</title></head><body>"
        html += "<h1>Task Plan</h1>"
        html += self._generate_task_list(task_plan)
        html += "</body></html>"
        return html

    def _generate_task_list(self, task_plan):
        html = "<ul>"
        for task in task_plan:
            html += f"<li>{task['name']} - {task['status']}</li>"
            if 'sub_tasks' in task:
                html += self._generate_task_list(task['sub_tasks'])
        html += "</ul>"
        return html

# Example usage
if __name__ == "__main__":
    report_generator = ReportGenerator()
    task_plan = [
        {
            "id": "root_task",
            "name": "Root Task",
            "status": "Completed"
        },
        {
            "id": "sub_task_1",
            "name": "Sub Task 1",
            "status": "Pending"
        }
    ]
    report_generator.generate_report(task_plan)
