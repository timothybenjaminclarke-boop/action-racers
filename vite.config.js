import { defineConfig } from 'vite';
import { viteSingleFile } from 'vite-plugin-singlefile';

/**
 * Strips PeerJS's embedded 5.9 KB package.json metadata blob (contributors, scripts, devDeps)
 * down to just `{ version }` so third-party contributor emails and unused JSON aren't shipped.
 */
function stripPeerJsPkg() {
  return {
    name: 'strip-peerjs-pkg',
    transform(code, id) {
      if (!id.includes('peerjs') || !id.endsWith('bundler.mjs')) return null;
      const replaced = code.replace(
        /JSON\.parse\('(\{"name":"peerjs","version":"([^"]+)"[\s\S]*?\})'\)/,
        '({version:"$2"})'
      );
      return replaced !== code ? { code: replaced, map: null } : null;
    },
  };
}

/**
 * Minifies HTML shell comments and inter-tag whitespace in the final single-file output.
 */
function minifyHtmlShell() {
  return {
    name: 'minify-html-shell',
    enforce: 'pre',
    transformIndexHtml: {
      order: 'pre',
      handler(html) {
        return html
          .replace(/<!--[\s\S]*?-->/g, '')
          .replace(/>\s*\n\s*</g, '><');
      },
    },
  };
}

export default defineConfig({
  root: 'src',
  base: './',
  plugins: [stripPeerJsPkg(), viteSingleFile(), minifyHtmlShell()],
  esbuild: {
    legalComments: 'none',
  },
  build: {
    outDir: '../dist',
    emptyOutDir: true,
    target: 'es2022',
    assetsInlineLimit: 100000000,
    cssCodeSplit: false,
    minify: 'esbuild',
  },
  test: {
    root: '.',
    include: ['tests/**/*.test.js'],
  },
});
