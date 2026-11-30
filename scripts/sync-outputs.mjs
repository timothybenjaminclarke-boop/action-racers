import { copyFileSync, writeFileSync } from 'node:fs';
import { resolve } from 'node:path';

const root = process.cwd();
const builtHtml = resolve(root, 'dist/index.html');
const rootIndex = resolve(root, 'index.html');
const legacyRedirect = resolve(root, 'action-racers.html');

// Copy the single-file bundle to root index.html for GitHub Pages and offline play
copyFileSync(builtHtml, rootIndex);

// Keep action-racers.html as a tiny redirect so local shortcuts/bookmarks never break or drift
const redirectHtml = `<!DOCTYPE html>
<html lang="en">
<head>
  <meta charset="UTF-8" />
  <meta name="viewport" content="width=device-width, initial-scale=1.0" />
  <title>Action Racers — Launching...</title>
  <script>window.location.replace('./index.html' + window.location.search + window.location.hash);</script>
  <noscript><meta http-equiv="refresh" content="0; url=./index.html" /></noscript>
  <style>
    body { margin: 0; min-height: 100vh; display: grid; place-items: center; background: #0d1117; color: #fff4d6; font-family: system-ui, sans-serif; }
    a { color: #00e5ff; font-weight: 700; }
  </style>
</head>
<body>
  <p>Launching Action Racers… <a href="./index.html">Click here if not redirected</a>.</p>
</body>
</html>
`;
writeFileSync(legacyRedirect, redirectHtml, 'utf8');
console.log('Synced dist/index.html -> index.html and wrote redirect stub -> action-racers.html');
