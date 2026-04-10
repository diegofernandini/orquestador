from flask import Flask, request, jsonify
from task_decomposition.decomposer import Decomposer

app = Flask(__name__)

@app.route('/decompose', methods=['POST'])
def decompose_task():
    data = request.json
    task_id = data.get('task_id')
    decomposer = Decomposer(task_hierarchy="task_hierarchy.json")
    sub_tasks = decomposer.decompose(task_id)
    return jsonify(sub_tasks)

if __name__ == "__main__":
    app.run(debug=True)
