const express = require('express');
const https = require('https');
const fs = require('fs');
const path = require('path');

const app = express();
const port = 8443;

// Ruta estática para servir contenido del directorio public/
app.use(express.static(path.join(__dirname, '../public')));

// Redireccionar la ruta raíz a la aplicación principal
app.get('/', (req, res) => {
    res.redirect('/index.html');
});

// HTTPS configuration using certificate and key files
const options = {
    cert: fs.readFileSync(path.join(__dirname, '../certificados/certificate.crt')),
    key: fs.readFileSync(path.join(__dirname, '../certificados/key.pem'))
};

https.createServer(options, app).listen(port, () => {
    console.log(`Servidor HTTPS en https://localhost:${port}`);
});
