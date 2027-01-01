/* global document */
// Run with --hosted or --loopback=http://127.0.0.1:PORT. No credentials,
// browser profiles, recording, text diagnostics, and no TLS/ICE overrides.
import { createRequire } from 'node:module';
import { createHash } from 'node:crypto';

delete process.env.DEBUG;
delete process.env.PWDEBUG;
delete process.env.PW_TRACE_DIR;
const require = createRequire(import.meta.url);
const engines = ['chromium', 'firefox', 'webkit'];
const [target, selected, ...extra] = process.argv.slice(2);
const hosted = target === '--hosted';
const origin = hosted ? 'https://rooms.inkeep.ing' : target?.match(/^--loopback=(https?:\/\/127\.0\.0\.1:[1-9][0-9]{0,4})$/)?.[1];
if (!origin || extra.length || (selected && !engines.some(engine=>selected==='--host='+engine))) {
  console.error('Usage: node tests/rooms-integration.mjs (--hosted | --loopback=http://127.0.0.1:PORT) [--host=chromium|firefox|webkit]');
  process.exit(2);
}
const endpoint = origin.replace(/^http/, 'ws') + '/__ik_room';
let phase = 'initialization';
function check(result) { if (!result) throw new Error('check'); }
function stage(label) { phase = label; }

