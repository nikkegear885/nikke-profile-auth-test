import {validatePreview} from './private-api-preview-validator.mjs?v=2';
import {stageSandbox,readBaseline,saveSandbox,SANDBOX_KEY} from './private-api-sandbox.mjs?v=1';
import {WORKER_ORIGIN,acceptConnectionMessage} from './private-api-connection.mjs?v=1';
const $=id=>document.getElementById(id);
let snapshot=null,loadId=0;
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
 const token=++loadId;snapshot=null;pending=null;$('sandbox').hidden=true;$('saveSandbox').disabled=true;$('stageStatus').textContent='';$('results').hidden=true;$('character').replaceChildren();$('parts').replaceChildren();
 return token;
}
function showPreview(parsed){
  snapshot=parsed;$('status').textContent='검사 통과 · 저장된 계정 데이터 변경 없음';
  $('summary').textContent='서버: '+areas[parsed.area]+'\n보유 '+parsed.total+'명 / 식별 '+parsed.rows.length+'명 / 미식별 '+parsed.unresolved.length+'명\n전체 변환 옵션 '+parsed.totalDecoded+'개 / 빈 옵션 '+parsed.totalEmpty+'개\n화면에서 확인 가능한 옵션 '+parsed.decoded+'개';
  $('warning').textContent=parsed.unresolved.length?'미식별 코드: '+parsed.unresolved.join(', ')+' · 전체 미보유 자동 판정은 보류합니다.':'미식별 캐릭터 없음. 현재 화면은 읽기 전용입니다.';
  parsed.rows.forEach((row,i)=>{const o=document.createElement('option');o.value=String(i);o.textContent=row.name;$('character').append(o);});
  const selected=parsed.rows.findIndex(r=>r.code==='5129');if(selected>=0)$('character').value=String(selected);
  $('results').hidden=false;render();openSandbox();
}
function showError(e){
 $('status').textContent='검사 실패 · 기존 데이터 유지: '+(e instanceof SyntaxError?'올바른 JSON 파일이 아닙니다.':String(e.message||'잘못된 데이터'));
}
$('file').addEventListener('change',async()=>{
 closeConnection();const token=clearPreview();
 const file=$('file').files[0];if(!file){$('status').textContent='파일을 선택해 주세요.';return;}
 try{
  if(file.size>10*1024*1024)throw Error('파일 크기 제한 초과');
  const parsed=validatePreview(JSON.parse(await file.text()));if(token!==loadId)return;
  showPreview(parsed);
 }catch(e){if(token===loadId)showError(e);}
});
$('connect').addEventListener('click',()=>{
 closeConnection();
 const nonce=Array.from(crypto.getRandomValues(new Uint8Array(16)),v=>v.toString(16).padStart(2,'0')).join('');
 const popup=window.open(WORKER_ORIGIN+'/connect#'+nonce,'nikkePrivate_'+nonce,'popup,width=520,height=680');
 if(!popup){$('connectStatus').textContent='팝업이 차단되었습니다. 허용 후 다시 시도해 주세요.';return;}
 clearPreview();$('file').value='';
 connection={popup,nonce,ready:false};
 $('connect').disabled=true;$('connectStatus').textContent='개인 API 창에서 인증을 진행하세요. 주소창의 도메인을 확인하세요.';
});
window.addEventListener('message',event=>{
 const c=connection;
 if(!acceptConnectionMessage(event,c))return;
 if(event.data.type==='NIKKE_PRIVATE_CONNECT_READY'){
   c.ready=true;c.popup.postMessage({type:'NIKKE_PRIVATE_CONNECT_ACK',nonce:c.nonce},WORKER_ORIGIN);return;
 }
 if(event.data.type==='NIKKE_PRIVATE_CONNECT_RESULT'&&c.ready){
   connection=null;$('connect').disabled=false;
   try{
    const parsed=validatePreview(event.data.payload);
    showPreview(parsed);$('connectStatus').textContent='직접 조회 완료 · 저장된 일반 계정 데이터 변경 없음';
    c.popup.postMessage({type:'NIKKE_PRIVATE_CONNECT_RECEIVED',nonce:c.nonce},WORKER_ORIGIN);
   }catch(e){showError(e);$('connectStatus').textContent='응답 검증 실패 · 반영하지 않았습니다.';}
 }
});
setInterval(()=>{
 if(connection&&connection.popup.closed){connection=null;$('connect').disabled=false;$('connectStatus').textContent='인증 창이 닫혔습니다. 다시 연결할 수 있습니다.';}
},1000);
window.addEventListener('pagehide',closeConnection);


