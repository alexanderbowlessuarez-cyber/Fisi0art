// Entrada de la API en Vercel: todas las rutas /api/* llegan aquí (ver vercel.json).
const { handle } = require('../server.js');

module.exports = (req, res) => handle(req, res);
