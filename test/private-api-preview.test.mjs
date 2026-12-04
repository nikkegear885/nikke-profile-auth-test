import test from 'node:test';
import assert from 'node:assert/strict';
import {validatePreview,PARTS} from '../private-api-preview-validator.mjs';
function fixture(){
 const parts=Object.fromEntries(PARTS.map(k=>[k,{tier:10,level:5,raw_option_ids:[7000815,0,7000511],overload_preview:[{line:1,id:7000815,status:'decoded',key:'atk',tier:15,percent:14.63,raw_value:1463},{line:2,id:0,status:'empty'},{line:3,id:7000511,status:'decoded',key:'ele',tier:11,percent:23.56,raw_value:2356}]}]));
 return {ok:true,preview_only:true,apply_allowed:false,area_id:81,character_count:2,detail_count:2,roster_complete:false,ownedNames:['라피'],unresolved:[{name_code:'9999'}],updates:[{name:'라피',name_code:'5129',grade:3,core:1,skill1:10,skill2:10,burstSkill:10,parts}],diagnostics:{effect_decoder_revision:'0.1.8-overload-preview',overload_conversion_complete:true,overload_missing_slots:0,overload_unresolved_slots:0,overload_unresolved_ids:[],roster_unique_code_count:2,detail_unique_code_count:2,unknown_roster_codes:['9999'],missing_detail_codes:[],unexpected_detail_codes:[],duplicate_detail_codes:[],overload_decoded_slots:8,overload_empty_slots:16}};
}
test('read-only partial roster retains option positions',()=>{const p=validatePreview(fixture());assert.deepEqual(p.unresolved,['9999']);assert.equal(p.decoded,8);assert.equal(p.rows[0].parts[0].options[1].status,'empty');assert.equal(p.rows[0].parts[0].options[2].percent,23.56);});
test('rejects missing or changed data',()=>{for(const edit of [p=>p.apply_allowed=true,p=>p.detail_count=1,p=>p.diagnostics.overload_missing_slots=1,p=>p.diagnostics.overload_decoded_slots=1,p=>p.updates[0].parts.머리.overload_preview[1].line=1,p=>p.updates[0].parts.머리.overload_preview[0].percent=12,p=>p.updates[0].parts.머리.overload_preview[0].key='def',p=>p.updates[0].name_code='9999']){const p=fixture();edit(p);assert.throws(()=>validatePreview(p));}});

import {stageSandbox,saveSandbox,SANDBOX_KEY} from '../private-api-sandbox.mjs';
test('sandbox updates identified rows only and retains missing values, unowned and unused flags',()=>{
 const snapshot=validatePreview(fixture());
 snapshot.rows[0].skills[1]=null;
 const baseline={rows:[{'이름':'라피','스킬2':8,'머리_기업장비':'TETRA','머리_옵2':'방어','머리_옵2값':4.77},{'이름':'미식별','돌파':3,'스킬1':9}],unused:['라피'],unowned:['라피','미식별']};
 const before=JSON.stringify(baseline);
 const result=stageSandbox(snapshot,baseline);
 assert.equal(JSON.stringify(baseline),before);assert.equal(result.rows[0]['스킬2'],8);assert.equal(result.rows[0]['머리_기업장비'],'TETRA');assert.equal(result.rows[0]['머리_옵2'],null);assert.equal(result.rows[0]['공증(%)'],58.52);assert.deepEqual(result.rows[1],baseline.rows[1]);assert.deepEqual(result.unused,['라피']);assert.deepEqual(result.unowned,['미식별']);assert.equal(result.summary.updated,1);
 const writes=[];saveSandbox({setItem(k,v){writes.push(k);}},result,'test');assert.deepEqual(writes,[SANDBOX_KEY]);
});

import {acceptConnectionMessage,WORKER_ORIGIN} from '../private-api-connection.mjs';
test('direct private preview only accepts current popup, exact origin and nonce, after handshake',()=>{
 const popup={},other={};const c={popup,nonce:'abc',ready:false};
 const event={origin:WORKER_ORIGIN,source:popup,data:{type:'NIKKE_PRIVATE_CONNECT_READY',nonce:'abc'}};
 assert.equal(acceptConnectionMessage(event,c),true);
 assert.equal(acceptConnectionMessage({...event,origin:'https://example.com'},c),false);
 assert.equal(acceptConnectionMessage({...event,source:other},c),false);
 assert.equal(acceptConnectionMessage({...event,data:{...event.data,nonce:'wrong'}},c),false);
 const result={...event,data:{type:'NIKKE_PRIVATE_CONNECT_RESULT',nonce:'abc',payload:{}}};
 assert.equal(acceptConnectionMessage(result,c),false);c.ready=true;
 assert.equal(acceptConnectionMessage(result,c),true);
 assert.equal(acceptConnectionMessage(result,null),false);
});

