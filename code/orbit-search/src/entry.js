import { start } from './app.js';

start(() => import('./catalog.js').then(module => module.default));
