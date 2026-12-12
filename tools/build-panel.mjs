// tools/build-panel.mjs — builds panel/index.html (one self-contained file). Run: npm run panel
import { build } from 'esbuild';
import { readFileSync, writeFileSync } from 'node:fs';
const r = await build({
  entryPoints: ['panel/panel.js'], bundle: true, minify: true, write: false, outdir: 'panel/out', format: 'iife',
  target: ['es2019', 'chrome80', 'safari13'], loader: { '.woff2': 'dataurl' },
  define: { __APP_VERSION__: '"panel"', __KIF_SUPPORT_DEMO__: process.env.KIF_SUPPORT_DEMO === '1' ? 'true' : 'false', __KIF_SMS__: 'false', __KIF_STORE__: 'false', __KIF_BUILD__: '0' },
  logLevel: 'warning'
});
let js = '', css = '';
for (const f of r.outputFiles) { if (f.path.endsWith('.js')) js = f.text; if (f.path.endsWith('.css')) css = f.text; }
const html = readFileSync('panel/panel.html', 'utf8').replace('/*CSS*/', () => css).replace('/*JS*/', () => js.replace(/<\/script/gi, '<\\/script'));
writeFileSync(process.env.PANEL_OUT || 'panel/index.html', html);
console.log('panel built:', Math.round(html.length / 1024), 'KB');