import {createLocalPlan,commitLocalPlan,restoreLocalBackup,backupDocument} from '../private-api-local-apply.mjs';
function fakeStorage(){
 const m=new Map();return {m,getItem:k=>m.has(k)?m.get(k):null,setItem:(k,v)=>m.set(k,v),removeItem:k=>m.delete(k)};
}
test('explicit local partial plan backs up originals, preserves unmatched and manual status, and restores only unchanged applied data',()=>{
 const s=fakeStorage(),a='계정1',suffix=encodeURIComponent(a),rk='nikkeGearManagerV6_account_'+suffix,uk='nikke_unowned_characters_v1_'+suffix,used='nikke_unused_characters_v3_'+suffix,owned='nikke_synced_owned_characters_v1_'+suffix;
 const rows=[{'이름':'라피','스킬2':8},{'이름':'미식별','돌파':3}];
 s.setItem(rk,JSON.stringify(rows));s.setItem(uk,JSON.stringify(['라피','미식별']));s.setItem(used,JSON.stringify(['라피']));s.setItem(owned,JSON.stringify(['미식별']));
 const original=s.getItem(rk),snapshot=validatePreview(fixture()),plan=createLocalPlan(s,a,snapshot);
 assert.equal(s.getItem(rk),original);assert.equal(backupDocument(plan).entries[0][1],original);
 assert.equal(commitLocalPlan(s,plan).updated,1);assert.deepEqual(JSON.parse(s.getItem(uk)),['미식별']);assert.deepEqual(JSON.parse(s.getItem(used)),['라피']);assert.deepEqual(JSON.parse(s.getItem(rk))[1],rows[1]);assert.deepEqual(JSON.parse(s.getItem(owned)),['미식별','라피']);
 assert.equal(restoreLocalBackup(s,a),true);assert.equal(s.getItem(rk),original);
 const next=createLocalPlan(s,a,snapshot);s.setItem(rk,JSON.stringify([{...rows[0],돌파:2},rows[1]]));assert.throws(()=>commitLocalPlan(s,next));
});
test('failed local write restores original fields, never writes unused state',()=>{
 const s=fakeStorage(),a='계정1',suffix=encodeURIComponent(a),rk='nikkeGearManagerV6_account_'+suffix,uk='nikke_unowned_characters_v1_'+suffix;
 s.setItem(rk,JSON.stringify([{'이름':'라피'}]));s.setItem(uk,JSON.stringify(['라피']));
 const plan=createLocalPlan(s,a,validatePreview(fixture())),old=s.getItem(rk),set=s.setItem;
 s.setItem=(k,v)=>{if(k===uk)throw Error('quota');set(k,v);};
 assert.throws(()=>commitLocalPlan(s,plan));assert.equal(s.getItem(rk),old);assert.equal(s.getItem(uk),'["라피"]');
});

import {readFileSync} from 'node:fs';
test('test-site uses only the private sync path; legacy network paths are disabled',()=>{
 const main=readFileSync(new URL('../index.html',import.meta.url),'utf8');
 const levels=readFileSync(new URL('../account-level-sync.js',import.meta.url),'utf8');
 const page=readFileSync(new URL('../profile-sync-v1569.html',import.meta.url),'utf8');
 const ui=readFileSync(new URL('../profile-sync-ui-v1569.mjs',import.meta.url),'utf8');
 assert.ok(main.includes('onclick="window.openPrivateSyncModal()"'));assert.ok(main.includes('src="profile-sync-modal-v1580.mjs"'));
 for(const marker of ['src="scriptless-sync.js','src="profile-import-button.js','id="blsyncModal"','function startBlablalinkSync','__NIKKE_GM_APPLY_SYNC__','NIKKE_GM_BL_TEST_SYNC_RESULT'])assert.ok(!main.includes(marker),marker);
 assert.ok(!levels.includes('fetch('));assert.ok(!levels.includes('__NIKKE_GM_SYNC_LEVELS__'));
 for(const marker of ['id="file"','id="sandbox"','id="saveSandbox"'])assert.ok(!page.includes(marker),marker);
 assert.ok(page.includes('id="connect"'));assert.ok(page.includes('id="downloadBackup"'));assert.ok(page.includes('id="restoreLocal"'));
 for(const marker of ["$('file')","$('sandbox')","openSandbox()"])assert.ok(!ui.includes(marker),marker);
});

