import { readFile } from 'node:fs/promises'
import { resolve } from 'node:path'
import { pathToFileURL } from 'node:url'

const [playwright] = process.argv.slice(2)
if (!playwright) throw new Error('Usage: node code/scripts/build-share-cards.mjs /path/to/playwright/index.mjs')
const { webkit } = await import(pathToFileURL(resolve(playwright)))
const asset = (path) => new URL(path, import.meta.url)
const data = async (path, type) => 'data:' + type + ';base64,' + (await readFile(asset(path))).toString('base64')
const font = await data('../src/app/fonts/WantedSansVariable.woff2', 'font/woff2')
const art = await data('../public/mascot/mole-found.png', 'image/png')
const browser = await webkit.launch()

try {
  const page = await browser.newPage({ viewport: { width: 1200, height: 630 } })
  await page.setContent(`<!doctype html><html lang="ko"><meta charset="utf-8">
    <style>
    @font-face{font-family:Wanted;src:url(${font});font-weight:100 1000}
    body{margin:0;width:1200px;height:630px;background:radial-gradient(ellipse at 20% 0%,#153a33,transparent 67%),#101317;color:#e7ecef;font-family:Wanted,sans-serif}
    main{position:absolute;top:104px;left:92px}
    h1{font-size:108px;margin:0;font-weight:900;letter-spacing:-.045em}
    .english{font-size:66px;margin:2px 0 44px;color:#34c0ac;font-weight:850;letter-spacing:-.035em}
    .description{font-size:29px;color:#bac5cc;font-weight:650;line-height:1.6}
    svg{position:absolute;top:214px;left:630px}
    img{position:absolute;right:55px;bottom:18px;width:278px;height:250px;object-fit:contain}
    </style>
    <svg aria-hidden="true" width="494" height="179" viewBox="0 0 494 179">
      <defs><linearGradient id="thread"><stop stop-color="#34c0ac"/><stop offset=".48" stop-color="#a9b86e"/><stop offset="1" stop-color="#e47768"/></linearGradient></defs>
      <path d="M20 77L98 49 186 26 275 54 368 33 462 62 M98 49L194 78 282 109 376 84 470 116 M20 77L103 115 191 142 290 168 383 137" fill="none" stroke="url(#thread)" stroke-width="1.5" opacity=".64"/>
      <g fill="#34c0ac"><circle cx="20" cy="77" r="7"/><circle cx="98" cy="49" r="5"/><circle cx="103" cy="115" r="5"/></g>
      <g fill="#a9b86e"><circle cx="186" cy="26" r="4.5"/><circle cx="194" cy="78" r="4.5"/><circle cx="191" cy="142" r="4.5"/></g>
      <g fill="#e2a367"><circle cx="275" cy="54" r="4"/><circle cx="282" cy="109" r="4"/><circle cx="290" cy="168" r="4"/><circle cx="368" cy="33" r="3.5"/><circle cx="376" cy="84" r="3.5"/><circle cx="383" cy="137" r="3.5"/></g>
      <g fill="#e47768"><circle cx="462" cy="62" r="3"/><circle cx="470" cy="116" r="3"/></g>
    </svg>
    <main><h1>별타래</h1><p class="english" lang="en">StarSkein</p>
    <p class="description">PM·CS 개념과 자격증 학습<br>질문을 따라 읽고 사례와 실험으로 확인해요.</p></main>
    <img src="${art}" alt="">
  </html>`)
  await page.evaluate(() => document.fonts.ready)
  await page.locator('img').evaluate((image) => image.decode())
  await page.screenshot({ path: asset('../src/app/opengraph-image.png').pathname })
  await page.locator('img').evaluate((image) => { image.hidden = true })
  await page.screenshot({ path: asset('../src/app/twitter-image.png').pathname })
} finally {
  await browser.close()
}
