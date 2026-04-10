import json

class KnowledgeBase:
    def __init__(self, knowledge_db):
        self.knowledge_db = knowledge_db

    def add_knowledge(self, task_id, new_knowledge):
        with open('knowledge_db.json', 'r') as file:
            knowledge = json.load(file)
        if task_id not in knowledge:
            knowledge[task_id] = []
        knowledge[task_id].append(new_knowledge)
        with open('knowledge_db.json', 'w') as file:
            json.dump(knowledge, file, indent=4)

    def get_knowledge(self, task_id):
        with open('knowledge_db.json', 'r') as file:
            knowledge = json.load(file)
        return knowledge.get(task_id, [])

# Example usage
if __name__ == "__main__":
    knowledge_base = KnowledgeBase(knowledge_db="knowledge_db.json")
    knowledge_base.add_knowledge('sub_task_1', {'type': 'machine learning', 'techniques': ['SVM', 'Random Forest']})
    print(knowledge_base.get_knowledge('sub_task_1'))