test('public sync supports explicit non-JP region and refuses different linked profiles or server',()=>{
 const s=fakeStorage(),a='계정1',suffix=encodeURIComponent(a),rk='nikkeGearManagerV6_account_'+suffix,lk='nikke_bl_profile_url_'+suffix,mk='nikkeBlSyncMeta_'+suffix;
 s.setItem(rk,JSON.stringify([{'이름':'라피'}]));const payload=fixture();payload.area_id=83;const snap=validatePreview(payload),url='https://www.blablalink.com/user?openid='+encodeURIComponent(btoa('29080-123456789'));
 assert.throws(()=>createLocalPlan(s,a,snap));const p=createLocalPlan(s,a,snap,{url,area:83});assert.equal(p.summary.updated,1);
 s.setItem(lk,'https://www.blablalink.com/user?openid='+encodeURIComponent(btoa('29080-999999999')));assert.throws(()=>createLocalPlan(s,a,snap,{url,area:83}));assert.throws(()=>commitLocalPlan(s,p));
 s.setItem(lk,url);s.setItem(mk,JSON.stringify({areaId:81}));assert.throws(()=>createLocalPlan(s,a,snap,{url,area:83}));
});

test('new versioned public sync page is default; old path redirects',()=>{
 const old=readFileSync(new URL('../private-api-preview.html',import.meta.url),'utf8');
 const page=readFileSync(new URL('../profile-sync-v1569.html',import.meta.url),'utf8');
 assert.ok(old.includes('profile-sync-v1569.html'));assert.ok(page.includes('id="profileURL"'));assert.ok(page.includes('id="publicConnect"'));assert.ok(page.includes('profile-sync-ui-v1569.mjs'));assert.ok(page.indexOf('id="publicConnect"')<page.indexOf('id="connect"'));
});

test('main sync opens native modal using same verified public route and backup-protected apply',()=>{const main=readFileSync(new URL('../index.html',import.meta.url),'utf8');const modal=readFileSync(new URL('../profile-sync-modal-v1580.mjs',import.meta.url),'utf8');assert.ok(main.includes('window.__NIKKE_TEST_SYNC_REFRESH__'));assert.ok(modal.includes('window.openPrivateSyncModal='));for(const marker of ["'/public-sync-preview'","validatePreview(payload)","createOwnershipPlan(localStorage,account","commitLocalPlan(localStorage,plan)","restoreLocalBackup(localStorage,target)","bl-direct-modal"])assert.ok(modal.includes(marker),marker);assert.ok(!modal.includes('location.href='));assert.ok(!modal.includes('nikke-api.pages.dev'));for(const marker of ['blBackupOk','blTabsOk','blReview','blApply','backupDocument'])assert.ok(!modal.includes(marker),marker);assert.ok(modal.indexOf('if(!prepare)')<modal.indexOf('commitLocalPlan(localStorage,plan)'));assert.ok(modal.includes('before.some(([k,v])=>localStorage.getItem(k)!==v)'));});

test('automatic commit creates backup before any account changes and refuses quota failure',()=>{const s=fakeStorage(),a='계정1',suffix=encodeURIComponent(a),rk='nikkeGearManagerV6_account_'+suffix,bk='nikke_private_local_backup_v1_'+suffix;s.setItem(rk,JSON.stringify([{'이름':'라피'}]));const original=s.getItem(rk),plan=createLocalPlan(s,a,validatePreview(fixture())),set=s.setItem;s.setItem=(k,v)=>{if(k===bk)throw Error('quota');set(k,v);};assert.throws(()=>commitLocalPlan(s,plan));assert.equal(s.getItem(rk),original);s.setItem=set;commitLocalPlan(s,plan);assert.equal(JSON.parse(s.getItem(bk)).before[0][1],original);assert.equal(restoreLocalBackup(s,a),true);assert.equal(s.getItem(rk),original);});

