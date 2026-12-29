// NIKKE Gear Manager. Pure functions, no access to account storage or DOM.
const parts = ['머리','몸통','장갑','다리'];
const aliases = {우코:'우월코드',명중:'명중률',공증:'공격력',차댐:'차지대미지',차속:'차지속도',크확:'크리확률',크댐:'크리대미지',방어:'방어력'};
const empty = v => v == null || Number.isNaN(v) || (typeof v==='string' && !v.trim());
function fail(key){throw new RangeError(key+' 확인 필요')}
function number(v,key,min=0,max=1e10,integer=true){
  const s=String(v).trim();
  if(!/^(?:\d+|\d{1,3}(?:,\d{3})+)(?:\.\d+)?$/.test(s))fail(key);
  const n=Number(s.replaceAll(',',''));
  if(n<min||n>max||(integer&&!Number.isInteger(n)))fail(key);
  return n;
}
function triple(a,key){
  return ['HP','ATK','DEF'].map((k,i)=>number(a?.[i],key+' '+k,0,1e10,false));
}
export function overload(db,row){
  let elemental=0,other=0;
  const slots=[];
  for(const p of parts)for(let i=1;i<=3;i++){
    const key=p+'_옵'+i, name=row[key], v=row[key+'값'];
    if(empty(name)||name==='효과 미획득'){
      if(!empty(v)&&v!==0&&v!=='0')fail(key);
      continue;
    }
    const type=Object.hasOwn(aliases,name)?aliases[name]:name;
    if(!Object.hasOwn(db.options,type))fail(key);
    const percent=number(String(v).trim().replace(/%$/,''),key+'값',0,100,false);
    const stage=db.options[type].indexOf(percent)+1;
    if(!stage)fail(key+'값 ('+percent+'%)');
    if(type==='우월코드')elemental+=stage;else other+=stage;
    slots.push({key,type,percent,stage});
  }
  return {elemental,other,slots};
}
function extras(db,r){
  const skills=['스킬1','스킬2','버스트스킬'].map(k=>number(r[k],k,1,10));
  const ol=overload(db,r);
  const lv=number(r.큐브_레벨,'큐브_레벨',0,15);
  if(!lv&&!empty(r.큐브)&&r.큐브!=='미장착')fail('큐브 장착 상태');
  const [a,b,...cubeStats]=db.cube[lv];
  const cube=lv===0?0:lv<=4?a+1:a+b+4;
  let item=0,itemStats=[0,0,0];
  if(r.소장품!=='미장착'){
    const m=/^(SR|R)\s*(\d+)$/.exec(String(r.소장품).trim());
    if(!m)fail('소장품 (미장착, R 또는 SR만 지원)');
    const t=db.item[number(m[2],'소장품 단계',0,15)], sr=m[1]==='SR';
    item=sr?t[0]*2+10.66:t[0]+6.33;
    itemStats=sr?t.slice(4,7):t.slice(1,4);
  }
  const factor=1.3+.01*(skills[0]+skills[1]+2*skills[2])+.00828*ol.elemental+.0069*ol.other+.0092*cube+.0069*item;
  return {skills,ol,cube,item,cubeStats,itemStats,factor};
}
function score(stats,x){
  const [hp,atk,def]=stats;
  const base=(.7*hp+19.35*atk+70*def)/100;
  return {power:Math.round((base*x.factor+1e-9)*100)/100,base,stats,...x};
}
// stats already include all equipment, cube and collection bonuses.
export function current(db,row,stats){
  return score(triple(stats,'최종 스탯'),extras(db,row));
}
export function fixed(db,r,{level,gear,consoles}={}){
  const x=extras(db,r), lv=number(level,'레벨',40,1000);
  const c=db.classes.indexOf(r.클래스),w=db.weapons.indexOf(r.이름==='하란'?'AR':r.무기);
  if(c<0||w<0)fail('클래스/무기');
  const line=db.levels[lv-40], j=1+8*c;
  const raw=[line[j],line[j+1],line[j+2+w]];
  const limit=number(r.돌파,'돌파',0,3),core=number(r.코강,'코강',0,7);
  if(core&&limit!==3)fail('코강 전 돌파');
  const bond=db.bond[number(r.호감도,'호감도',1,40)-1];
  const equip=triple(gear,'장비 합산');
  if(!consoles&&empty(r.기업))fail('기업');
  const cs=consoles??[r.콘솔_공용,r['콘솔_'+r.클래스],r['콘솔_'+r.기업]];
  const [common,role,company]=[0,1,2].map(i=>number(cs[i],['공용','클래스','기업'][i]+' 콘솔'));
  const bonus=[450*common+750*role,25*company,5*(role+company)];
  const stats=raw.map((v,i)=>(v*(1+.02*limit)+bond[c*3+i]+bonus[i]+[3000,20,100][i]*limit)
    *(1+.02*core)+equip[i]+x.cubeStats[i]+x.itemStats[i]);
  return score(stats,x);
}
export function estimate(db,row,opts={}){
  try{
    if(!['current','fixed'].includes(opts.mode))fail('mode');
    return {ok:true,...(opts.mode==='current'?current(db,row,opts.stats):fixed(db,row,opts))};
  }catch(err){
    if(!(err instanceof RangeError))throw err;
    return {ok:false,power:null,reason:err.message};
  }
}
