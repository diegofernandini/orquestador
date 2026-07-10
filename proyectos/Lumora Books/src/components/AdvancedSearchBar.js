import React from 'react';

const AdvancedSearchBar = () => {
  return (
    <div className="advanced-search-bar">
      <input type="text" placeholder="Buscar por título, autor o ISBN..." />
      <select>
        <option value="">Categoría</option>
        {/* Opciones adicionales */}
      </select>
      <button>Buscar</button>
    </div>
  );
};

export default AdvancedSearchBar;