import {createOwnershipPlan} from '../private-api-ownership-v1572.mjs';
import {CODE_NAMES} from '../private-api-ownership-catalog-v1572.mjs';
function verifiedOwnershipFixture(){const p=fixture();p.updates[0].name_code='3001';return validatePreview(p);}
test('verified local codes can classify missing known characters even with unknown 9999; unused and unknown rows retained',()=>{
 const s=fakeStorage(),a='계정1',k=encodeURIComponent(a),rk='nikkeGearManagerV6_account_'+k,uk='nikke_unowned_characters_v1_'+k,unused='nikke_unused_characters_v3_'+k,owned='nikke_synced_owned_characters_v1_'+k;
 const rows=[{'이름':'라피'},{'이름':'아니스','돌파':3,'스킬1':10,'머리_옵1':'공증','머리_옵1값':11.11,__nikkeSyncedOwned:true},{'이름':'네온','돌파':2},{'이름':'미식별 신규','돌파':2,__nikkeSyncedOwned:true}];
 s.setItem(rk,JSON.stringify(rows));s.setItem(unused,JSON.stringify(['네온']));s.setItem(owned,JSON.stringify(['아니스','미식별 신규']));
 const plan=createOwnershipPlan(s,a,verifiedOwnershipFixture(),null);assert.equal(plan.summary.ownership_applied,true);assert.equal(plan.summary.ownership_verified_count,3);assert.equal(plan.summary.ownership_unverified_count,1);assert.equal(plan.summary.new_unowned_count,1);
 commitLocalPlan(s,plan);const r=JSON.parse(s.getItem(rk));assert.equal(r[0].__nikkeSyncedOwned,true);assert.equal(r[1].__nikkeSyncedOwned,false);assert.equal(r[1]['돌파'],0);assert.equal(r[1]['머리_옵1'],null);assert.deepEqual(JSON.parse(s.getItem(uk)),['아니스']);assert.deepEqual(JSON.parse(s.getItem(unused)),['네온']);assert.deepEqual(r[3],rows[3]);assert.deepEqual(JSON.parse(s.getItem(owned)),['미식별 신규','라피']);assert.equal(restoreLocalBackup(s,a),true);assert.deepEqual(JSON.parse(s.getItem(rk)),rows);
});
test('code/name mismatch or incomplete code set never performs negative ownership',()=>{const s=fakeStorage(),a='계정1',rk='nikkeGearManagerV6_account_'+encodeURIComponent(a);s.setItem(rk,JSON.stringify([{'이름':'라피'},{'이름':'아니스','돌파':3}]));for(const snap of [validatePreview(fixture()),{...verifiedOwnershipFixture(),total:3}]){const p=createOwnershipPlan(s,a,snap,null);assert.equal(p.summary.ownership_applied,false);assert.equal(JSON.parse(p.after[0][1])[1]['돌파'],3);}});
test('known unresolved code is never cleared and catalog has distinct Sakura identities',()=>{const s=fakeStorage(),a='계정1',rk='nikkeGearManagerV6_account_'+encodeURIComponent(a);s.setItem(rk,JSON.stringify([{'이름':'라피'},{'이름':'아니스','돌파':3},{'이름':'사쿠라'},{'이름':'스즈하라 사쿠라'}]));const snap=verifiedOwnershipFixture();snap.unresolved=['3005'];const p=createOwnershipPlan(s,a,snap,null);assert.equal(JSON.parse(p.after[0][1])[1]['돌파'],3);assert.equal(p.summary.ownership_unverified_count,1);assert.equal(CODE_NAMES['1012'],'사쿠라');assert.equal(CODE_NAMES['3015'],'사쿠라 (SR)');assert.equal(Object.hasOwn(CODE_NAMES,'9999'),false);});

