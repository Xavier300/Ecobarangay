import { cp, mkdir, readdir, rm, writeFile } from 'node:fs/promises';
import { resolve, relative, sep } from 'node:path';

const root = resolve(import.meta.dirname, '..');
const output = resolve(root, 'dist/pages');
if (relative(root, output) !== ['dist', 'pages'].join(sep)) throw new Error('Unexpected Pages output path');
await rm(output, { recursive: true, force: true });
await cp(resolve(root, 'dist/client'), output, { recursive: true });
const assets = await readdir(output, { recursive: true, withFileTypes: true });
const paths = assets.filter(entry => entry.isFile()).map(entry => '/' + relative(output, resolve(entry.parentPath, entry.name)).split(sep).join('/'));
const server = resolve(output, '_worker.js/server');
await mkdir(server, { recursive: true });
await cp(resolve(root, 'dist/server'), server, {
  recursive: true,
  filter: source => !['.dev.vars', 'wrangler.json', '.vite'].includes(source.split(sep).at(-1)),
});
await writeFile(resolve(output, '_worker.js/index.js'), `import app from './server/index.js';
const assets = new Set(${JSON.stringify(paths)});
export default {
  async fetch(request, env, ctx) {
    const url = new URL(request.url);
    if (assets.has(url.pathname + '.html')) {
      url.pathname += '.html';
      return Response.redirect(url.href, 302);
    }
    if (assets.has(url.pathname)) {
      // Pages canonicalizes HTML asset URLs; fetch the content internally so
      // existing .html portal guards and authentication callbacks stay intact.
      if (url.pathname.endsWith('.html')) url.pathname = url.pathname.slice(0, -5);
      return env.ASSETS.fetch(new Request(url, request));
    }
    return app.fetch(request, env, ctx);
  }
};
`);
await writeFile(resolve(output, '_routes.json'), JSON.stringify({ version: 1, include: ['/*'], exclude: [] }, null, 2));
await writeFile(resolve(root, 'dist/wrangler.jsonc'), JSON.stringify({
  name: 'ecobarangay-web', pages_build_output_dir: './pages', compatibility_date: '2026-10-09', compatibility_flags: ['nodejs_compat'],
}, null, 2));
// The Vite plugin generates a Workers redirect; Pages uses its own config.
await rm(resolve(root, '.wrangler/deploy/config.json'), { force: true });
await writeFile(resolve(output, '.assetsignore'), '_worker.js\nwrangler.jsonc\n.wrangler\n');
console.log(`Pages build prepared: ${paths.length} public assets and the existing SSR server.`);
