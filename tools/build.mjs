// tools/build.mjs — src/ → www/ (what is packed inside the app)
// Bundles src -> www (what Capacitor ships inside the app). Run: npm run build
import { build } from 'esbuild';
import { cpSync, mkdirSync, rmSync, readFileSync, readdirSync } from 'node:fs';

const pkg = JSON.parse(readFileSync(new URL('../package.json', import.meta.url), 'utf8'));
const version = process.env.KIF_VERSION || pkg.version;
rmSync('www', { recursive: true, force: true });
mkdirSync('www/fonts', { recursive: true });
await build({
  entryPoints: ['src/main.js'], outfile: 'www/app.js', bundle: true, minify: true, format: 'iife',
  target: ['es2017', 'chrome61', 'safari12'], define: { __APP_VERSION__: JSON.stringify(version), __KIF_SMS__: process.env.KIF_SMS === '1' ? 'true' : 'false', __KIF_STORE__: process.env.KIF_STORE === '1' ? 'true' : 'false', __KIF_BUILD__: String(parseInt(process.env.KIF_BUILD || '0', 10) || 0), __KIF_SUPPORT_DEMO__: process.env.KIF_SUPPORT_DEMO === '1' ? 'true' : 'false' }, logLevel: 'info'
});
await build({ entryPoints: ['src/app.css'], outfile: 'www/app.css', minify: true, target: ['chrome61', 'safari12'], logLevel: 'info' });
cpSync('src/index.html', 'www/index.html');
for (const f of readdirSync('src').filter(n => n.endsWith('.png'))) cpSync('src/' + f, 'www/' + f);
for (const f of ['Regular', 'SemiBold', 'Bold']) cpSync(`node_modules/vazirmatn/fonts/webfonts/Vazirmatn-${f}.woff2`, `www/fonts/Vazirmatn-${f}.woff2`);
console.log('built www, version', version);