import {extendPlanWithLevels} from '../private-api-local-apply.mjs';
test('account linkage, selected-region levels and equipment are backed up and restored together',()=>{
 const s=fakeStorage(),a='계정1',k=encodeURIComponent(a),rk='nikkeGearManagerV6_account_'+k,lk='nikke_bl_profile_url_'+k,mk='nikkeBlSyncMeta_'+k,lv='nikke_gm_calculator_levels_v1_'+k;
 const url='https://www.blablalink.com/user?openid='+encodeURIComponent(btoa('29080-123456789')),id=new URL(url).searchParams.get('openid'),source={url,area:81};s.setItem(rk,JSON.stringify([{'이름':'라피'}]));s.setItem(lk,url);s.setItem(mk,JSON.stringify({areaId:81}));const old=JSON.stringify({account:a,areaId:81,profileId:id,synchroLevel:700,outpostLevel:740});s.setItem(lv,old);
 const p=extendPlanWithLevels(s,createOwnershipPlan(s,a,verifiedOwnershipFixture(),source),source,{area_id:81,status:'available',synchro_level:703,outpost_battle_level:null});assert.equal(p.before.length,6);commitLocalPlan(s,p);assert.equal(JSON.parse(s.getItem(lv)).synchroLevel,703);assert.equal(JSON.parse(s.getItem(lv)).outpostLevel,740);assert.equal(JSON.parse(s.getItem(mk)).areaId,81);assert.equal(restoreLocalBackup(s,a),true);assert.equal(s.getItem(lv),old);
 for(const levels of [{area_id:83,status:'available',synchro_level:900},{area_id:81,status:'private',synchro_level:900},undefined]){const q=extendPlanWithLevels(s,createOwnershipPlan(s,a,verifiedOwnershipFixture(),source),source,levels);assert.equal(q.after[5][1],old);}
});
test('first successful sync records profile and region without inventing missing levels',()=>{const s=fakeStorage(),a='계정1',k=encodeURIComponent(a),rk='nikkeGearManagerV6_account_'+k;s.setItem(rk,JSON.stringify([{'이름':'라피'}]));const url='https://www.blablalink.com/user?openid='+encodeURIComponent(btoa('29080-123456789')),source={url,area:81};const p=extendPlanWithLevels(s,createOwnershipPlan(s,a,verifiedOwnershipFixture(),source),source,null);commitLocalPlan(s,p);assert.equal(s.getItem('nikke_bl_profile_url_'+k),url);assert.equal(s.getItem('nikke_gm_calculator_levels_v1_'+k),null);restoreLocalBackup(s,a);assert.equal(s.getItem('nikke_bl_profile_url_'+k),null);});

test('first sync to an unvisited secondary account uses explicit baseline and restores absent original keys',()=>{
 const s=fakeStorage(),a='계정2',k=encodeURIComponent(a),rk='nikkeGearManagerV6_account_'+k,uk='nikke_unowned_characters_v1_'+k;
 const url='https://www.blablalink.com/user?openid='+encodeURIComponent(btoa('29080-123456789')),source={url,area:81};
 const snap=verifiedOwnershipFixture(),fresh=[{'이름':'라피'},{'이름':'아니스'}];
 assert.throws(()=>createOwnershipPlan(s,a,snap,source));
 const p=extendPlanWithLevels(s,createOwnershipPlan(s,a,snap,source,fresh),source,null);
 assert.equal(s.getItem(rk),null);assert.equal(s.getItem(uk),null);
 assert.equal(p.summary.ownership_applied,true);commitLocalPlan(s,p);assert.deepEqual(JSON.parse(s.getItem(uk)),['아니스']);assert.equal(JSON.parse(s.getItem(rk))[0].__nikkeSyncedOwned,true);
 assert.equal(restoreLocalBackup(s,a),true);assert.equal(s.getItem(rk),null);assert.equal(s.getItem(uk),null);
 s.setItem(rk,'invalid json');assert.throws(()=>createOwnershipPlan(s,a,snap,source,fresh));assert.equal(s.getItem(rk),'invalid json');
});
test('failed second sync preserves previous successful recovery point',()=>{
 const s=fakeStorage(),a='계정1',k=encodeURIComponent(a),rk='nikkeGearManagerV6_account_'+k,uk='nikke_unowned_characters_v1_'+k,bk='nikke_private_local_backup_v1_'+k;
 const original=JSON.stringify([{'이름':'라피','돌파':0}]);s.setItem(rk,original);
 const first=createLocalPlan(s,a,validatePreview(fixture()));commitLocalPlan(s,first);const firstBackup=s.getItem(bk),firstRows=s.getItem(rk);
 const changed=fixture();changed.updates[0].grade=2;
 const second=createLocalPlan(s,a,validatePreview(changed));const set=s.setItem;
 s.setItem=(key,value)=>{if(key===uk)throw Error('quota');set(key,value);};
 assert.throws(()=>commitLocalPlan(s,second));assert.equal(s.getItem(rk),firstRows);assert.equal(s.getItem(bk),firstBackup);
 s.setItem=set;assert.equal(restoreLocalBackup(s,a),true);assert.equal(s.getItem(rk),original);
});
test('fresh account baseline is read-only and limited to secondary ordinary accounts',()=>{
 const main=readFileSync(new URL('../index.html',import.meta.url),'utf8'),modal=readFileSync(new URL('../profile-sync-modal-v1580.mjs',import.meta.url),'utf8');
 const start=main.indexOf('window.__NIKKE_TEST_FRESH_SYNC_ROWS__=account=>{'),end=main.indexOf('window.__NIKKE_TEST_SYNC_REFRESH__=',start);
 assert.ok(start>=0&&end>start);const fn=main.slice(start,end);assert.ok(fn.includes('account===ACCOUNTS[0]'));assert.ok(fn.includes('return createFreshAccountData()'));assert.ok(!fn.includes('setItem('));assert.ok(modal.includes('window.__NIKKE_TEST_FRESH_SYNC_ROWS__?.(account)'));
});