let pending=null;
function showSaved(){
 const target=$('storedDetail');target.replaceChildren();
 try{
  const saved=JSON.parse(localStorage.getItem(SANDBOX_KEY)||'null');
  if(!saved){$('savedStatus').textContent='저장된 시험 기록 없음';return;}
  $('savedStatus').textContent='별도 시험 저장소 · '+saved.summary.updated+'명 반영 / '+saved.summary.changed+'개 필드 변경';
  const name=$('character').selectedOptions[0]?.textContent;
  const row=saved.rows.find(r=>r['이름']===name);
  if(row){const p=document.createElement('p');p.textContent=row['이름']+' 저장 확인 · 공증 '+(row['공증(%)']??'미확인')+'% / 우코 '+(row['우코(%)']??'미확인')+'% / 장탄 '+(row['장탄(%)']??'미확인')+'%';target.append(p);}
 }catch{$('savedStatus').textContent='시험 기록을 읽지 못했습니다.';}
}
function openSandbox(){
 const select=$('source');select.replaceChildren();
 const add=(value,label)=>{const o=document.createElement('option');o.value=value;o.textContent=label;select.append(o);};
 add('__fresh__','새 시험 계정 (기존 데이터 복사 없음)');
 try{const names=JSON.parse(localStorage.getItem('nikke_account_names_v1')||'["계정1","계정2"]');if(Array.isArray(names))for(const a of names.filter(x=>typeof x==='string'))if(localStorage.getItem('nikkeGearManagerV6_account_'+encodeURIComponent(a))!==null)add(a,a+' (읽기 전용 복사)');}catch{}
 $('sandbox').hidden=false;showSaved();
}
$('source').addEventListener('change',()=>{pending=null;$('saveSandbox').disabled=true;$('stageStatus').textContent='';});
$('character').addEventListener('change',showSaved);
$('stage').addEventListener('click',()=>{
 pending=null;$('saveSandbox').disabled=true;
 try{const account=$('source').value;const baseline=readBaseline(localStorage,account,snapshot);const result=stageSandbox(snapshot,baseline);if(!result.summary.updated)throw Error('일치하는 니케가 없습니다.');pending={account,result};const s=result.summary;$('stageStatus').textContent='시험 반영 '+s.updated+'명 / 변경 '+s.changed+'개 / 원본 미확인 필드 유지 '+s.preserved+'개 / 미갱신 '+s.untouched+'명 / 미매칭 '+s.skipped.length+'명. 미보유 자동 판정 없음.';$('saveSandbox').disabled=false;}catch(e){$('stageStatus').textContent='시험 반영 실패: '+e.message;}
});
$('saveSandbox').addEventListener('click',()=>{
 if(!pending||pending.account!==$('source').value)return;
 try{saveSandbox(localStorage,pending.result,pending.account);pending=null;$('saveSandbox').disabled=true;showSaved();}catch{$('savedStatus').textContent='시험 저장 실패. 일반 계정 데이터는 변경하지 않았습니다.';}
});
$('resetSandbox').addEventListener('click',()=>{try{localStorage.removeItem(SANDBOX_KEY);showSaved();}catch{$('savedStatus').textContent='시험 기록 삭제 실패';}});
