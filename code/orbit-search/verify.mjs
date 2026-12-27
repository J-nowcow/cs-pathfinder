import assert from 'node:assert/strict';
import { mkdir } from 'node:fs/promises';
import { resolve } from 'node:path';
import { pathToFileURL } from 'node:url';
import { topics, questionPath } from './src/app.js';
import { notes } from './src/notes.js';

const [base, canonical, playwrightPath, screenshotDir] = process.argv.slice(2);
const playwright = await import(pathToFileURL(resolve(playwrightPath)).href);
const engine = process.env.ORBIT_VERIFY_ENGINE ?? 'webkit';
assert.ok(['chromium', 'webkit'].includes(engine), 'Choose chromium or webkit');
const browser = await playwright[engine].launch(engine === 'chromium' && process.env.CHROMIUM_EXECUTABLE
  ? { executablePath: process.env.CHROMIUM_EXECUTABLE } : {});
const origin = new URL(base).origin;
assert.equal(base, origin, 'Standalone build must be served at the origin root');
const routes = Object.entries(topics).flatMap(([topic, item]) =>
  item.questions.map((question) => ({
    topic, ...question, path: '/' + questionPath(topic, question.id), note: notes[topic][question.id],
  })),
);
const response = (path, options) => fetch(base + path, options);
const statuses = {};
const external = new Set();
const badResponses = new Set();
assert.equal(routes.length, 6, 'The standalone edition has six public questions');
const expectedPaths = routes.map((route) => route.path);
const namePattern = (text) => new RegExp(text.replace(/[.*+?^${}()|[\]\\]/g, '\\$&'));
const questionMenu = (page) => page.getByRole('region', { name: '바로 해보는 실험' }).getByRole('list');

async function watch(context) {
  await context.route('**/*', (route) => {
    const url = route.request().url();
    if (new URL(url).origin === origin) return route.continue();
    external.add(url);
    return route.abort();
  });
  context.on('response', (reply) => {
    if (reply.status() >= 400) badResponses.add(reply.url() + ' ' + reply.status());
  });
}

async function verifyMenu(page) {
  const menu = questionMenu(page);
  const links = menu.getByRole('link');
  assert.equal(await links.count(), 6, 'The visible menu must offer six links');
  assert.equal(await menu.locator('a').count(), 6, 'The menu must not contain hidden or broken copies');
  const paths = await links.evaluateAll(anchors => anchors.map(link => link.getAttribute('href')));
  assert.deepEqual(paths, expectedPaths);
  return paths;
}

async function openQuestion(page, route, touch = false) {
  await page.goto(base);
  const link = questionMenu(page).getByRole('link', { name: namePattern(route.text) });
  assert.equal(await link.getAttribute('href'), route.path);
  if (touch) await link.tap();
  else await link.click();
  await page.waitForURL(base + route.path);
  assert.equal(await page.getByRole('heading', { level: 1 }).innerText(), route.text);
  assert.equal(await page.getByRole('heading', { name: '어떻게 작동하나요?' }).count(), 1);
}

async function openRelated(page, route, touch = false) {
  const related = routes.find(entry => entry.topic === route.topic && entry.id !== route.id);
  assert.ok(related, 'Every question must have a follow-up');
  const followUp = page.locator('.related-link');
  assert.match(await followUp.innerText(), namePattern(related.text));
  assert.equal(await followUp.getAttribute('href'), related.path);
  if (touch) await followUp.tap();
  else await followUp.click();
  await page.waitForURL(base + related.path);
  assert.equal(await page.getByRole('heading', { level: 1 }).innerText(), related.text);
}

