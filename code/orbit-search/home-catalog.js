import { readFile, readdir } from 'node:fs/promises';
import origins from '../site-origins.json' with { type: 'json' };
import { excerptFor, questionEntry, staticHomeCatalog } from './live-home-catalog.js';

const questionsFile = new URL('../../cs/questions.md', import.meta.url);
const explanations = new URL('../../cs/explanations/', import.meta.url);

export async function homeQuestionCatalog() {
  // Only titles and destinations in the published index may point to CS explanations.
  const published = await readFile(questionsFile, 'utf8');
  const allowedOrigins = new Set(Object.values(origins));
  const readouts = await readdir(explanations, { recursive: true, withFileTypes: true });
  const excerpts = new Map(await Promise.all(readouts.filter(file =>
    file.isFile() && /^\d+-.+\.md$/u.test(file.name),
  ).map(async file => {
    const source = await readFile(file.parentPath + '/' + file.name, 'utf8');
    const [heading, , paragraph] = source.trim().split(/\r?\n\r?\n/u, 3);
    const title = heading.replace(/^# /u, '');
    return [title, excerptFor(title, source, paragraph)];
  })));
  const questions = [...published.matchAll(/^- \[([^\n]+?)\]\((https:\/\/[^\s]+?\/q\/[a-f0-9-]{36})\)/gmu)]
    .flatMap(([, title, href]) => {
      const url = new URL(href);
      if (!allowedOrigins.has(url.origin)) return [];
      return questionEntry(url.pathname, title, excerpts.get(title));
    });

  return [...staticHomeCatalog(), ...new Map(questions.map(entry => [entry.path, entry])).values()];
}
