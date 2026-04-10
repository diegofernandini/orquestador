from flask import Flask, request, jsonify
from viability_analysis.analyzer import Analyzer

app = Flask(__name__)

@app.route('/analyze', methods=['POST'])
def analyze_task():
    data = request.json
    task = data.get('task')
    analyzer = Analyzer(resource_tracker="resource_tracker.json")
    is_viable = analyzer.is_viable(task)
    return jsonify({'is_viable': is_viable})

if __name__ == "__main__":
    app.run(debug=True)