async function verifyAssets(page, requiredImage) {
  assert.ok(await page.locator(requiredImage).isVisible(), 'The lesson illustration must be visible');
  await page.waitForFunction((selector) => {
    const image = document.querySelector(selector);
    return image?.complete && image.naturalWidth > 0;
  }, requiredImage);
  assert.equal(new URL(await page.locator(requiredImage).evaluate(img => img.currentSrc)).origin, origin);
}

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
  await watch(staticContext);
  const plain = await staticContext.newPage();
  await plain.goto(base);
  assert.equal(await plain.locator('h1').count(), 1);
  const links = await verifyMenu(plain);
  await verifyAssets(plain, '.hero-picture img');
  assert.equal(await plain.getByRole('searchbox').count(), 0);
  const errors = [];
  const desktop = await browser.newContext({ viewport: { width: 1400, height: 950 } });
  await watch(desktop);
  const page = await desktop.newPage();
  page.on('pageerror', (error) => errors.push(error.message));

  for (const route of routes) {
    await openQuestion(plain, route);
    await verifyAssets(plain, '.answer-flight');
    assert.equal(await plain.locator('.answer-notes p').first().innerText(), route.note.principle);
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
    await openQuestion(page, route);
    await verifyAssets(page, '.answer-flight');
    await page.locator('body.ready').waitFor();
    assert.equal(await page.locator('h1').innerText(), await plain.locator('h1').innerText());
    assert.equal(await page.locator('.answer-notes').innerText(), await plain.locator('.answer-notes').innerText());
    assert.equal(await page.locator('.direct-answer').innerText(), await plain.locator('.direct-answer').innerText());
    assert.equal(await page.locator('link[rel=canonical]').getAttribute('href'), canonical + route.path);
    await openRelated(plain, route);
    await openRelated(page, route);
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
  await page.getByRole('link', { name: routes.find((route) => route.path === '/learn/git/intro/').text, exact: true }).click();
  await page.reload();
  assert.equal(await page.locator('.branch-table dd').last().innerText(), 'C2');
  assert.equal(await page.locator('link[rel=canonical]').count(), 0);
  await page.goto(base + '/#learn/git/intro/saved');
  await page.waitForURL(base + '/private/#learn/git/intro/saved');
  await page.locator('.branch-table').waitFor();
  assert.equal(await page.locator('.branch-table dd').last().innerText(), 'C2');
  await page.goto(base + '/#stars/git');
  await page.waitForURL(base + '/private/#stars/git');
  assert.equal(await page.getByRole('link', { name: 'Git 브랜치는 어떻게 나뉘어?', exact: true }).count(), 1);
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
  assert.deepEqual(await verifyMenu(page), links);
  const search = page.getByRole('searchbox');
  await search.fill('git 브랜치');
  await search.press('Enter');
  const results = page.getByRole('region', { name: '검색 결과' });
  await results.getByRole('link', { name: namePattern('Git 브랜치는 어떻게 나뉘어?') }).click();
  await page.waitForURL(base + '/learn/git/intro/');
  await page.getByRole('link', { name: 'feature에서 커밋하면 main도 움직여?' }).click();
  await page.waitForURL(base + '/learn/git/main/');
  await page.goBack();
  assert.equal(new URL(page.url()).pathname, '/learn/git/intro/');
  await page.reload();
  assert.equal(await page.locator('h1').innerText(), 'Git 브랜치는 어떻게 나뉘어?');
  if (screenshotDir) {
    await mkdir(screenshotDir, { recursive: true });
    await page.screenshot({ path: resolve(screenshotDir, 'orbit-git-desktop.png'), fullPage: true });
    await page.goto(base);
    await page.screenshot({ path: resolve(screenshotDir, 'orbit-home-desktop.png'), fullPage: true });
  }
  for (const [width, height] of [[320, 568], [390, 844]]) {
    const mobile = await browser.newContext({ viewport: { width, height }, isMobile: true, hasTouch: true });
    await watch(mobile);
    const phone = await mobile.newPage();
    phone.on('pageerror', (error) => errors.push(error.message));
    await phone.goto(base);
    await verifyMenu(phone);
    for (const route of routes) {
      await openQuestion(phone, route, true);
      await phone.locator('body.ready').waitFor();
      await verifyAssets(phone, '.answer-sky');
      assert.equal(await phone.locator('.answer-notes p').first().innerText(), route.note.principle);
      assert.ok(await phone.evaluate(() => document.documentElement.scrollWidth <= innerWidth), route.path);
      await openRelated(phone, route, true);
    }
    const cache = routes.find((route) => route.path === '/learn/cache/intro/');
    await openQuestion(phone, cache, true);
    await phone.getByRole('button', { name: '요청 보내기' }).tap();
    assert.equal(await phone.locator('.result-sheet mark').innerText(), '10MB');
    if (screenshotDir) await phone.screenshot({ path: resolve(screenshotDir, 'orbit-cache-mobile-' + width + '.png'), fullPage: true });
    await mobile.close();
  }
  assert.deepEqual(errors, []);
  assert.deepEqual([...external], []);
  assert.deepEqual([...badResponses], []);
  console.log(JSON.stringify({ engine, pages: locs.length, accessibleQuestionLinks: links.length, viewports: [1400, 320, 390], statuses, externalRequests: [...external], errors }));
} finally {
  await browser.close();
}