import vm from 'node:vm';
function calculatorBridgeFixture(){
 const full=readFileSync(new URL('../syncro-calculator.js',import.meta.url),'utf8');
 const start=full.indexOf('  function validImportedLevel('),end=full.lastIndexOf('  render();');
 assert.ok(start>=0&&end>start);
 const storage=fakeStorage(),parent={},state={current:703,outpost:747,goal:900,ownedUnits:[7,8,9]},inputs={current:{value:'703'},outpost:{value:'747'}};
 const note={textContent:''},window={addEventListener(type,fn){this.handler=fn;}};
 const active='nikke_active_account_v1',scope='scope';
 storage.setItem(active,'계정1');storage.setItem(scope,JSON.stringify({account:'계정1',areaId:81,profileId:'a'}));
 const context={state,defaults:()=>({current:200,outpost:100}),localStorage:storage,accountLevelScopeKey:scope,storageKey:'calc',window,parent,location:{origin:'https://example.test'},render(){inputs.current.value=String(state.current);inputs.outpost.value=String(state.outpost);},update(){},el:()=>note,root:{querySelector:s=>s.includes('"current"')?inputs.current:inputs.outpost}};
 vm.runInNewContext(full.slice(start,end),context);
 return {state,storage,inputs,note,active,scope,send(data,origin='https://example.test',source=parent){window.handler({origin,source,data});}};
}
test('calculator account switch with partial levels resets only missing foreign level, keeps goal/resources',()=>{
 const f=calculatorBridgeFixture();f.storage.setItem(f.active,'계정2');
 f.send({type:'nikke-gm-calculator-levels',account:'계정2',baseline:{account:'계정2',areaId:83,profileId:'b',synchroLevel:450,outpostLevel:null}});
 assert.equal(f.state.current,450);assert.equal(f.state.outpost,100);assert.equal(f.state.goal,900);assert.deepEqual(f.state.ownedUnits,[7,8,9]);
 f.state.outpost=410;
 f.send({type:'nikke-gm-calculator-levels',account:'계정2',baseline:{account:'계정2',areaId:83,profileId:'b',synchroLevel:451,outpostLevel:null}});
 assert.equal(f.state.current,451);assert.equal(f.state.outpost,410);
});
test('calculator ignores stale account response, foreign origin and foreign window',()=>{
 const f=calculatorBridgeFixture();f.storage.setItem(f.active,'계정2');
 const old={type:'nikke-gm-my-synchro',account:'계정1',synchroLevel:999,outpostLevel:799};
 f.send(old);f.send({...old,account:'계정2'},'https://other.test');f.send({...old,account:'계정2'},'https://example.test',{});
 assert.equal(f.state.current,703);assert.equal(f.state.outpost,747);
 f.send({type:'nikke-gm-my-synchro',account:'계정2',areaId:83,profileId:'b',outpostLevel:400});
 assert.equal(f.state.current,200);assert.equal(f.state.outpost,400);assert.equal(f.inputs.current.value,'200');assert.equal(f.inputs.outpost.value,'400');assert.equal(f.state.goal,900);
});
test('calculator clears imported levels after profile unlink or rollback to absent baseline, preserves other settings',()=>{
 const f=calculatorBridgeFixture();f.send({type:'nikke-gm-calculator-levels',account:'계정1',baseline:null});
 assert.equal(f.state.current,200);assert.equal(f.state.outpost,100);assert.equal(f.state.goal,900);assert.deepEqual(f.state.ownedUnits,[7,8,9]);
 f.state.current=222;f.send({type:'nikke-gm-calculator-levels',account:'계정1',baseline:null});assert.equal(f.state.current,222);
});
test('own API refresh triggers active skill and wishlist views and uses new calculator cache versions',()=>{
 const main=readFileSync(new URL('../index.html',import.meta.url),'utf8'),calc=readFileSync(new URL('../syncro-calculator.html',import.meta.url),'utf8');
 const start=main.indexOf('window.__NIKKE_TEST_SYNC_REFRESH__=account=>{'),end=main.indexOf('function openExcludeCharacterModal',start);
 assert.ok(start>=0&&end>start);const code=main.slice(start,end);
 assert.ok(code.includes('if(account!==activeAccount)return;'));assert.ok(code.includes('window.__NIKKE_GM_REFRESH_SKILL_STATUS__?.(account)'));assert.ok(code.includes('window.renderWishlist()'));assert.ok(main.includes('syncro-calculator.html?v=1575'));assert.ok(calc.includes('syncro-calculator.js?v=1575'));
});

