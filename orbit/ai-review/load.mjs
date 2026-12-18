import { build } from 'esbuild';
const app = await build({
  absWorkingDir: new URL('./', import.meta.url).pathname,
  entryPoints: ['src/replay-entry.js'],
  platform: 'node', bundle: true, format: 'esm', target: 'node22', write: false,
});
export const orbit = await import('data:text/javascript;base64,' + Buffer.from(app.outputFiles[0].contents).toString('base64'));
