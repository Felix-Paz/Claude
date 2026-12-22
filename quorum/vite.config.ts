import { createHash } from 'node:crypto';
import { readdirSync, readFileSync } from 'node:fs';
import { defineConfig, type Plugin } from 'vite';
import preact from '@preact/preset-vite';

/** Writes the offline worker with this build's own file list, so an update replaces everything at once. */
const offline = (): Plugin => ({
  name: 'quorum-offline', apply: 'build',
  generateBundle(_, bundle) {
    const still = readdirSync('public', { recursive: true, withFileTypes: true }).filter((f) => f.isFile() && /\.(woff2|svg|png|webmanifest)$/.test(f.name)).map((f) => `${f.parentPath.replace(/^public\/?/, '')}/${f.name}`.replace(/^\//, ''));
    const files = ['./', ...Object.keys(bundle).filter((f) => !f.endsWith('.html') && !f.endsWith('.map')), ...still], source = readFileSync('src/sw.js', 'utf8');
    const stamp = createHash('sha256').update(source).update(files.join()).update(readFileSync('index.html')).digest('hex').slice(0, 10);
    this.emitFile({ type: 'asset', fileName: 'sw.js', source: source.replace('__FILES__', JSON.stringify(files)).replace('__STAMP__', stamp) });
  },
});

export default defineConfig({ base: './', plugins: [preact(), offline()], build: { target: 'es2022', chunkSizeWarningLimit: 900 }, server: { port: 5180 } });
