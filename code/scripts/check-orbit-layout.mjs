import assert from 'node:assert/strict'
import { mkdir } from 'node:fs/promises'
import { pathToFileURL } from 'node:url'

// Provide a Playwright installation outside the app, or run with Playwright installed locally.
const browserModule = process.env.PLAYWRIGHT_ENTRY
const { webkit, chromium } = await import(browserModule ? pathToFileURL(browserModule).href : 'playwright')
const [base='http://127.0.0.1:4355',dir,engine='webkit']=process.argv.slice(2)
const browser=await (engine==='chromium'?chromium:webkit).launch()
if (dir) await mkdir(dir,{recursive:true})
const widths = (process.env.WIDTHS??'320,360,390,430,600,601,700,760,761,1400').split(',').map(Number)
try {
  for (const width of widths) {
    const page=await browser.newPage({viewport:{width,height:width<761?830:900},hasTouch:width<540})
    const errors=[]
    page.on('pageerror',e=>errors.push(e.message))
    await page.goto(base+'/orbit')
    await page.locator('body.ready').waitFor()
    await page.evaluate(()=>document.fonts.ready)
    const photo=page.locator('.hero picture')
    const title=page.getByRole('heading',{name:'오늘은 뭐가 궁금해요?'})
    const search=page.getByRole('searchbox')
    const scope=page.locator('#search-scope')
    const [titleBox, searchBox, scopeBox] = await Promise.all([title.boundingBox(), search.boundingBox(), scope.boundingBox()])
    assert.ok(titleBox.y + titleBox.height <= searchBox.y && searchBox.y + searchBox.height <= scopeBox.y)
    assert.ok(searchBox.y + searchBox.height < 568 || width>=601)
    assert.equal(await page.evaluate(()=>document.documentElement.scrollWidth),width)
    if (width<=600) {
      const art=await photo.boundingBox()
      assert.ok(art && art.height>140 && art.y+art.height <= titleBox.y, JSON.stringify({width,art,titleBox}))
      assert.ok(await photo.evaluate(e=>e.querySelector('img').currentSrc.endsWith('/portrait.webp')))
    } else {
      assert.ok(await photo.evaluate(e=>e.querySelector('img').currentSrc.endsWith('/hero.webp')))
    }
    if (dir) await page.screenshot({path:dir+'/lab-'+width+'.png'})
    if (width===320) {
      await search.focus()
      assert.equal(await search.evaluate(el=>getComputedStyle(el).outlineStyle),'solid')
      await search.press('Enter')
      await page.getByRole('heading',{name:'어떤 기술을 찾고 있나요?'}).waitFor()
      await search.fill('모르는 질문 '.repeat(35).trim())
      assert.equal(await search.evaluate(e=>e.maxLength),180)
      await search.press('Enter')
      await page.getByRole('heading',{name:'맞는 자료를 찾지 못했어요'}).waitFor()
      assert.equal(await page.locator('#search-results .search-list a').count(),0)
      assert.equal(await page.evaluate(()=>document.documentElement.scrollWidth),320)
      if (dir) await page.screenshot({path:dir+'/search-fallback-320.png'})
      await search.fill('git branch')
      await search.evaluate(input => input.dispatchEvent(new CompositionEvent('compositionstart', { bubbles: true })))
      await search.press('Enter')
      assert.equal(await page.locator('#search-results').isVisible(),false)
      await search.evaluate(input => input.dispatchEvent(new CompositionEvent('compositionend', { bubbles: true })))
      await search.press('Enter')
      await page.locator('#search-results').getByRole('link',{name:/Git 브랜치는 어떻게 나뉘어/}).click()
      await page.waitForURL('**/orbit/learn/git/intro')
      await page.getByRole('heading',{name:'Git 브랜치는 어떻게 나뉘어?'}).waitFor()
      await page.goBack()
      await search.waitFor()
      assert.equal(await search.inputValue(),'git branch')
      await page.evaluate(()=>document.querySelector('html').style.fontSize='200%')
      assert.equal(await page.evaluate(()=>document.documentElement.scrollWidth),320)
      if (dir) await page.screenshot({path:dir+'/search-text-200-320.png'})
    }
    assert.deepEqual(errors,[])
    console.log(width, 'art, title, search, help, horizontal fit', Math.round(searchBox.y))
    await page.close()
  }
} finally { await browser.close() }