test('confirmed relink resets foreign player stats and level cache, preserves exclusion preference, and restores original account',()=>{
 const s=fakeStorage(),a='계정1',k=encodeURIComponent(a),rk='nikkeGearManagerV6_account_'+k,uk='nikke_unowned_characters_v1_'+k,ok='nikke_synced_owned_characters_v1_'+k,lk='nikke_bl_profile_url_'+k,mk='nikkeBlSyncMeta_'+k,lv='nikke_gm_calculator_levels_v1_'+k,unused='nikke_unused_characters_v3_'+k;
 const url=n=>'https://www.blablalink.com/user?openid='+encodeURIComponent(btoa('29080-'+n));
 s.setItem(rk,JSON.stringify([{'이름':'라피','스킬1':5,'전투력':999999,'호감도':40,'콘솔_공용':300,'큐브':'old','머리_기업장비':'TETRA',__nikkeSyncedOwned:true},{'이름':'아니스','돌파':3},{'이름':'미식별','돌파':3,__nikkeSyncedOwned:true}]));
 s.setItem(ok,JSON.stringify(['라피','미식별']));s.setItem(uk,'[]');s.setItem(unused,JSON.stringify(['아니스']));s.setItem(lk,url(123456789));s.setItem(mk,JSON.stringify({areaId:81,oldProfileField:42}));s.setItem(lv,JSON.stringify({account:a,areaId:81,profileId:new URL(url(123456789)).searchParams.get('openid'),synchroLevel:703}));
 const original=[rk,uk,ok,lk,mk,lv,unused].map(key=>[key,s.getItem(key)]);
 const source={url:url(987654321),area:81};
 assert.throws(()=>createOwnershipPlan(s,a,verifiedOwnershipFixture(),source));
 const approved={...source,replaceConfirmed:true};
 assert.throws(()=>createOwnershipPlan(s,a,validatePreview(fixture()),approved));
 const plan=extendPlanWithLevels(s,createOwnershipPlan(s,a,verifiedOwnershipFixture(),approved),approved,null);
 assert.equal(plan.summary.profile_replaced,true);
 commitLocalPlan(s,plan);
 const rows=JSON.parse(s.getItem(rk));assert.equal(rows[0]['스킬1'],10);assert.equal(rows[0]['전투력'],0);assert.equal(rows[0]['호감도'],0);assert.equal(rows[0]['콘솔_공용'],null);assert.equal(rows[0]['큐브'],null);assert.equal(rows[0]['머리_기업장비'],'');assert.equal(rows[2]['돌파'],0);assert.notEqual(rows[2].__nikkeSyncedOwned,true);
 assert.deepEqual(JSON.parse(s.getItem(ok)),['라피']);assert.equal(s.getItem(lv),null);assert.equal(s.getItem(lk),source.url);assert.equal(JSON.parse(s.getItem(mk)).oldProfileField,undefined);assert.equal(s.getItem(unused),original[6][1]);
 assert.equal(restoreLocalBackup(s,a),true);for(const [key,value] of original)assert.equal(s.getItem(key),value);
});

