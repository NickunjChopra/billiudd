import { chromium } from 'playwright-core';
import { homedir } from 'node:os';
const b = await chromium.launch({ executablePath: homedir()+'/.cache/ms-playwright/chromium-1255/chrome-linux64/chrome', args:['--use-angle=swiftshader','--enable-unsafe-swiftshader','--ignore-gpu-blocklist'] });
let err=0;
async function open(w,h,touch){const c=await b.newContext({viewport:{width:w,height:h},isMobile:touch,hasTouch:touch});const p=await c.newPage();p.on('pageerror',e=>{err++;console.log('ERR',e.message)});p.on('request',r=>{if(!/^(file|data|blob):/.test(r.url()))console.log('NETWORK',r.url())});await p.goto('file://'+process.cwd()+'/dist/index.html?q=low&seed=5');await p.waitForTimeout(2000);return [p,c]}
const st=p=>p.evaluate(()=>{const s=__billi.flight.state;return [__billi.state,+s.yaw.toFixed(2),+s.pitch.toFixed(2),+__billi.input.x.toFixed(2),+__billi.input.y.toFixed(2)]});
const label=p=>p.evaluate(()=>document.querySelector('#ui').innerText.match(/Laddu|Jamun|Barfi|Chomu|Lokhand/)?.[0]);
const touch=(async()=>{const [p,c]=await open(412,915,true);
 const btns=await p.evaluate(()=>[...document.querySelectorAll('button')].map(x=>x.getAttribute('aria-label')||x.innerText));console.log('buttons',btns.join('|'));
 await p.locator('button:visible',{hasText:/fly/i}).first().tap();await p.waitForTimeout(500);console.log('started',await st(p));
 const d=await c.newCDPSession(p);const T=(type,x,y)=>d.send('Input.dispatchTouchEvent',{type,touchPoints:type==='touchEnd'?[]:[{x,y}]});
 await T('touchStart',200,600);await T('touchMove',290,540);await p.waitForTimeout(1500);console.log('drag right+up',await st(p));await p.screenshot({path:'.tmp/t-drag.png'});
 await T('touchEnd');await p.waitForTimeout(2500);console.log('released',await st(p));
 await p.locator('button[aria-label*="ause" i]:visible').first().tap();await p.waitForTimeout(400);console.log('paused',await st(p));
 await p.locator('button:visible',{hasText:/resume/i}).tap();await p.waitForTimeout(300);console.log('resumed',await st(p));
 await p.setViewportSize({width:800,height:360});await p.waitForTimeout(900);await p.screenshot({path:'.tmp/t-land.png'});})();
const desk=(async()=>{const [p]=await open(1280,720,false);const a=await label(p);await p.keyboard.press('KeyD');await p.waitForTimeout(900);console.log('cat',a,'->',await label(p));await p.screenshot({path:'.tmp/t-desk.png'});
 await p.keyboard.press('Enter');await p.waitForTimeout(400);await p.keyboard.down('KeyA');await p.waitForTimeout(1500);console.log('key A',await st(p));await p.keyboard.up('KeyA');await p.waitForTimeout(800);await p.keyboard.down('ArrowRight');await p.waitForTimeout(500);console.log('arrow (should stay 0)',await st(p));await p.keyboard.up('ArrowRight');await p.keyboard.down('KeyW');await p.waitForTimeout(800);console.log('key W',await st(p));await p.keyboard.up('KeyW');await p.mouse.move(900,250);await p.mouse.move(950,220);await p.waitForTimeout(1500);console.log('mouse right+up',await st(p));await p.keyboard.press('Escape');console.log('esc',await st(p));})();
await Promise.all([touch,desk]);await b.close();console.log('errors',err);
