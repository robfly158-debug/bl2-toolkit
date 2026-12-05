// electron-builder can't reliably reach files outside its project directory via
// the "files" glob config, so copy the shared web/ folder in here first and
// package/load that local copy instead of referencing "../web" directly.
const fs = require('fs');
const path = require('path');

const src = path.join(__dirname, '..', 'web');
const dst = path.join(__dirname, 'web');

function copyDir(from, to) {
  fs.mkdirSync(to, { recursive: true });
  for (const entry of fs.readdirSync(from, { withFileTypes: true })) {
    const s = path.join(from, entry.name);
    const d = path.join(to, entry.name);
    if (entry.isDirectory()) copyDir(s, d);
    else fs.copyFileSync(s, d);
  }
}

fs.rmSync(dst, { recursive: true, force: true });
copyDir(src, dst);
console.log('Copied', src, '->', dst);
