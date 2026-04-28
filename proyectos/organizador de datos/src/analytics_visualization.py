import matplotlib.pyplot as plt

class AnalyticsVisualization:
    
    @staticmethod
    def plot_data(data):
        # Plot data using matplotlib or any other visualization library
        plt.plot(data)
        plt.show()
        
    @staticmethod
    def generate_statistics(data):
        # Generate statistical analysis of provided data
        mean = sum(data) / len(data)
        variance = sum((x - mean)**2 for x in data) / (len(data)-1)
        return {"mean": mean, "variance": variance}
