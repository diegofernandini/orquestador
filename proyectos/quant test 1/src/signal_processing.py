import numpy as np

def signal_to_complex(signal):
    return [complex(x) for x in signal]

def extract_metrics(complex_signal):
    metrics = {
        'mean': np.mean(complex_signal),
        'std_dev': np.std(complex_signal)
    }
    return metrics