async function download(path) {
  const url = new URL(path, origin);
  check(url.origin === origin && !url.search && !url.hash && !url.username && !url.password);
  const res = await fetch(url, { redirect:'error', signal:AbortSignal.timeout(20000) });
  check(res.status === 200 && res.url === url.href);
  return { bytes:Buffer.from(await res.arrayBuffer()), headers:res.headers };
}
function connectPolicy(headers) {
  return headers.get('content-security-policy')?.split(';').map(s=>s.trim()).find(s=>s.startsWith('connect-src '));
}
const roomWorkerPattern = /\/assets\/room\.worker-[\w-]+\.js/;
let roomWorkerPath;
async function preflight(){
  stage('origin and document security headers');
  const { bytes, headers }=await download('/');
  check(connectPolicy(headers)==="connect-src 'none'" && headers.get('referrer-policy')==='no-referrer');
  const html=bytes.toString('utf8');
  check(/\bdata-room-bridge=["']v1["']/.test(html));
  stage('entry script and subresource integrity');
  const script=html.match(/<script\b[^>]+src="\/assets\/index-[\w-]+\.js"[^>]*>/)?.[0];
  check(script);
  const src=script.match(/src="([^"]+)"/)[1];
  const entry=await download(src);
  check(script.includes('integrity="sha384-'+createHash('sha384').update(entry.bytes).digest('base64')+'"'));
  stage('same-host, path-specific worker policy');
  roomWorkerPath=entry.bytes.toString('utf8').match(roomWorkerPattern)?.[0];
  check(roomWorkerPath);
  const worker=await download(roomWorkerPath);
  check(connectPolicy(worker.headers)==='connect-src '+endpoint);
  console.log('PASS  exact origin, no redirects, page isolation, script integrity and room worker socket boundary');
}

function loadKit(engine) {
  const env = engine==='webkit' ? process.env.WEBKIT_CORE : process.env.PLAYWRIGHT_CORE;
  return require(env || 'playwright-core')[engine];
}
const click=(root,name)=>root.getByRole('button',{ name, exact:true }).click();
const team=p=>p.locator('.team-toggle').click();
const close=p=>click(p.locator('.team-sheet'), 'Close');
const input=(p,name)=>p.getByRole('textbox',{name,exact:true});
const connected=p=>p.getByRole('region',{name:'Connected roles'});
const saveIncoming='Save as new unverified workspace';
const roles=['Systems','Preservation','Cataloging'];
const waitText=(p,re)=>p.getByText(re).first().waitFor();
const getRoom=p=>p.getByRole('region',{name:'Live room'});

async function desk(engine, live, notices) {
  stage('launch '+engine);
  const exe=process.env.FIREFOX_PATH;
  const browser=await loadKit(engine).launch({ headless:true, timeout:40000,
    ...(engine==='firefox' && exe ? {executablePath:exe}: {}) });
  live.push(browser);
  const context=await browser.newContext({ viewport:{ width:1320, height:940 } });
  context.setDefaultTimeout(22000);
  context.setDefaultNavigationTimeout(40000);
  const flag=reason=>notices.add(engine+' '+reason);
  context.on('weberror',()=>flag('application exception'));
  context.on('console',message=>{if(message.type()==='error')flag('console error');});
  await context.route('**/*', async route=>{
    const req=route.request();
    const url=new URL(req.url());
    const allowed=url.origin===origin && !url.username && !url.password && req.method()==='GET' &&
      (url.pathname==='/' ? /^(?:\?view=[a-z-]+)?$/.test(url.search) :
        /^\/(?:assets\/[\w.-]+\.(?:js|css|svg|png)|fonts\/[\w.-]+\.woff2|favicon\.(?:svg|ico))$/.test(url.pathname) && !url.search);
    if(!allowed){flag('unexpected request');return route.abort();}
    if((req.headers()['referer']??'').includes('#room=')){flag('fragment in referrer');return route.abort();}
    return route.continue();
  });
  const page=await context.newPage();
  page.on('websocket',socket=>{if(socket.url()!==endpoint)flag('unexpected socket');});
  page.on('worker',worker=>{if(worker.url()!==origin+roomWorkerPath)flag('unexpected worker');});
  stage('open '+engine);
  await page.goto(origin+'/',{waitUntil:'domcontentloaded'});
  await page.locator('#overview-title').waitFor();
  check(new URL(page.url()).origin===origin && !page.url().includes('#room='));
  return page;
}
function active(p) {return p.workers().filter(w=>w.url()===origin+roomWorkerPath).length;}
async function consent(p, role) {
  check(!active(p));
  await input(p,'Your role').fill(role);
  await input(p,'Policy or ticket').fill('Practice workbench');
  const allowed=p.getByLabel(/Share saved changes/);
  check(!await allowed.isChecked());
  await allowed.check();
  await getRoom(p).waitFor();
  check(!active(p));
}
async function member(p) {
  const trigger=p.getByRole('button',{ name:/^(Show sidebar|Hide sidebar|Workspace menu)$/ });
  if(await trigger.getAttribute('aria-expanded')==='false')await trigger.click();
  await p.getByRole('navigation',{name:'Workspace'}).waitFor();
  await p.locator('.primary-nav button').nth(5).click();
  return p.getByRole('textbox',{name:'Member code',exact:true});
}
async function saveEdit(p){
  await (await member(p)).fill('GUEST42');
  await click(p,'Apply changes');
  await p.locator('.notice-bar').getByRole('button',{name:'Save changes…'}).click();
  await click(p,'Save changes');
  await p.locator('.save-status').filter({hasText:'Saved in this browser'}).waitFor();
}
async function exercise(order, live, notices) {
  const desks=[];
  for(const engine of order)desks.push(await desk(engine,live,notices));
  const [host,guest,other]=desks;
  stage('save synthetic host workspace');
  await click(host,'Import');
  await click(host,'Sample data');
  await host.locator('#open-ACL-01').waitFor();
  await host.locator('.save-status').click();
  await input(host,'Workspace name').fill('North desk');
  await click(host,'Save in this browser');
  await host.locator('.save-status').filter({hasText:'Saved in this browser'}).waitFor();
  await team(host);
  stage('host consent');
  await consent(host,roles[0]);

  let previous;
  for(const [seat,p] of [[1,guest],[2,other]]) {
    const label=order[seat];
    stage(label+' invitation');
    await click(host,seat===1?'Create invitation':'Invite another guest');
    stage(label+' input');
    const invitation=await input(host,'Private invitation').inputValue();
    check(invitation.startsWith(origin+'/#room=ik2.') && invitation.length<=512);
    const before=active(host);
    if(seat===1) {
      check(!before);
      stage(label+' goto');
      await p.goto(invitation,{waitUntil:'commit'});
      stage(label+' sheet');
      await p.locator('.team-sheet[open]').waitFor();
      check(new URL(p.url()).origin===origin && new URL(p.url()).hash==='');
    } else await team(p);
    stage(label+' guest consent and reply');
    await consent(p,roles[seat]);
    stage(label+' link');
    if(seat===2){
      await p.getByText('Join with an invitation',{exact:true}).click();
      await input(p,'Invitation link').fill(invitation);
    }
    check(await input(p,'Invitation link').inputValue()===invitation);
    stage(label+' prepare');
    await click(p,'Prepare reply');
    const reply=await input(p,'Your reply').inputValue();
    check(reply && reply!==previous && !reply.includes('#'));
    stage(label+' reject '+(previous?'reused':'bad')+' reply');
    await input(host,'Guest reply').fill(previous || 'invalid');
    await click(host,'Connect guest');
    const alert=getRoom(host).getByRole('alert').filter({hasText:/reply did not match/});
    await alert.waitFor();
    check(await alert.evaluate(el=>el.ownerDocument.activeElement===el));
    check(active(host)===before && !await p.getByRole('button',{name:saveIncoming}).count());
    check(!await connected(p).count());
    stage(label+' approve correct reply');
    await input(host,'Guest reply').fill(reply);
    await click(host,'Connect guest');
    await waitText(p,/Connected to the host/);
    await waitText(host,new RegExp('Hosting · '+seat+' of 3'));
    stage(label+' review and save incoming workspace');
    await click(p,saveIncoming);
    await waitText(p,/Team update saved as unverified/);
    if(seat===1)await close(p);
    previous=reply;
  }
  await team(guest);
  for(const [i,p] of desks.entries()){
    stage(order[i]+' roster');
    const panel=connected(p);
    await panel.getByText('Cataloging',{exact:true}).waitFor();
    check((await panel.locator('bdi').allTextContents()).join('|')===roles.join('|'));
    check(await panel.getByRole('listitem').filter({hasText:'You'}).locator('bdi').textContent()===roles[i]);
    await close(p);
    check(/Preservation.*Cataloging/.test(await p.locator('.team-toggle').getAttribute('title')));
  }
  stage('guest edit and save');
  await saveEdit(guest);
  stage('host receives saved change');
  await waitText(host,/Saved an unverified team update/);
  check(await (await member(host)).inputValue()==='GUEST42');
  stage('third desk receives saved change');
  const edit=await member(other);
  await other.waitForFunction(()=>Array.from(document.querySelectorAll('input')).some(el=>el.value==='GUEST42'));
  check(await edit.inputValue()==='GUEST42');

  stage('guest departure updates both peers');
  await team(other);
  await click(other,'Leave room');
  await other.locator('.peer-room [role="status"]:focus').filter({hasText:'Room closed'}).waitFor();
  await team(host);
  await connected(host).getByText('Cataloging').waitFor({state:'detached'});
  await guest.locator('.team-toggle[title*="Preservation"]:not([title*="Cataloging"])').waitFor();
  check((await connected(host).locator('bdi').allTextContents()).join('|')===roles.slice(0,2).join('|'));
  stage('close room');
  await click(host,'Close room');
  await host.locator('.peer-room [role="status"]:focus').filter({hasText:'Room closed'}).waitFor();
  await waitText(host,/No one connected/);
  for(const page of desks)await page.locator('.team-toggle[title]').waitFor({state:'detached'});
  stage('reopen saved guest copy');
  await guest.reload();
  await click(guest,'Saved workspaces');
  await guest.getByRole('button',{name:/Open saved workspace North desk/}).click();
  await guest.locator('.session-identity').filter({hasText:'North desk'}).waitFor();
  check(await (await member(guest)).inputValue()==='GUEST42');
}

async function rotate(order) {
  const live=[], notices=new Set();
  console.log('START host / first guest / second guest',order.join(' / '));
  try{
    await exercise(order,live,notices);
  }finally{
    await Promise.allSettled(live.map(browser=>browser.close()));
    if(notices.size)console.error('Browser diagnostics:',[...notices].join(', '));
  }
  stage('no unexpected requests, browser errors or out-of-scope sockets');
  check(!notices.size);
  console.log('PASS ',order.join(' / '),'consent, invalid and replayed codes, roster, edit, departure, retained change');
}

try {
  await preflight();
  for(let i=0;i<engines.length;i++){
    if(selected && selected!=='--host='+engines[i])continue;
    await rotate([...engines.slice(i),...engines.slice(0,i)]);
  }
}catch(error){
  console.error('FAIL',phase,error?.name==='TimeoutError'?'(timed out)':'(check failed)');
  process.exitCode=1;
}
