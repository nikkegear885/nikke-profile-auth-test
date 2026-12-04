import {validatePreview} from './private-api-preview-validator.mjs?v=2';
import {WORKER_ORIGIN,acceptConnectionMessage} from './private-api-connection.mjs?v=1';
import {createLocalPlan,backupDocument,commitLocalPlan,restoreLocalBackup} from './private-api-local-apply.mjs?v=2';
const $=id=>document.getElementById(id);
let snapshot=null,publicSource=null,publicBusy=false;
const areas={81:'일본 (JP)',82:'북미 (NA)',83:'한국 (KR)',84:'글로벌',85:'동남아'};
function render(){
 const row=snapshot?.rows[Number($('character').value)];
 $('parts').replaceChildren();$('name').textContent=row?.name||'';if(!row){$('skills').textContent='';return;}
 const fmt=v=>v===null?'미확인':String(v);
 $('skills').textContent='돌파 '+fmt(row.grade)+' / 코강 '+fmt(row.core)+' · 스킬 '+row.skills.map(fmt).join(' / ');
 $('parts').className='parts';
 for(const g of row.parts){
  const card=document.createElement('article');card.className='part';
  const title=document.createElement('h3');title.textContent=(g.part==='다리'?'신발':g.part)+' · '+(g.tier===null?'티어 미확인':g.tier+'T')+' / Lv.'+fmt(g.level);card.append(title);
  for(const o of g.options){const line=document.createElement('div');const a=document.createElement('span'),b=document.createElement('strong');a.textContent=o.line+'번 · '+(o.status==='empty'?'빈 옵션':o.name);b.textContent=o.status==='empty'?'—':o.percent.toFixed(2)+'% · T'+o.tier;line.append(a,b);card.append(line);}
  $('parts').append(card);
 }
}
$('character').addEventListener('change',render);
let connection=null;
function closeConnection(){
 if(connection){try{connection.popup.close();}catch{}connection=null;}
 $('connect').disabled=false;
}
function clearPreview(){
 snapshot=null;publicSource=null;localReady=false;invalidateLocal();$('localApply').hidden=true;$('results').hidden=true;$('character').replaceChildren();$('parts').replaceChildren();$('status').textContent='';
}
function showPreview(parsed,allowLocal=false){
  snapshot=parsed;$('status').textContent='검사 통과 · 저장된 계정 데이터 변경 없음';
  $('summary').textContent='서버: '+areas[parsed.area]+'\n보유 '+parsed.total+'명 / 식별 '+parsed.rows.length+'명 / 미식별 '+parsed.unresolved.length+'명\n전체 변환 옵션 '+parsed.totalDecoded+'개 / 빈 옵션 '+parsed.totalEmpty+'개\n화면에서 확인 가능한 옵션 '+parsed.decoded+'개';
  $('warning').textContent=parsed.unresolved.length?'미식별 코드: '+parsed.unresolved.join(', ')+' · 전체 미보유 자동 판정은 보류합니다.':'미식별 캐릭터 없음. 현재 화면은 읽기 전용입니다.';
  parsed.rows.forEach((row,i)=>{const o=document.createElement('option');o.value=String(i);o.textContent=row.name;$('character').append(o);});
  const selected=parsed.rows.findIndex(r=>r.code==='5129');if(selected>=0)$('character').value=String(selected);
  $('results').hidden=false;render();if(allowLocal){localReady=true;openLocal();}
}
function showError(e){
 $('status').textContent='검사 실패 · 기존 데이터 유지: '+(String(e.message||'잘못된 데이터'));
}
$('connect').addEventListener('click',()=>{
 if(publicBusy)return;
 closeConnection();
 const nonce=Array.from(crypto.getRandomValues(new Uint8Array(16)),v=>v.toString(16).padStart(2,'0')).join('');
 const popup=window.open(WORKER_ORIGIN+'/connect#'+nonce,'nikkePrivate_'+nonce,'popup,width=520,height=680');
 if(!popup){$('connectStatus').textContent='팝업이 차단되었습니다. 허용 후 다시 시도해 주세요.';return;}
 clearPreview();
 connection={popup,nonce,ready:false};
 $('connect').disabled=true;$('publicConnect').disabled=true;$('connectStatus').textContent='개인 API 창에서 인증을 진행하세요. 주소창의 도메인을 확인하세요.';
});
window.addEventListener('message',event=>{
 const c=connection;
 if(!acceptConnectionMessage(event,c))return;
 if(event.data.type==='NIKKE_PRIVATE_CONNECT_READY'){
   c.ready=true;c.popup.postMessage({type:'NIKKE_PRIVATE_CONNECT_ACK',nonce:c.nonce},WORKER_ORIGIN);return;
 }
 if(event.data.type==='NIKKE_PRIVATE_CONNECT_RESULT'&&c.ready){
   connection=null;$('connect').disabled=false;$('publicConnect').disabled=false;
   try{
    const parsed=validatePreview(event.data.payload);
    showPreview(parsed,event.data.payload.api_version==='0.2.0-preview'&&event.data.payload.local_partial_apply_allowed===true&&parsed.area===81);$('connectStatus').textContent='직접 조회 완료 · 저장된 일반 계정 데이터 변경 없음';
    c.popup.postMessage({type:'NIKKE_PRIVATE_CONNECT_RECEIVED',nonce:c.nonce},WORKER_ORIGIN);
   }catch(e){showError(e);$('connectStatus').textContent='응답 검증 실패 · 반영하지 않았습니다.';}
 }
});
setInterval(()=>{
 if(connection&&connection.popup.closed){connection=null;$('connect').disabled=false;$('publicConnect').disabled=false;$('connectStatus').textContent='인증 창이 닫혔습니다. 다시 연결할 수 있습니다.';}
},1000);
window.addEventListener('pagehide',closeConnection);
function publicURL(raw){
 const u=new URL(raw.trim()),id=u.searchParams.get('openid');
 if(u.origin!=='https://www.blablalink.com'||u.pathname!=='/user'||u.username||u.password||u.searchParams.getAll('openid').length!==1||!id||!(/^[A-Za-z0-9+/_=-]{12,256}$/.test(id)))throw Error('올바른 BlaBlaLink 공개 프로필 주소를 입력해 주세요.');
 const decoded=atob(id.replace(/-/g,'+').replace(/_/g,'/'));
 if(!/^29080-\d{5,30}$/.test(decoded))throw Error('NIKKE 프로필 주소가 아닙니다.');
 const clean=new URL('https://www.blablalink.com/user');clean.searchParams.set('openid',btoa(decoded));return clean.href;
}
const publicErrors={
 private_roster:'보유 니케 목록이 비공개입니다. 공식 서버에서 조회를 차단했습니다.',
 public_service_not_configured:'공용 조회용 계정 설정이 아직 완료되지 않았습니다.',
 public_service_not_separate:'공용 조회용 계정 분리 설정을 확인해야 합니다.',
 public_service_unverified:'관리자의 공개·비공개 검증 완료 후 사용할 수 있습니다.',
 public_viewer_self_blocked:'조회용 서비스 계정 자체는 공용 동기화에서 제외됩니다.',
 public_roster_changed:'조회 도중 공개 상태 또는 보유 목록이 변경되었습니다. 기존 기록을 유지합니다.',
 service_session_relogin_required:'공용 조회 계정의 인증이 만료되었습니다. 관리자 갱신이 필요합니다.',
 service_session_refresh_failed:'공용 인증 자동 갱신에 실패했습니다.',
 service_session_refresh_rejected:'공식 서버가 갱신된 공용 인증을 거부했습니다.',
 official_auth_required:'공식 API가 인증 없는 요청을 거부했습니다. 서버 측 공식 인증 방식의 추가 검증이 필요합니다.',
 public_roster_unavailable:'공개 보유 니케 목록을 받지 못했습니다. 공개 설정 또는 서버를 확인해 주세요.',
 public_details_unavailable:'공식 API에서 장비 상세 정보를 받지 못했습니다. 기존 기록은 유지됩니다.',
 public_access_unverified:'공식 API에서 공개 보유·장비 데이터 접근을 확인하지 못했습니다. ShiftyPad 공개 설정을 확인해 주세요. 공개 설정이 정상이어도 공식 API가 별도 인증을 요구하면 이 시험 경로는 실패할 수 있습니다.',
 incomplete_public_data:'공개 데이터가 불완전합니다. 기존 계정 데이터는 유지합니다.',
 rate_limited:'조회 횟수 제한에 도달했습니다. 잠시 후 다시 시도해 주세요.',
 public_rate_limit_unconfigured:'공용 조회 서버 설정이 아직 완료되지 않았습니다.',
 upstream_unavailable:'공식 API 연결에 실패했습니다.',
 invalid_profile_or_area:'프로필 주소 또는 서버 선택을 확인해 주세요.'
};
$('publicConnect').addEventListener('click',async()=>{
 if(publicBusy||connection)return;
 let url;try{url=publicURL($('profileURL').value);}catch{$('publicStatus').textContent='올바른 BlaBlaLink 공개 프로필 주소를 입력해 주세요.';return;}
 clearPreview();publicBusy=true;$('publicConnect').disabled=true;$('connect').disabled=true;$('profileURL').disabled=true;$('publicArea').disabled=true;
 $('publicStatus').textContent='공개 프로필을 조회하는 중…';
 const controller=new AbortController(),timer=setTimeout(()=>controller.abort(),120000);
 try{
  const chosen=$('publicArea').value,body={profile_url:url,...(chosen?{area_id:Number(chosen)}:{})};
  const response=await fetch(WORKER_ORIGIN+'/public-sync-preview',{method:'POST',headers:{'Content-Type':'application/json'},body:JSON.stringify(body),credentials:'omit',cache:'no-store',redirect:'error',signal:controller.signal});
  const payload=await response.json();
  if(!response.ok||payload.ok!==true){
   if(payload.error==='multiple_rosters'){
    const options=(Array.isArray(payload.candidates)?payload.candidates:[]).filter(x=>Object.hasOwn(areas,x.area_id));
    throw Error('여러 서버가 확인되었습니다. 실제 서버를 직접 선택하세요. '+options.map(x=>areas[x.area_id]+' '+x.character_count+'명').join(' / '));
   }
   const checks=(Array.isArray(payload.checks)?payload.checks:[]).filter(x=>Object.hasOwn(areas,x.area_id)).slice(0,5).map(x=>areas[x.area_id]+': HTTP '+(x.http_status??'미확인')+' / 코드 '+(x.code??'미확인'));
   throw Error((publicErrors[payload.error]||'공개 조회에 실패했습니다. (HTTP '+response.status+')')+'\n진단: '+String(payload.error||'unknown')+(checks.length?'\n'+checks.join('\n'):'')+(Number.isSafeInteger(payload.detail_code)?'\n상세 코드 '+payload.detail_code:''));
  }
  if(payload.api_version!=='0.2.1-public-beta'||payload.local_partial_apply_allowed!==true)throw Error('공개 조회 응답 검증 실패');
  const parsed=validatePreview(payload);if(chosen&&Number(chosen)!==parsed.area)throw Error('요청 서버와 응답 서버가 일치하지 않습니다.');
  publicSource={url,area:parsed.area};
  showPreview(parsed,true);$('publicStatus').textContent='공개 프로필 조회 완료 · 계정 반영 전 검증 통과';
  if(payload.access_mode==='owner_public_pilot'){
   const probe=payload.public_visibility_probe;
   $('publicStatus').textContent+='\n관리자 공개 프로필 시험 조회 성공 · 다른 계정 자동 인증은 아직 검증 중';
   if(probe&&Array.isArray(probe.flags)&&Array.isArray(probe.schema)){
    const d=document.createElement('details'),summary=document.createElement('summary'),pre=document.createElement('pre');
    summary.textContent='공개 여부 진단 정보 (개발용)';pre.style.whiteSpace='pre-wrap';pre.textContent=JSON.stringify({flags:probe.flags,schema:probe.schema},null,2);
    d.append(summary,pre);$('publicStatus').append(d);
   }
  }

 }catch(e){$('publicStatus').textContent=e.name==='AbortError'?'조회 시간 초과. 기존 데이터 유지.':String(e.message||'조회 실패');}
 finally{clearTimeout(timer);publicBusy=false;$('publicConnect').disabled=false;$('connect').disabled=false;$('profileURL').disabled=false;$('publicArea').disabled=false;}
});
for(const id of ['profileURL','publicArea'])$(id).addEventListener('change',()=>{if(publicSource){clearPreview();$('publicStatus').textContent='프로필 또는 서버가 변경되었습니다. 다시 조회하세요.';}});



