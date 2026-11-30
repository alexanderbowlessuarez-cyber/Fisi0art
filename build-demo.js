// Regenerates public/demo-config.js from config.json (used when the site is opened without the server).
const fs = require('fs');
const cfg = fs.readFileSync(__dirname + '/config.json', 'utf8');
JSON.parse(cfg);
fs.writeFileSync(__dirname + '/public/demo-config.js', '// Copy of config.json used only when the page is opened without server.js (demo mode).\n// Regenerate after editing config.json:  node build-demo.js\nwindow.FISIOART_CONFIG = ' + cfg.trim() + ';\n');
console.log('demo-config.js updated');
