from hmmlearn import hmm

def regime_classification(data):
    model = hmm.GaussianHMM(n_components=3)
    model.fit(data)
    regimes = model.predict(data)
    return regimes

