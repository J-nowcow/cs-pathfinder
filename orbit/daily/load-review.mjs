import {build} from 'esbuild';
import {fileURLToPath} from 'node:url';
const bundle = await build({
  absWorkingDir: fileURLToPath(new URL('./', import.meta.url)),
  entryPoints: ['src/review-model.js'],
  platform: 'node', bundle: true, format: 'esm', target: 'node22', write: false,
});
export const review = await import('data:text/javascript;base64,' + Buffer.from(bundle.outputFiles[0].contents).toString('base64'));

