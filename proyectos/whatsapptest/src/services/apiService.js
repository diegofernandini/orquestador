const apiService = {
  fetchData(url) {
    // Lógica para hacer llamadas AJAX a la API RESTful del backend.
    fetch(url)
      .then(response => response.json())
      .catch(error => console.error('Error:', error));
  }
}

export default apiService;
