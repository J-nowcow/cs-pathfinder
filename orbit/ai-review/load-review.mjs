import {build} from 'esbuild';
const bundle = await build({
  absWorkingDir: new URL('./', import.meta.url).pathname,
  entryPoints: ['src/review-model.js'],
  platform: 'node', bundle: true, format: 'esm', target: 'node22', write: false,
});
export const review = await import('data:text/javascript;base64,' + Buffer.from(bundle.outputFiles[0].contents).toString('base64'));

