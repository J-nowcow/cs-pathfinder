import { chromium } from 'playwright';
import { spawn } from 'node:child_process';
const [destination, url='http://127.0.0.1:56174/orbit/paths']=process.argv.slice(2);
if(!destination) throw new Error('Pass the destination MP4 path.');
const browser=await chromium.launch({channel:'chrome',headless:true});
const page=await browser.newPage({viewport:{width:1280,height:850}});
const recorder=spawn('ffmpeg',['-y','-loglevel','error','-f','image2pipe','-framerate','12','-vcodec','mjpeg','-i','-',
  '-vf','scale=1280:850','-pix_fmt','yuv420p','-c:v','libx264','-crf','22','-movflags','+faststart',destination],{stdio:['pipe','ignore','inherit']});
const finished=new Promise((resolve,reject)=>{
  recorder.on('error',reject);
  recorder.on('exit',code=>code===0?resolve():reject(new Error('ffmpeg exited '+code)));
});
async function capture(seconds) {
  const start=performance.now(), frames=Math.round(seconds*12);
  for(let i=0;i<frames;i++) {
    const time=start+i*1000/12-performance.now();
    if(time>0) await new Promise(resolve=>setTimeout(resolve,time));
    const frame=await page.screenshot({type:'jpeg',quality:77});
    if(!recorder.stdin.write(frame)) await new Promise(resolve=>recorder.stdin.once('drain',resolve));
  }
}
const action=(name,selector='')=>page.locator('[data-do="'+name+'"]'+selector).first().click();
try {
  await page.goto(url);
  await capture(2);
  await action('play');
  await capture(2.5);
  await action('play');
  await action('tab','[data-tab="judgment"].primary');
  await page.locator('#prediction').selectOption('B');
  await page.locator('#reason').fill('인증번호에 자리를 남겨 두면 두 목표를 모두 맞출 것 같다.');
  await capture(2);
  await action('save-prediction');
  await capture(2);
  await action('side','[data-side="B"]');
  await page.locator('.arch-pane').scrollIntoViewIfNeeded();
  await capture(1.5);
  await action('tab','[data-tab="judgment"]');
  await page.locator('#choice').selectOption('C');
  await page.locator('#notes').fill('전용 설계는 알림에 16.245초가 걸렸다. 두 목표를 함께 만족한 인증 우선을 선택한다.');
  await action('save-decision');
  await action('topic','[data-id="queue"]');
  await action('concept-map');
  await capture(2);
  await action('concept-center','[data-id="isolation"]');
  await capture(1.5);
  await action('topic','[data-id="isolation"]');
  await action('indexed-open','[data-id="e4cbccfc-2e05-4eb2-a1db-fce3f0a1a54c"]');
  await capture(2.4);
  await action('index-return');
  await page.getByRole('button',{name:'새 조건에서 시작'}).scrollIntoViewIfNeeded();
  await capture(2);
  await action('transfer','[data-id="handoff"]');
  await page.locator('#prediction').selectOption('B');
  await page.locator('#reason').fill('결제에 자리 두 개를 주면 세 차례에 걸쳐 0.300초에 끝날 것 같다.');
  await capture(2);
  await action('save-prediction');
  await action('allocations');
  await capture(2.4);
  await action('tab','[data-tab="judgment"]');
  await page.locator('#choice').selectOption('B');
  await page.locator('#notes').fill('두 자리씩 나누면 결제 0.300초, 정산 1.000초로 각 목표를 충족한다.');
  await action('save-decision');
  await page.getByRole('link',{name:'내 지도',exact:true}).click();
  await capture(3);
} finally {
  recorder.stdin.end();
  await browser.close();
  await finished;
}
