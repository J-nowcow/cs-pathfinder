import { mkdtemp, rm } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { resolve, join } from 'node:path';
import { setTimeout as wait } from 'node:timers/promises';
import { chromium } from 'playwright';

const out = resolve(process.argv[2] ?? 'Orbit-실전.webm');
const dir = await mkdtemp(join(tmpdir(), 'orbit-practice-video-'));
const browser = await chromium.launch({ channel: 'chrome' });
const context = await browser.newContext({ viewport: { width: 1060, height: 920 }, recordVideo: { dir, size: { width: 1060, height: 920 } } });
try {
  await context.addInitScript(() => {
    const original = crypto.getRandomValues.bind(crypto);
    crypto.getRandomValues = values => values instanceof Uint32Array && values.length === 1
      ? (values[0] = 0, values) : original(values);
    document.addEventListener('DOMContentLoaded', () => {
      const cursor = document.createElement('i');
      Object.assign(cursor.style, { width: '16px', height: '16px', position: 'fixed', zIndex: '999', border: '2px solid #1e624f',
        borderRadius: '50%', background: '#fcfff9bb', pointerEvents: 'none', display: 'none' });
      cursor.setAttribute('aria-hidden', 'true');
      document.body.append(cursor);
      document.addEventListener('pointermove', event => {
        Object.assign(cursor.style, { display: 'block', left: event.clientX - 8 + 'px', top: event.clientY - 8 + 'px' });
      });
    });
  });
  const page = await context.newPage();
  const click = async selector => {
    const target = page.locator(selector);
    await target.hover();
    await wait(450);
    await target.click();
  };
  const go = selector => click('[data-px="' + selector + '"]');
  const selectTime = async minute => {
    const axis = page.locator('[data-clock-axis]');
    const box = await axis.boundingBox();
    await page.mouse.move(box.x + box.width * (minute + 10) / 20, box.y + box.height * .55);
    await wait(380);
    await page.mouse.click(box.x + box.width * (minute + 10) / 20, box.y + box.height * .55);
  };
  const count = async () => {
    const plus = page.getByRole('button', { name: '추가 서버 한 대 더하기' });
    await plus.hover();
    for (let i = 0; i < 5; i++) {
      await plus.click();
      await wait(150);
    }
  };
  const run = () => click('#px-run button[type="submit"]');
  await page.goto(process.env.ORBIT_PRACTICE_URL ?? 'http://127.0.0.1:57631/Orbit-Practice.html');
  await page.locator('.px-work h1').waitFor();
  await wait(3200);
  await click('[data-px="source"][data-i="0"]');
  await wait(2600);
  await click('[data-row="boot"]');
  await selectTime(-2);
  await count();
  await wait(1800);
  await run();
  await go('ai');
  await page.evaluate(() => window.scrollTo(0, 170));
  await wait(5200);
  await go('retry');
  await wait(1800);
  await click('[data-px="source"][data-i="0"]');
  await click('[data-row="boot"]');
  await selectTime(-2);
  await count();
  await run();
  await wait(4200);
  await selectTime(-5);
  await run();
  await wait(4000);
  await page.locator('#px-reflection').fill('준비 시간이 2분에서 5분으로 늘었다. 11:55에 켜자 최대 대기가 90,000건에서 0건으로 줄었다.');
  await wait(3400);
  await page.close();
  await page.video().saveAs(out);
} finally {
  await context.close();
  await browser.close();
  await rm(dir, { recursive: true, force: true });
}
