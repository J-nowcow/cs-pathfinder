import { cp, mkdir, readdir, rm, writeFile } from 'node:fs/promises';
import { join, resolve } from 'node:path';
import { parseArgs } from 'node:util';
import { gzipSync } from 'node:zlib';
import { pageTitle, questionPath, siteName, staticBody, topics } from './src/app.js';
import navigation from '../site-navigation.json' with { type: 'json' };
import origins from '../site-origins.json' with { type: 'json' };
import publicRoutes from './routes.json' with { type: 'json' };
import { notes } from './src/notes.js';
import { publicSearchCatalog } from './catalog.js';
import { homeQuestionCatalog } from './home-catalog.js';

const { values } = parseArgs({
  options: { out: { type: 'string' }, 'canonical-origin': { type: 'string' }, index: { type: 'boolean' }, service: { type: 'boolean' } },
});
const service = Boolean(values.service);
if (service && (values.out || values.index || values['canonical-origin'])) {
  throw new Error('Use --service without standalone output or index options.');
}
if (!service && !values.out) throw new Error('Pass --out to an empty output directory.');
const output = service ? resolve(import.meta.dirname, '../public/orbit') : resolve(values.out);
const root = service ? '/orbit/' : '/';
const canonicalOrigin = service
  ? process.env.VERCEL_ENV === 'production' ? origins.publicOrigin : null
  : values['canonical-origin'];
const origin = canonicalOrigin ? new URL(canonicalOrigin) : null;
if (origin && (origin.protocol !== 'https:' || origin.origin + '/' !== origin.href)) {
  throw new Error('Use an HTTPS origin without a path, credentials, query or fragment.');
}
if (!service && Boolean(origin) !== Boolean(values.index)) {
  throw new Error('Set --index and --canonical-origin together for the selected public host.');
}
if (service) await rm(output, { recursive: true, force: true });
await mkdir(output, { recursive: true });
if ((await readdir(output)).length) throw new Error('Output directory must be empty.');

const homeDescription = service ? '궁금한 기술을 검색해 별타래의 실험, 공개 수업과 연습 자료를 찾아보세요.'
  : 'RAG, HTTP 캐시, Git 브랜치의 예시 질문 6개를 읽고 로그인 없이 실험 3개를 해 보세요.';
