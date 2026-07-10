from sklearn.manifold import TSNE

def geometric_embedding(data):
    model = TSNE(n_components=2)
    return model.fit_transform(data)

