// Build a production-base candidate ONLY in a separate local checkout.
// Does not push, deploy, or write to any live site.
import {readFileSync,writeFileSync,copyFileSync,existsSync} from 'node:fs';
import {resolve,join} from 'node:path';
import {execFileSync} from 'node:child_process';
const source=resolve(process.cwd()),dest=resolve(process.argv[2]||'release-candidate');
if(dest===source||!existsSync(join(dest,'.git')))throw Error('Separate production checkout required');
const base='eea8260fc6c752bc2caa9466e37027795b63af82';
const head=execFileSync('git',['-C',dest,'rev-parse','HEAD'],{encoding:'utf8'}).trim();
if(head!==base)throw Error('Production baseline has changed; re-review required');
if(execFileSync('git',['-C',dest,'status','--porcelain'],{encoding:'utf8'}).trim())throw Error('Candidate checkout must be clean');
const read=(root,p)=>readFileSync(join(root,p),'utf8'),write=(p,s)=>writeFileSync(join(dest,p),s);
function once(s,a,b){if(s.split(a).length!==2)throw Error('Expected exactly one marker: '+a);return s.replace(a,b);}
const test=read(source,'index.html'),original=read(dest,'index.html');
const begin=test.indexOf('window.__NIKKE_TEST_SYNC_ACCOUNTS__='),end=test.indexOf('function openExcludeCharacterModal',begin);
if(begin<0||end<=begin)throw Error('Missing tested sync hooks');
const hooks=test.slice(begin,end).trim();
let index=original;
index=once(index,"EMBEDDED_VERSION='1.564'","EMBEDDED_VERSION='1.587'");
index=once(index,'onclick="openBlablalinkSyncGuide()"','onclick="window.openPrivateSyncModal()"');
index=once(index,'<script src="account-level-sync.js?v=1.539"></script><script src="scriptless-sync.js?v=20261128-ownership3"></script><script src="profile-import-button.js?v=20261128-roster2"></script>','<script src="account-level-sync-own-v1578.js"></script><script type="module" src="profile-sync-modal-v1582.mjs"></script>');
index=once(index,'function openExcludeCharacterModal(){',hooks+'\n\nfunction openExcludeCharacterModal(){');
index=once(index,'syncro-calculator.html?v=1546','syncro-calculator.html?v=1581');
const newRows=test.slice(test.indexOf('const NIKKE_NEW_ROSTER_META=['),test.indexOf("  {이름:'마리안 : 퀸'",test.indexOf('const NIKKE_NEW_ROSTER_META=['))).split('\n').slice(1).join('\n');
if(!newRows.includes('브래디 : 산타 슈톨렌')||!newRows.includes('스카이')||!newRows.includes('키리 : 블라인드 루돌프'))throw Error('New roster metadata missing');
index=once(index,'const NIKKE_NEW_ROSTER_META=[','const NIKKE_NEW_ROSTER_META=[\n'+newRows.trimEnd()+'\n');
for(const name of ['마리안 : 퀸','라푼젤 : 생츄어리','홍련 : 신살'])index=once(index,"  {이름:'"+name+"',기업:","  {이름:'"+name+"',희귀도:'SSR',기업:");
index=index.replace(/nikke-pedia-master\.json\?v=\d+/g,'nikke-pedia-master.json?v=1581');
// Preserve production-specific scripts, only refresh the public catalog cache key.
for(const [p,old] of [['pedia.js','1058'],['skill-status.js','1.16']]){
 const originalScript=read(dest,p);
 write(p,originalScript.replace(/nikke-pedia-master\.json\?v=\d+/g,'nikke-pedia-master.json?v=1581'));
}
// Port only the tested missing-skill fallback, not the rest of test pedia.js.
const pedia=read(dest,'pedia.js'),testPedia=read(source,'pedia.js');
const startSkill='    const apiItem=pediaItems.find(item=>item.apiId',endSkill='    const skills=detail?.details?.skills;';
const ps=pedia.indexOf(startSkill),pe=pedia.indexOf(endSkill,ps),ts=testPedia.indexOf(startSkill),te=testPedia.indexOf(endSkill,ts);
if(ps<0||pe<=ps||ts<0||te<=ts)throw Error('Pedia fallback markers missing');
let revisedPedia=pedia.slice(0,ps)+testPedia.slice(ts,te)+pedia.slice(pe);
revisedPedia=once(revisedPedia,'const LIMITED_PEDIA_NAMES = new Set([','const LIMITED_PEDIA_NAMES = new Set([\n  "브래디 : 산타 슈톨렌",\n  "키리 : 블라인드 루돌프",');
revisedPedia=once(revisedPedia,'const DISTRIBUTION_PEDIA_NAMES = new Set([','const DISTRIBUTION_PEDIA_NAMES = new Set([\n  "라푼젤 : 생츄어리",');
revisedPedia=once(revisedPedia,"rarity:String(skill?.r??'').trim().toUpperCase()","rarity:String(skill?.r??raw?.['희귀도']??'').trim().toUpperCase()");
write('pedia.js',revisedPedia);
let wishlist=read(dest,'wishlist.js');
wishlist=once(wishlist,'  const WISHLIST_EXCLUDED_NAMES = new Set([','  const WISHLIST_EXCLUDED_NAMES = new Set([\n    "브래디 : 산타 슈톨렌",\n    "키리 : 블라인드 루돌프",\n    "라푼젤 : 생츄어리",');
const rarityMarker="        if(!map.size) throw new Error('등급 데이터가 비어 있습니다.');";
const testWishlist=read(source,'wishlist.js'),rs=testWishlist.indexOf(rarityMarker),re=testWishlist.indexOf('        nikkeRarityMap = map;',rs);
if(rs<0||re<=rs)throw Error('Rarity fallback markers missing');
wishlist=once(wishlist,rarityMarker,testWishlist.slice(rs,re).trimEnd());
write('wishlist.js',wishlist);
const oldPedia=JSON.parse(read(dest,'assets/nikke-pedia-master.json')),newPedia=JSON.parse(read(source,'assets/nikke-pedia-master.json'));
for(const name of ['스카이','브래디 : 산타 슈톨렌','키리 : 블라인드 루돌프']){
 const row=newPedia.find(x=>x.name===name);if(!row)throw Error('Missing pedia row '+name);
 if(!oldPedia.some(x=>x.name===name))oldPedia.push(row);
}
write('assets/nikke-pedia-master.json',JSON.stringify(oldPedia,null,2)+'\n');