const escape = (value) => String(value).replace(/[&<>"']/g, (symbol) =>
  ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' })[symbol]);
const safeJson = (object) => JSON.stringify(object).replaceAll('<', '\\u003c');
const app = (html) => '<div id="app">' + html + '</div><div class="announcer" id="announcement" role="status" aria-live="polite"></div>';
const skip = '<a class="skip" href="#content">본문으로 건너뛰기</a>';
function desktopHeader(active) {
  const { explore, practice } = navigation.desktop;
  const current = id => id === active ? ' aria-current="location"' : '';
  const links = practice.links.map(({ href, label, secondary }) =>
    (secondary ? '<li data-secondary="true">' : '<li>') + '<a href="' + escape(href) + '">' + escape(label) + '</a></li>',
  ).join('');
  return '<nav class="ss-desktop-nav" aria-label="' + escape(navigation.label) + '">' +
    '<a class="ss-explore" data-desktop-section="explore" href="' + escape(explore.href) + '"' +
    current(explore.id) + '>' + escape(explore.label) + '</a>' +
    '<details class="ss-disclosure"><summary data-desktop-section="practice"' + current(practice.id) +
    '>' + escape(practice.label) + '</summary><div class="ss-flyout"><ul class="ss-menu-links">' +
    links + '</ul></div></details></nav>';
}
function serviceHeader(active) {
  if (!service) return '';
  return '<header class="ss-header"><div class="ss-header-inner"><a class="ss-brand" href="/" aria-label="' +
    escape(navigation.home) + '"><span class="ss-brand-mark" aria-hidden="true">✦</span>' +
    escape(navigation.brand) + '</a><nav class="ss-nav ss-mobile-nav" aria-label="' + escape(navigation.label) + '">' +
    navigation.links.map(({ id, href, label }) =>
      '<a href="' + escape(href) + '" data-section="' + escape(id) + '"' +
      (id === active ? ' aria-current="location"' : '') + '>' + escape(label) + '</a>',
    ).join('') + '</nav>' + desktopHeader(active === 'records' ? 'practice' : 'explore') +
    '<div class="ss-tools"><a class="ss-search" href="' + escape(navigation.search.href) +
    '" aria-label="' + escape(navigation.search.label) + '"><span aria-hidden="true"></span></a><button data-js data-site-theme type="button" class="ss-theme-button" aria-label="' +
    escape(navigation.theme) + '" title="' + escape(navigation.theme) + '" aria-pressed="false"></button></div></div></header>';
}
const image = origin && new URL(root + 'assets/share.jpg', origin).href;

function htmlPage({ title, description, url, body, schema, interactive = true, article = false }) {
  return `<!doctype html>
<html lang="ko">
<head>
<meta charset="utf-8">
<meta name="viewport" content="width=device-width,initial-scale=1">
<meta http-equiv="Content-Security-Policy" content="default-src 'none'; script-src 'self'; style-src 'self'; img-src 'self'; font-src 'self'; base-uri 'none'; form-action 'none'">
<meta name="referrer" content="no-referrer">
<title>${escape(title)}</title>
${description ? `<meta name="description" content="${escape(description)}">` : ''}
${url ? `<link rel="canonical" href="${escape(url)}">
<meta property="og:url" content="${escape(url)}">
<meta property="og:type" content="${article ? 'article' : 'website'}">
<meta property="og:locale" content="ko_KR">
<meta property="og:site_name" content="${siteName}">
<meta property="og:title" content="${escape(title)}">
<meta property="og:description" content="${escape(description)}">
<meta property="og:image" content="${escape(image)}">
<meta property="og:image:width" content="1200">
<meta property="og:image:height" content="630">
<meta property="og:image:alt" content="밤하늘을 나는 별타래의 루프">
<meta name="twitter:card" content="summary_large_image">
<meta name="twitter:title" content="${escape(title)}">
<meta name="twitter:description" content="${escape(description)}">
<meta name="twitter:image" content="${escape(image)}">
<meta name="twitter:image:alt" content="밤하늘을 나는 별타래의 루프">`
  : '<meta name="robots" content="noindex, nofollow">'}
<link rel="icon" type="image/webp" href="${root}assets/icon-tail.webp">
<link rel="stylesheet" href="${root}style.css">
${service ? '<meta name="theme-color" content="#f4f6fb"><script src="/site-theme.js"></script><script src="/site-navigation.js" defer></script><link rel="stylesheet" href="/site-shell.css">' : ''}
${schema ? `<script type="application/ld+json">${safeJson(schema)}</script>` : ''}
</head>
<body>
${body}
${interactive ? `<script type="module" src="${root}entry.js"></script>` : ''}
</body>
</html>
`;
}

const absolute = (path) => origin && new URL(path, origin).href;
const pagePath = (relative = '') => service ? (root + relative).replace(/\/$/, '') : root + relative;
const website = {
  '@type': 'WebSite',
  ...(origin ? { '@id': absolute(service ? '/#website' : pagePath() + '#website'), url: absolute(pagePath()) } : {}),
  name: service ? '별타래' : siteName,
  alternateName: 'StarSkein',
  description: homeDescription,
  inLanguage: 'ko',
};
const urlList = [pagePath()];
await writeFile(join(output, 'index.html'), htmlPage({
  title: siteName, description: homeDescription, url: absolute(pagePath()),
  schema: service && origin
    ? { '@context': 'https://schema.org', '@type': 'CollectionPage', '@id': absolute(pagePath()),
      url: absolute(pagePath()), name: siteName, description: homeDescription, inLanguage: 'ko',
      isPartOf: { '@id': website['@id'] } }
    : { '@context': 'https://schema.org', ...website },
  body: skip + serviceHeader('experiment') + app(staticBody(root)),
}));

for (const [topicId, topic] of Object.entries(topics)) {
  for (const question of topic.questions) {
    const note = notes[topicId][question.id];
    const relative = questionPath(topicId, question.id);
    const url = absolute(pagePath(relative));
    const description = note.answer.join('');
    const schema = {
      '@context': 'https://schema.org',
      '@type': 'WebPage',
      ...(url ? { '@id': url, url, isPartOf: { '@id': website['@id'] } } : {}),
      name: question.text,
      description,
      inLanguage: 'ko',
      citation: note.url ?? topic.url,
      mainEntity: {
        '@type': 'Question',
        name: question.text,
        acceptedAnswer: { '@type': 'Answer', text: description },
      },
    };
    const folder = join(output, relative);
    await mkdir(folder, { recursive: true });
    await writeFile(join(folder, 'index.html'), htmlPage({
      title: pageTitle(question.text), description, url, schema, article: true,
      body: skip + serviceHeader('experiment') + app(staticBody(root, topicId, question.id)),
    }));
    urlList.push(pagePath(relative));
  }
}

if (service && (urlList.length !== publicRoutes.length || urlList.some((url) => !publicRoutes.includes(url)))) {
  throw new Error('Orbit pages and service routes are out of sync.');
}

await mkdir(join(output, 'private'));
await writeFile(join(output, 'private', 'index.html'), htmlPage({
  title: pageTitle('내 별자리'),
  body: skip + serviceHeader('records') + app(`<main class="answer-main"><h1 id="content">내 별자리</h1><p>이 브라우저에 저장한 실험 조건을 보려면 JavaScript를 켜 주세요.</p><a href="${pagePath()}">홈으로</a></main>`),
}));
if (!service) {
  await writeFile(join(output, '404.html'), htmlPage({
    title: pageTitle('페이지를 찾을 수 없어요'), interactive: false,
    body: '<main class="answer-main"><h1>페이지를 찾을 수 없어요</h1><a href="/">예시 질문으로 돌아가기</a></main>',
  }));

  const searchBots = ['Googlebot', 'Bingbot', 'Yeti', 'OAI-SearchBot'];
  const searchRules = searchBots.map((bot) => 'User-agent: ' + bot).join('\n') + '\nAllow: /\n';
  const blocked = 'User-agent: __usage_ai-training\nUser-agent: *\nDisallow: /\n';
  await writeFile(join(output, 'robots.txt'), origin
    ? searchRules + '\n' + blocked + '\nSitemap: ' + absolute('/sitemap.xml') + '\n'
    : blocked);
  if (origin) {
    const locs = urlList.map((path) => '<url><loc>' + escape(absolute(path)) + '</loc></url>');
    await writeFile(join(output, 'sitemap.xml'),
      '<?xml version="1.0" encoding="UTF-8"?>\n<urlset xmlns="http://www.sitemaps.org/schemas/sitemap/0.9">\n'
        + locs.join('\n') + '\n</urlset>\n');
  }
}

await cp(new URL('./assets/', import.meta.url), join(output, 'assets'), { recursive: true });
await cp(new URL('./LICENSE.txt', import.meta.url), join(output, 'LICENSE.txt'));
for (const name of ['app.js', 'entry.js', 'model.js', 'notes.js', 'review.js', 'search.js', 'style.css']) {
  await cp(new URL('./src/' + name, import.meta.url), join(output, name));
}

const catalog = service ? publicSearchCatalog() : [];
const searchModule = 'export default ' + safeJson(catalog) + ';\n';
if (gzipSync(searchModule).byteLength > 8_192) throw new Error('Keep the compressed public search catalog under 8 KiB.');
await writeFile(join(output, 'catalog.js'), searchModule);

if (service) {
  await writeFile(join(output, 'home-question-catalog.json'), safeJson(await homeQuestionCatalog()));
}