let localReady=false,localPlan=null,downloaded=false;
function invalidateLocal(){
 localPlan=null;downloaded=false;$('backupConfirmed').checked=false;$('tabsClosed').checked=false;
 $('downloadBackup').disabled=true;$('applyLocal').disabled=true;$('localStatus').textContent='';$('localSaved').textContent='';
}
function openLocal(){
 invalidateLocal();const s=$('localAccount');s.replaceChildren();
 const placeholder=document.createElement('option');placeholder.value='';placeholder.textContent='대상 계정을 직접 선택하세요';s.append(placeholder);
 try{const a=JSON.parse(localStorage.getItem('nikke_account_names_v1')||'["계정1","계정2"]');if(Array.isArray(a))for(const n of a){if(typeof n!=='string'||!n||localStorage.getItem('nikkeGearManagerV6_account_'+encodeURIComponent(n))===null)continue;const o=document.createElement('option');o.value=n;o.textContent=n;s.append(o);}}catch{}
 $('localApply').hidden=false;
}
function checkApplyButton(){
 $('applyLocal').disabled=!(localReady&&localPlan&&downloaded&&$('backupConfirmed').checked&&$('tabsClosed').checked&&localPlan.account===$('localAccount').value);
}
$('localAccount').addEventListener('change',invalidateLocal);
$('backupConfirmed').addEventListener('change',checkApplyButton);
$('tabsClosed').addEventListener('change',checkApplyButton);
$('planLocal').addEventListener('click',()=>{
 invalidateLocal();
 try{
  if(!localReady)throw Error('직접 조회가 필요합니다.');
  localPlan=createLocalPlan(localStorage,$('localAccount').value,snapshot,publicSource);
  const s=localPlan.summary;$('localStatus').textContent=localPlan.account+' · '+s.updated+'명 / '+s.changed+'개 필드 변경 / '+s.preserved+'개 미확인 값 보존 / '+s.untouched+'명 유지. 미보유 전체 판정 없음.';
  $('downloadBackup').disabled=false;
 }catch(e){$('localStatus').textContent='계산 실패: '+e.message;}
});
$('downloadBackup').addEventListener('click',()=>{
 if(!localPlan||!localReady)return;
 try{
  const blob=new Blob([JSON.stringify(backupDocument(localPlan),null,2)],{type:'application/json'});
  const url=URL.createObjectURL(blob),a=document.createElement('a');a.href=url;a.download='nikke-private-before-'+new Date().toISOString().replace(/[:.]/g,'-')+'.json';document.body.append(a);a.click();a.remove();setTimeout(()=>URL.revokeObjectURL(url),30000);
  downloaded=true;checkApplyButton();
 }catch{$('localStatus').textContent='백업 다운로드 실패. 반영할 수 없습니다.';}
});
$('applyLocal').addEventListener('click',()=>{
 if(!localReady||!localPlan||!downloaded||!$('backupConfirmed').checked||!$('tabsClosed').checked||localPlan.account!==$('localAccount').value)return;
 if(!window.confirm(localPlan.account+'에 '+areas[snapshot.area]+' 서버의 '+localPlan.summary.updated+'명 데이터를 실제 저장합니다. 본섭에도 반영됩니다. 계속할까요?'))return;
 try{const s=commitLocalPlan(localStorage,localPlan);invalidateLocal();$('localSaved').textContent='부분 동기화 완료 · '+s.updated+'명 / '+s.changed+'개 필드 변경. 일반 사이트를 다시 열어 확인하세요.';}
 catch(e){invalidateLocal();$('localSaved').textContent='반영 중단: '+e.message;}
});
$('restoreLocal').addEventListener('click',()=>{
 const account=$('localAccount').value;
 if(!localReady||!account||!$('tabsClosed').checked){$('localSaved').textContent='대상 계정을 선택하고 다른 일반 사이트 창을 닫았음을 확인하세요.';return;}
 if(!window.confirm(account+'의 마지막 개인 API 부분 반영 전 기록으로 복구할까요? 이후 변경이 있으면 중단합니다.'))return;
 try{restoreLocalBackup(localStorage,account);invalidateLocal();$('localSaved').textContent='마지막 부분 반영 복구 완료.';}catch(e){$('localSaved').textContent='복구 중단: '+e.message;}
});
window.addEventListener('storage',event=>{if(localPlan&&[...localPlan.before,...localPlan.guards].some(([key])=>event.key===key)){invalidateLocal();$('localStatus').textContent='다른 창에서 계정 데이터가 변경됐습니다. 다시 계산하세요.';}});
