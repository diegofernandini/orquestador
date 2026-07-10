import React from 'react';

const OpenFolderButton = () => {
  const openFolderDialog = () => {
    window.dialog.showOpenDialog({ properties: ['openDirectory'] }).then(result => {
      if (!result.canceled && result.filePaths.length > 0) {
        console.log('Selected folder:', result.filePaths[0]);
        // Aquí puedes agregar la lógica para manejar el directorio seleccionado.
      }
    });
  };

  return (
    <button onClick={openFolderDialog}>Abrir Carpeta</button>
  );
};

export default OpenFolderButton;
