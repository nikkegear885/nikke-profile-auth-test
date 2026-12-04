// Browser integration against a local checkout with synthetic responses only.
import { chromium } from 'playwright';
import assert from 'node:assert/strict';
import { spawn } from 'node:child_process';
import { setTimeout as delay } from 'node:timers/promises';
const base='http://127.0.0.1:8765',worker='https://nikke-private-api.nikke-profile-verify.workers.dev';
const server=spawn('python3',['-m','http.server','8765','--bind','127.0.0.1'],{stdio:'ignore',cwd:process.env.NIKKE_SMOKE_ROOT||process.cwd()});
let browser;
const profile='https://www.blablalink.com/user?openid='+encodeURIComponent(btoa('29080-123456789'));
const parts=Object.fromEntries(['머리','몸통','장갑','다리'].map(k=>[k,{tier:10,level:5,raw_option_ids:[7000815,0,7000511],overload_preview:[{line:1,id:7000815,status:'decoded',key:'atk',tier:15,percent:14.63,raw_value:1463},{line:2,id:0,status:'empty'},{line:3,id:7000511,status:'decoded',key:'ele',tier:11,percent:23.56,raw_value:2356}]}]));
const fixture={ok:true,api_version:'0.2.1-public-beta',local_partial_apply_allowed:true,preview_only:true,apply_allowed:false,area_id:81,character_count:2,detail_count:2,roster_complete:false,ownedNames:['라피'],unresolved:[{name_code:'9999'}],updates:[{name:'라피',name_code:'3001',grade:3,core:1,skill1:10,skill2:10,burstSkill:10,parts}],diagnostics:{effect_decoder_revision:'0.1.8-overload-preview',overload_conversion_complete:true,overload_missing_slots:0,overload_unresolved_slots:0,overload_unresolved_ids:[],roster_unique_code_count:2,detail_unique_code_count:2,unknown_roster_codes:['9999'],missing_detail_codes:[],unexpected_detail_codes:[],duplicate_detail_codes:[],overload_decoded_slots:8,overload_empty_slots:16},levels:{area_id:81,status:'available',synchro_level:703,outpost_battle_level:747}};
const verifiedNewRoster=[
 ['리타','5011',2,0],['스카이','5188',0,0],['브래디 : 산타 슈톨렌','5189',1,0],['키리 : 블라인드 루돌프','5190',0,0]
];
const fullFixture={...fixture,character_count:4,detail_count:4,roster_complete:true,ownedNames:verifiedNewRoster.map(x=>x[0]),unresolved:[],updates:verifiedNewRoster.map(([name,name_code,grade,core])=>({name,name_code,grade,core,skill1:7,skill2:8,burstSkill:9,parts})),diagnostics:{...fixture.diagnostics,roster_unique_code_count:4,detail_unique_code_count:4,unknown_roster_codes:[],overload_decoded_slots:32,overload_empty_slots:16}};
const prefixes=['nikkeGearManagerV6_account_','nikke_unowned_characters_v1_','nikke_synced_owned_characters_v1_','nikke_unused_characters_v3_','nikke_bl_profile_url_','nikkeBlSyncMeta_','nikke_gm_calculator_levels_v1_','nikke_private_local_backup_v1_'];
try{
 let ready=false;for(let i=0;i<40;i++){try{if((await fetch(base+'/index.html')).ok){ready=true;break;}}catch{}await delay(250);}
 assert.ok(ready,'local server failed');
 browser=await chromium.launch({headless:true});
 const context=await browser.newContext({viewport:{width:1440,height:1000},serviceWorkers:'block'});
 let scenario='success',requests=0,expectedProfile=profile;
 await context.route('**/*',async route=>{
  const req=route.request(),url=req.url();
  if(url.startsWith(base+'/'))return route.continue();
  if(url===worker+'/public-sync-preview'){
   const headers={'access-control-allow-origin':base,'access-control-allow-methods':'POST, OPTIONS','access-control-allow-headers':'content-type','content-type':'application/json'};
   if(req.method()==='OPTIONS')return route.fulfill({status:204,headers});
   assert.equal(req.method(),'POST');assert.equal(req.postDataJSON().profile_url,expectedProfile);assert.equal(req.postDataJSON().area_id,81);
   requests++;
   const data=scenario==='private'?{ok:false,error:'private_roster'}:scenario==='incomplete'?{...fixture,detail_count:1}:scenario==='full'?fullFixture:fixture;
   return route.fulfill({status:scenario==='private'?403:200,headers,body:JSON.stringify(data)});
  }
  return route.abort();
 });
 const page=await context.newPage();
 await page.goto(base+'/index.html',{waitUntil:'domcontentloaded'});
 await page.waitForFunction(()=>typeof window.openPrivateSyncModal==='function'&&typeof window.__NIKKE_TEST_SYNC_ACCOUNTS__==='function');
 const accounts=await page.evaluate(()=>window.__NIKKE_TEST_SYNC_ACCOUNTS__());
 assert.equal(accounts.names.length,2);
 const [a,b]=accounts.names;
 const key=(prefix,account)=>prefix+encodeURIComponent(account);
 const snapshot=account=>page.evaluate(({prefixes,account})=>Object.fromEntries(prefixes.map(p=>[p,localStorage.getItem(p+encodeURIComponent(account))])),{prefixes,account});
 const rows=account=>page.evaluate(k=>JSON.parse(localStorage.getItem(k)),key(prefixes[0],account));
 const open=async account=>{
  await page.locator('.blsync-top-btn').click();
  await page.locator('.bl-direct-account').filter({hasText:account}).click();
  await page.locator('#blDirectUrl').fill(profile);
  await page.locator('#blDirectRegionSelect').selectOption('81');
 };
 const status=async phrase=>{await page.waitForFunction(s=>document.getElementById('blDirectStatus')?.textContent.includes(s),phrase,{timeout:15000});};
 const close=()=>page.locator('#blDirectDismiss').click();
 const nav=async view=>{
  const menu=page.locator('#sidebarTopToggle');
  if(await menu.getAttribute('aria-expanded')!=='true')await menu.click();
  await page.locator('[data-view="'+view+'"]').first().click();
 };
 const first=await snapshot(a);
 await open(a);await page.locator('#blCheck').click();await status('조회 확인 완료');
 await status('싱크로 703 / 전초기지 747');await status('오버로드 옵션 8개 확인');
 assert.deepEqual(await snapshot(a),first,'read-only check changed account storage');assert.equal(await page.locator('.bl-direct-backdrop').isVisible(),true);
 scenario='private';await page.locator('#blStart').click();await status('비공개');
 assert.deepEqual(await snapshot(a),first,'private response changed account storage');assert.equal(await page.locator('.bl-direct-backdrop').isVisible(),true);
 scenario='incomplete';await page.locator('#blStart').click();await status('캐릭터 조회 결과 불완전');
 assert.deepEqual(await snapshot(a),first,'incomplete response changed account storage');assert.equal(await page.locator('.bl-direct-backdrop').isVisible(),true);
 scenario='success';await page.locator('#blStart').click();await status('장비·스킬 동기화 완료');
 const applied=await snapshot(a),r=(await rows(a)).find(row=>row['이름']==='라피');
 assert.equal(r.__nikkeSyncedOwned,true);assert.equal(r['스킬1'],10);assert.equal(r['머리_옵1값'],14.63);
 assert.ok(JSON.parse(applied[prefixes[1]]).includes('아니스'));assert.equal(JSON.parse(applied[prefixes[6]]).synchroLevel,703);
 assert.ok(applied[prefixes[7]]);
 await page.locator('.bl-direct-backdrop').waitFor({state:'hidden'});
 await nav('skillStatus');
 await page.waitForFunction(()=>document.querySelector('#skillStatusBody')?.textContent.includes('라피'));
 await nav('syncro');
 const frame=page.frameLocator('#syncroIframe');
 await frame.locator('input[data-key="current"]').waitFor({state:'visible'});
 await page.waitForFunction(()=>document.querySelector('#syncroIframe')?.contentDocument?.querySelector('input[data-key="current"]')?.value==='703');
 assert.equal(await frame.locator('input[data-key="outpost"]').inputValue(),'747');
 await nav('characters');
 // Account2 must have no stored rows before the first synchronization.
 await page.evaluate(k=>localStorage.removeItem(k),key(prefixes[0],b));
 const second=await snapshot(b);assert.equal(second[prefixes[0]],null);
 await open(b);await page.locator('#blStart').click();await status('장비·스킬 동기화 완료');
 assert.equal((await rows(b)).find(row=>row['이름']==='라피').__nikkeSyncedOwned,true);
 assert.deepEqual(await snapshot(a),applied,'secondary sync modified first account');
 await page.locator('.bl-direct-backdrop').waitFor({state:'hidden'});await open(b);
 if(!await page.locator('.bl-direct-note details').evaluate(el=>el.open))await page.locator('.bl-direct-note details summary').click();
 page.once('dialog',d=>d.accept());
 await page.locator('#blRestore').click();await status('마지막 반영 복구 완료');
 const restored=await snapshot(b);
 for(const p of prefixes.slice(0,7))assert.equal(restored[p],second[p],p);
 await close();
 // Relink an already populated slot, without confirmation, then rollback.
 expectedProfile='https://www.blablalink.com/user?openid='+encodeURIComponent(btoa('29080-987654321'));
 await open(a);await page.locator('#blDirectUrl').fill(expectedProfile);
 const beforeRelink=await snapshot(a);
 let dialogs=0;const unexpected=d=>{dialogs++;d.dismiss();};page.on('dialog',unexpected);
 await page.locator('#blStart').click();await status('프로필 변경 완료');await page.locator('.bl-direct-backdrop').waitFor({state:'hidden'});
 page.off('dialog',unexpected);assert.equal(dialogs,0,'profile relink must not prompt');
 assert.equal((await snapshot(a))[prefixes[4]],expectedProfile);
 await open(a);
 if(!await page.locator('.bl-direct-note details').evaluate(el=>el.open))await page.locator('.bl-direct-note details summary').click();
 page.once('dialog',d=>d.accept());await page.locator('#blRestore').click();await status('마지막 반영 복구 완료');
 const afterRelink=await snapshot(a);
 for(const p of prefixes.slice(0,7))assert.equal(afterRelink[p],beforeRelink[p],p);
 assert.ok(requests>=6);console.log('Browser integration passed: read-only, privacy, incomplete response, actual sync, skill view, calculator, secondary account, rollback.');
 // Exercise the real modal in a narrow touch-style viewport, without external requests.
 await close();await page.locator('.bl-direct-backdrop').waitFor({state:'hidden'});
 await page.setViewportSize({width:360,height:640});
 expectedProfile=profile;await open(a);
 const modal=page.locator('.bl-direct-modal');
 assert.ok(await modal.isVisible());
 const box=await modal.boundingBox();assert.ok(box&&box.x>=0&&box.x+box.width<=361,'mobile dialog extends past viewport');
 assert.ok(await modal.evaluate(el=>el.scrollWidth<=el.clientWidth+2),'mobile dialog has horizontal overflow');
 await page.locator('#blCheck').click();await status('조회 확인 완료');
 assert.equal(await modal.isVisible(),true);
 const same=await snapshot(a);
 await page.locator('#blStart').click();await status('장비·스킬 동기화 완료');
 await page.locator('.bl-direct-backdrop').waitFor({state:'hidden'});
 assert.equal((await snapshot(a))[prefixes[4]],same[prefixes[4]]);
 console.log('Mobile narrow viewport sync and read-only check passed.');
 // A fully mapped response with all three newly identified characters.
 await page.setViewportSize({width:1440,height:1000});
 scenario='full';await open(a);await page.locator('#blCheck').click();await status('보유 4명 / 식별 4명');
 await page.locator('#blStart').click();await status('장비·스킬 동기화 완료');
 await page.locator('.bl-direct-backdrop').waitFor({state:'hidden'});
 const full=await snapshot(a),fullRows=await rows(a);
 for(const [name,,grade,core] of verifiedNewRoster){
  const row=fullRows.find(r=>r['이름']===name);
  assert.ok(row&&row.__nikkeSyncedOwned===true,name);
  assert.equal(row['돌파'],grade);assert.equal(row['코강'],core);assert.equal(row['스킬1'],7);assert.equal(row['스킬2'],8);assert.equal(row['버스트스킬'],9);assert.equal(row['머리_옵1값'],14.63);
 }
 assert.deepEqual(new Set(JSON.parse(full[prefixes[2]])),new Set(verifiedNewRoster.map(x=>x[0])));
 assert.ok(JSON.parse(full[prefixes[1]]).includes('센티'));
 await nav('wishlist');
 await page.locator('.wl-company[data-wl-company="미실리스"] .wl-slot').first().waitFor({state:'visible'});
 await page.locator('.wl-company[data-wl-company="미실리스"] .wl-slot').first().click();
 const owned=page.locator('[data-wl-status-name="리타"]'),absent=page.locator('[data-wl-status-name="센티"]');
 await owned.waitFor({state:'visible'});await absent.waitFor({state:'visible'});
 assert.ok(!((await owned.getAttribute('aria-label'))||'').includes('미보유'));
 assert.equal(await owned.locator('[aria-label="2돌파"]').count(),1);
 assert.ok(((await absent.getAttribute('aria-label'))||'').includes('미보유'));
 console.log('Full new-character mapping and wishlist ownership/breakthrough UI passed.');
 // December recruitment eligibility and encyclopedia rarity must not depend on skill cache age.
 await page.locator('[data-wl-picker-close]').click();
 for(const [company,include,exclude] of [
  ['엘리시온',['스카이'],['키리 : 블라인드 루돌프']],
  ['테트라',[],['브래디 : 산타 슈톨렌']],
  ['필그림',['마리안 : 퀸','홍련 : 신살'],['라푼젤 : 생츄어리']]
 ]){
  await page.locator('.wl-company[data-wl-company="'+company+'"] .wl-slot').first().click();
  await page.locator('[data-wl-picker-grid] .wl-picker-item').first().waitFor({state:'visible'});
  for(const name of include)assert.equal(await page.locator('[data-wl-status-name="'+name+'"]').count(),1,name+' should be eligible');
  for(const name of exclude)assert.equal(await page.locator('[data-wl-status-name="'+name+'"]').count(),0,name+' should be excluded');
  await page.locator('[data-wl-picker-close]').click();
 }
 await nav('pedia');
 await page.locator('[data-pedia-name="스카이"]').waitFor({state:'visible'});
 await page.locator('#pediaFilterRarity').selectOption('SSR');
 for(const name of ['스카이','브래디 : 산타 슈톨렌','키리 : 블라인드 루돌프','마리안 : 퀸','홍련 : 신살','라푼젤 : 생츄어리'])assert.equal(await page.locator('[data-pedia-name="'+name+'"]').count(),1,name+' SSR filter');
 for(const name of ['브래디 : 산타 슈톨렌','키리 : 블라인드 루돌프'])assert.equal(await page.locator('[data-pedia-name="'+name+'"] .pedia-limited-badge').count(),1);
 assert.equal(await page.locator('[data-pedia-name="라푼젤 : 생츄어리"] .pedia-distribution-badge').count(),1);
 console.log('Verified December recruitment eligibility and encyclopedia SSR/limited/distribution labels.');
 await context.close();
}finally{await browser?.close();server.kill();}