for(const s of ['wishlist.js?v=3.24','pedia.js?v=1058','skill-status.js?v=1.16','overload-tools.js?v=1.562'])if(!index.includes(s))throw Error('Production module changed: '+s);
index=once(index,'pedia.js?v=1058','pedia.js?v=1586');index=once(index,'skill-status.js?v=1.16','skill-status.js?v=1581');index=once(index,'wishlist.js?v=3.24','wishlist.js?v=1586');
const files=['private-api-preview-validator.mjs','private-api-connection.mjs','private-api-local-apply.mjs','private-api-sandbox.mjs','private-api-ownership-v1572.mjs','private-api-ownership-catalog-v1572.mjs'];
for(const p of files){if(existsSync(join(dest,p)))throw Error('Unexpected existing file '+p);copyFileSync(join(source,p),join(dest,p));}
let modal=read(source,'profile-sync-modal-v1582.mjs');
// Public production UI keeps rollback, but does not advertise administrator-only tools.
modal=once(modal,'<p><a class="bl-direct-admin" href="https://nikke-private-api.nikke-profile-verify.workers.dev/public-service-admin" target="_blank" rel="noopener noreferrer">관리자 공개·비공개 검증</a></p><p><a class="bl-direct-admin" href="./profile-sync-v1569.html" target="_blank" rel="noopener noreferrer">상세 조회 및 관리자 전용 화면</a></p>','');
write('profile-sync-modal-v1582.mjs',modal);
write('account-level-sync-own-v1578.js',read(source,'account-level-sync.js'));
const calc=read(dest,'syncro-calculator.js'),testCalc=read(source,'syncro-calculator.js'),marker='  function validImportedLevel(';
const pi=calc.indexOf(marker),ti=testCalc.indexOf(marker);
if(pi<0||ti<0)throw Error('Calculator bridge marker not found');
// Keep all production calculation formulas and storage keys; replace only message handling tail.
write('syncro-calculator.js',calc.slice(0,pi)+testCalc.slice(ti));
write('syncro-calculator.html',once(read(dest,'syncro-calculator.html'),'syncro-calculator.js?v=1546','syncro-calculator.js?v=1581'));
write('index.html',index);
console.log('Candidate built on pinned production commit; existing wishlist/pedia/skills/overload assets and calculator formulas retained.');
console.log(execFileSync('git',['-C',dest,'status','--short'],{encoding:'utf8'}));