test('native sync applies without replacement prompt and closes only after successful save and refresh',()=>{const modal=readFileSync(new URL('../profile-sync-modal-v1580.mjs',import.meta.url),'utf8');const query=modal.slice(modal.indexOf('async function query(prepare)'));assert.ok(!query.includes('confirm('));assert.ok(query.includes('source.replaceConfirmed=true'));assert.ok(query.includes('completed=true;'));assert.ok(query.includes('setBusy(false);if(completed)close();'));assert.ok(query.indexOf('completed=true;')>query.indexOf('window.__NIKKE_TEST_SYNC_REFRESH__(account)'));});

test('new catalog characters have exact names and old inactive slot gets missing rows without sample stats',()=>{const s=fakeStorage(),a='계정2',rk='nikkeGearManagerV6_account_'+encodeURIComponent(a);s.setItem(rk,JSON.stringify([{'이름':'라피','전투력':100}]));const p=fixture();p.updates[0].name='브래디 : 산타 슈톨렌';p.updates[0].name_code='5189';p.ownedNames=[p.updates[0].name];const source={url:'https://www.blablalink.com/user?openid='+encodeURIComponent(btoa('29080-123456789')),area:81};const plan=createOwnershipPlan(s,a,validatePreview(p),source,[{'이름':'라피'},{'이름':'브래디 : 산타 슈톨렌','전투력':999999,'호감도':40}]);const rows=JSON.parse(plan.after[0][1]);assert.equal(rows[1].__nikkeSyncedOwned,true);assert.equal(rows[1]['전투력'],0);assert.equal(rows[1]['호감도'],0);assert.equal(CODE_NAMES['5188'],'스카이');assert.equal(CODE_NAMES['5189'],'브래디 : 산타 슈톨렌');assert.equal(CODE_NAMES['5190'],'키리 : 블라인드 루돌프');assert.equal(Object.keys(CODE_NAMES).length,209);});

test('all 209 public codes have exactly one corresponding main-page roster entry and new entries have pedia images',()=>{
 const main=readFileSync(new URL('../index.html',import.meta.url),'utf8'),p=JSON.parse(readFileSync(new URL('../assets/nikke-pedia-master.json',import.meta.url),'utf8'));
 const i=main.indexOf('const RAW = ['),end=main.indexOf('];',i);
 const raw=JSON.parse(main.slice(i+12,end+1).replaceAll(':NaN',':null'));
 const j=main.indexOf('const NIKKE_NEW_ROSTER_META=['),k=main.indexOf('];',j);
 const added=[...main.slice(j,k).matchAll(/이름:'([^']+)'/g)].map(x=>x[1]);
 const norm=n=>String(n).normalize('NFKC').toLowerCase().replace(/[^\p{L}\p{N}]/gu,'');
 const roster=new Set([...raw.map(x=>x['이름']),...added].map(norm));
 assert.equal(roster.size,209);
 for(const [code,name] of Object.entries(CODE_NAMES)){
  const canonical=code==='3015'?'스즈하라 사쿠라':name;
  assert.ok(roster.has(norm(canonical)),code+' '+name);
 }
 for(const name of ['스카이','브래디 : 산타 슈톨렌','키리 : 블라인드 루돌프'])assert.equal(p.filter(x=>x.name===name&&x.image).length,1);
});

test('explicit unequipped slot clears stale manufacturer level and options; contradictory slot rejected',()=>{
 const snapshot=validatePreview(fixture()),head=snapshot.rows[0].parts[0];head.tier=0;head.level=null;head.corporation=null;head.options=[1,2,3].map(line=>({line,status:'empty'}));
 const baseline={rows:[{'이름':'라피','머리_티어':10,'머리_레벨':5,'머리_기업장비':'TETRA','머리_옵1':'공증','머리_옵1값':14.63}],unused:[],unowned:[]};
 const row=stageSandbox(snapshot,baseline).rows[0];assert.equal(row['머리_티어'],0);assert.equal(row['머리_레벨'],0);assert.equal(row['머리_기업장비'],'');assert.equal(row['머리_옵1'],null);assert.equal(row['공증(%)'],43.89);
 head.level=5;assert.throws(()=>stageSandbox(snapshot,baseline));head.level=0;head.options[0]={line:1,status:'decoded',name:'공증',percent:14.63};assert.throws(()=>stageSandbox(snapshot,baseline));
});
