import pages from '../data/learning-search.json' with { type: 'json' };
import supplementalPages from '../data/public-search-pages.json' with { type: 'json' };

import selection from './catalog-selection.json' with { type: 'json' };

const collections = {
  pmp: 'PMP',
  engineer: '정보관리기술사',
  certificate: '정보처리기사',
};

export function publicSearchCatalog() {
  const publicPages = new Map([...pages, ...Object.values(supplementalPages)].map(page => [page.path, page]));
  const selected = new Set();
  const curated = Object.entries(selection).map(([path, { kind, terms }]) => {
    const page = publicPages.get(path);
    if (!page || !/^\/(?:learn\/[a-z0-9/-]+|glossary)$/.test(path) || selected.has(path)) {
      throw new Error('Review the public search target: ' + path);
    }
    selected.add(path);
    const collection = /^\/learn\/(pmp|engineer|certificate)\/[a-z0-9-]+$/.exec(path)?.[1];
    return { path, title: page.title, kind, terms,
      ...(!page.article && page.description ? { description: page.description } : {}),
      ...(collection ? { collection: collections[collection] } : {}) };
  });

  // Use published page titles only. Body copy and unpublished content never enter this directory.
  const titles = new Set(curated.map(entry => entry.title));
  const details = pages.flatMap(page => {
    const subject = /^\/learn\/(pmp|engineer|certificate)\/[a-z0-9-]+$/.exec(page.path)?.[1];
    if (!subject || !page.article || selected.has(page.path) || titles.has(page.title)) return [];
    titles.add(page.title);
    return [{ path: page.path, title: page.title, kind: 'reading', collection: collections[subject] }];
  });
  return [...curated, ...details];
}
