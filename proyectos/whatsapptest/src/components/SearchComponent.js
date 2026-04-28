import React, { useState } from 'react';

const SearchComponent = () => {
  const [query, setQuery] = useState('');

  const handleSubmit = (event) => {
    event.preventDefault();
    // Lógica de búsqueda
  };

  return (
    <form onSubmit={handleSubmit} className="max-w-md mx-auto p-4 bg-white shadow-lg rounded">
      <h2 className="text-xl font-bold mb-4">Search Component</h2>
      <div className="mb-6">
        <label htmlFor="search" className="block text-sm font-medium text-gray-700">Enter search query:</label>
        <input type="text" id="search" value={query} onChange={(e) => setQuery(e.target.value)} required className="mt-1 block w-full py-2 px-3 border border-gray-300 rounded-md shadow-sm focus:outline-none focus:border-blue-500"/>
      </div>
      <button type="submit" className="w-full bg-blue-500 hover:bg-blue-700 text-white font-bold py-2 px-4 rounded">Search</button>
    </form>
  );
};

export default SearchComponent;
