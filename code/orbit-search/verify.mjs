import assert from 'node:assert/strict';
import { mkdir } from 'node:fs/promises';
import { resolve } from 'node:path';
import { pathToFileURL } from 'node:url';
import { topics, questionPath } from './src/app.js';
import { notes } from './src/notes.js';

const [base, canonical, playwrightPath, screenshotDir] = process.argv.slice(2);
const { webkit } = await import(pathToFileURL(resolve(playwrightPath)).href);
const browser = await webkit.launch();
const routes = Object.entries(topics).flatMap(([topic, item]) =>
  item.questions.map((question) => ({
    topic, ...question, path: '/' + questionPath(topic, question.id), note: notes[topic][question.id],
  })),
);
const response = (path, options) => fetch(base + path, options);
const statuses = {};
const external = new Set();

try {
  const robots = await response('/robots.txt');
  assert.equal(robots.status, 200);
  assert.match(robots.headers.get('content-type'), /text\/plain/);
  const rules = await robots.text();
  assert.match(rules, /User-agent: Googlebot\nUser-agent: Bingbot\nUser-agent: Yeti\nUser-agent: OAI-SearchBot\nAllow: \//);
  assert.match(rules, /User-agent: __usage_ai-training\nUser-agent: \*\nDisallow: \//);
  assert.match(rules, /Sitemap:/);
  const sitemap = await response('/sitemap.xml');
  assert.equal(sitemap.status, 200);
  assert.match(sitemap.headers.get('content-type'), /xml/);
  const locs = [...(await sitemap.text()).matchAll(/<loc>([^<]+)<\/loc>/g)].map((m) => m[1]);
  assert.deepEqual(locs, ['/', ...routes.map((route) => route.path)].map((path) => canonical + path));
  for (const route of ['/', '/missing/orbit/', '/private/', '/assets/share.jpg']) {
    statuses[route] = (await response(route)).status;
  }
  assert.deepEqual(Object.values(statuses), [200, 404, 200, 200]);
  assert.match((await response('/assets/share.jpg')).headers.get('content-type'), /image\/jpeg/);
  const alias = await response('/learn/git/intro/index.html?src=test', { redirect: 'manual' });
  assert.equal(alias.status, 308);
  assert.equal(alias.headers.get('location'), '/learn/git/intro/?src=test');

  const staticContext = await browser.newContext({ javaScriptEnabled: false });
  const plain = await staticContext.newPage();
  await plain.goto(base);
  assert.equal(await plain.locator('h1').count(), 1);
  const links = await plain.locator('.question-index a').evaluateAll((anchors) => anchors.map((link) => link.getAttribute('href')));
  assert.deepEqual(links, routes.map((route) => route.path));
  assert.equal(await plain.getByRole('searchbox').count(), 0);
  const errors = [];
  const desktop = await browser.newContext({ viewport: { width: 1400, height: 950 } });
  await desktop.route('**/*', (request) => {
    if (request.request().url().startsWith(base + '/')) return request.continue();
    external.add(request.request().url());
    return request.abort();
  });
  const page = await desktop.newPage();
  page.on('pageerror', (error) => errors.push(error.message));

  for (const route of routes) {
    assert.equal((await plain.goto(base + route.path)).status(), 200);
    assert.equal(await plain.locator('h1').innerText(), route.text);
    assert.equal(await plain.locator('.direct-answer').innerText(), route.note.answer.join(''));
    const source = route.note.url ?? topics[route.topic].url;
    assert.equal(await plain.locator('.source-row a').getAttribute('href'), source);
    assert.equal(await plain.locator('link[rel=canonical]').getAttribute('href'), canonical + route.path);
    assert.equal(await plain.locator('meta[property="og:image"]').getAttribute('content'), canonical + '/assets/share.jpg');
    assert.equal(await plain.locator('meta[property="og:url"]').getAttribute('content'), canonical + route.path);
    const schema = JSON.parse(await plain.locator('script[type="application/ld+json"]').textContent());
    assert.equal(schema.mainEntity.name, route.text);
    assert.equal(schema.mainEntity.acceptedAnswer.text, await plain.locator('.direct-answer').innerText());
    assert.equal(schema.citation, source);
    assert.equal(await plain.getByRole('button', { name: '내 별에 담기' }).count(), 0);
    assert.ok(links.includes(await plain.locator('.related-link').getAttribute('href')));

    await page.goto(base + route.path);
    await page.locator('body.ready').waitFor();
    assert.equal(await page.locator('h1').innerText(), await plain.locator('h1').innerText());
    assert.equal(await page.locator('.answer-notes').innerText(), await plain.locator('.answer-notes').innerText());
    assert.equal(await page.locator('.direct-answer').innerText(), await plain.locator('.direct-answer').innerText());
    assert.equal(await page.locator('link[rel=canonical]').getAttribute('href'), canonical + route.path);
  }

  await page.goto(base + '/#learn/git/intro');
  await page.waitForURL(base + '/learn/git/intro/');
  await page.locator('body.ready').waitFor();
  await page.getByRole('button', { name: 'feature에 커밋' }).focus();
  await page.keyboard.press('Enter');
  assert.equal(await page.locator('.branch-table dd').last().innerText(), 'C2');
  await page.getByRole('button', { name: '이전 조건 복원' }).click();
  assert.equal(await page.locator('.branch-table dd').last().innerText(), 'C1');
  await page.getByRole('button', { name: 'feature에 커밋' }).click();
  await page.getByRole('button', { name: '내 별에 담기' }).click();
  await page.getByRole('link', { name: /내 별자리에서 보기/ }).click();
  assert.equal(new URL(page.url()).pathname, '/private/');
  assert.match(await page.locator('meta[name=robots]').getAttribute('content'), /noindex/);
  await page.getByRole('link', { name: routes.find((route) => route.path === '/learn/git/intro/').text }).click();
  await page.reload();
  assert.equal(await page.locator('.branch-table dd').last().innerText(), 'C2');
  assert.equal(await page.locator('link[rel=canonical]').count(), 0);
  await page.goto(base + '/#learn/git/intro/saved');
  await page.waitForURL(base + '/private/#learn/git/intro/saved');
  await page.locator('.branch-table').waitFor();
  assert.equal(await page.locator('.branch-table dd').last().innerText(), 'C2');
  await page.goto(base + '/#stars/git');
  await page.waitForURL(base + '/private/#stars/git');
  assert.equal(await page.getByRole('link', { name: 'Git 브랜치는 어떻게 나뉘어?' }).count(), 1);
  await page.goto(base + '/#map/cache');
  await page.getByRole('link', { name: '원본이 바뀌었는데 왜 옛 값이 보여?' }).waitFor();
  const anonymousPrivate = await (await response('/private/')).text();
  assert.doesNotMatch(anonymousPrivate, /C2|orbit\.observe\.stars|저장한 질문/);

  await page.goto(base + '/learn/rag/intro/');
  await page.getByRole('button', { name: '수정 후' }).click();
  assert.match(await page.locator('.result-value').innerText(), /npm run dev/);
  await page.getByRole('button', { name: '검색 자료 갱신' }).click();
  assert.match(await page.locator('.result-value').innerText(), /pnpm dev/);
  await page.goto(base + '/learn/cache/expiry/');
  const request = () => page.getByRole('button', { name: '요청 보내기' }).click();
  await request();
  await page.getByRole('button', { name: '원본을 50MB로 바꾸기' }).click();
  await request();
  assert.match(await page.locator('.result-sheet').innerText(), /10MB/);
  await page.getByRole('button', { name: '유효기간 만료' }).click();
  await request();
  assert.match(await page.locator('.result-sheet').innerText(), /50MB/);

  await page.goto(base);
  await page.locator('body.ready').waitFor();
  assert.deepEqual(await page.locator('.question-index a').evaluateAll((anchors) => anchors.map((link) => link.getAttribute('href'))), links);
  const search = page.getByRole('searchbox');
  await search.fill('git 브랜치');
  await search.press('Enter');
  await page.waitForURL(base + '/learn/git/intro/');
  await page.getByRole('link', { name: 'feature에서 커밋하면 main도 움직여?' }).click();
  await page.waitForURL(base + '/learn/git/main/');
  await page.goBack();
  assert.equal(new URL(page.url()).pathname, '/learn/git/intro/');
  await page.reload();
  assert.equal(await page.locator('h1').innerText(), 'Git 브랜치는 어떻게 나뉘어?');
  assert.deepEqual(errors, []);
  assert.deepEqual([...external], []);

  if (screenshotDir) {
    await mkdir(screenshotDir, { recursive: true });
    await page.screenshot({ path: resolve(screenshotDir, 'orbit-git-desktop.png'), fullPage: true });
    await page.goto(base);
    await page.screenshot({ path: resolve(screenshotDir, 'orbit-home-desktop.png'), fullPage: true });
  }
  const mobile = await browser.newContext({ viewport: { width: 390, height: 844 }, isMobile: true, hasTouch: true });
  const phone = await mobile.newPage();
  await phone.goto(base);
  await phone.getByRole('link', { name: '원본이 바뀌었는데 왜 옛 값이 보여?' }).tap();
  await phone.getByRole('button', { name: '요청 보내기' }).tap();
  assert.equal(await phone.locator('.result-sheet mark').innerText(), '10MB');
  assert.ok(await phone.evaluate(() => document.documentElement.scrollWidth <= innerWidth));
  if (screenshotDir) await phone.screenshot({ path: resolve(screenshotDir, 'orbit-cache-mobile.png'), fullPage: true });
  console.log(JSON.stringify({ pages: locs.length, accessibleQuestionLinks: links.length, statuses, externalRequests: [...external], errors }));
} finally {
  await browser.close();
}
