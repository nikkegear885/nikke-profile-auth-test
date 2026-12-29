const mountPowerPreview = (() => {
  let ready;
  function load() {
    ready ??= Promise.all([
      import('./power.mjs'),
      fetch('./power/power-data.json').then(response => {
        if (!response.ok) throw Error('수치표 로드 실패');
        return response.json();
      })
    ]).catch(error => {
      ready = undefined;
      throw error;
    });
    return ready;
  }

  const names = ['체력', '공격력', '방어력'];
  const parts = [['머리', '몸통', '다리'], ['머리', '몸통', '장갑'], ['장갑', '다리']];
  const known = value => value != null && !Number.isNaN(value) && String(value).trim() !== '';
  const first = (...values) => values.find(known);

  function gearSum(row, name, index) {
    const total = first(row['장비합산_' + name], row['장비_' + name], row['장비' + name]);
    if (known(total)) return total;
    const values = parts[index].map(part => row[part + '_' + name]);
    if (values.every(v => known(v) && /^\d+(\.\d+)?$/.test(String(v)))) {
      return values.reduce((sum, v) => sum + Number(v), 0);
    }
  }

  function input(label, key, value, placeholder = '입력') {
    return `<label>${esc(label)}<input data-preview="${key}" inputmode="decimal"
      placeholder="${placeholder}" value="${esc(known(value) ? value : '')}"></label>`;
  }

  return function mount(body, source, isActive) {
    const card = document.createElement('section');
    card.className = 'power-preview';
    const row = {...source};
    const saved = known(row.전투력) ? num(row.전투력).toLocaleString() : '—';
    const consoleKeys = ['콘솔_공용', '콘솔_' + row.클래스, '콘솔_' + row.기업];
    const missingSlots = gearParts.some(part => [1,2,3].some(n => {
      const key = part + '_옵' + n;
      return !Object.hasOwn(row, key) || !Object.hasOwn(row, key + '값');
    }));
    const items = ['미장착', ...['R','SR'].flatMap(rank =>
      Array.from({length:16}, (_, i) => rank + ' ' + i))];
    const item = known(row.소장품) ? String(row.소장품).trim().replace(/^(SR|R)\s*(\d+)$/, '$1 $2') : '';
    if (item && !items.includes(item)) items.unshift(item);
    card.innerHTML = `
      <div class="power-head"><strong>예상 전투력</strong><span>저장된 전투력 ${saved}</span></div>
      <output aria-live="polite">계산 준비 중…</output>
      <div class="power-modes" role="group" aria-label="계산 기준">
        ${['현재','40','400','레벨 지정'].map((label,i) =>
          `<button type="button" data-mode="${['current','40','400','custom'][i]}" aria-pressed="${i===0}">${label}</button>`).join('')}
      </div>
      <div data-level hidden>${input('레벨', 'level', '', '40~1000')}</div>
      <div data-current>
        <p>최종 능력치 · 장비, 큐브, 소장품 포함</p>
        <div class="power-grid">${names.map((name,i) => input(name,'stat'+i,
          first(row['최종_'+name],row['최종'+name],row[name]))).join('')}</div>
      </div>
      <div data-fixed hidden>
        <p>장비 4부위 합산 · 오버로드 옵션 제외</p>
        <div class="power-grid">${names.map((name,i) => input(name,'gear'+i,gearSum(row,name,i))).join('')}</div>
        <p>콘솔 레벨</p>
        <div class="power-grid">${consoleKeys.map((key,i) => input(key.slice(3),'console'+i,row[key])).join('')}</div>
      </div>
      <div class="power-grid extras"><label>소장품<select data-preview="item">
        <option value="">선택 필요</option>${items.map(v => `<option ${item===v?'selected':''}>${esc(v)}</option>`).join('')}
      </select></label>
      ${input('큐브 레벨 · 미장착은 0','cube',row.큐브_레벨)}</div>
      <p class="power-note">이 영역의 입력은 저장되지 않습니다. 아래 편집값은 계산에 반영됩니다.</p>
      <button type="button" data-retry hidden>다시 불러오기</button>`;
    body.prepend(card);
    const find = selector => card.querySelector(selector);
    const value = key => find('[data-preview="'+key+'"]').value.trim();
    const triple = key => [0,1,2].map(i => value(key+i));
    const output = find('output');
    const cube = body.querySelector('[data-key="큐브_레벨"]');
    let mode = 'current';
    let cubeOverride = false;
    let previousItem = item;
    let previousCube = value('cube');
    let engine;
    let table;

    function update() {
      if (!engine || !isActive() || !card.isConnected) return;
      const draft = {...row};
      body.querySelectorAll('[data-key]').forEach(el => {
        draft[el.dataset.key] = el.value.trim() || null;
      });
      draft.소장품 = value('item');
      draft.큐브_레벨 = value('cube');
      if (draft.큐브_레벨 === '0' && (cubeOverride || !known(row.큐브))) draft.큐브 = null;
      const current = mode === 'current';
      const options = current ? {mode, stats:triple('stat')} : {
        mode:'fixed', level:mode==='custom' ? value('level') : mode,
        gear:triple('gear'), consoles:triple('console')
      };
      let reason;
      if (missingSlots) reason = '오버로드 슬롯 정보가 누락되었습니다.';
      else if (/애장품|SSR/.test(draft.소장품)) reason = '애장품은 환산 수치가 없어 지원하지 않습니다.';
      else if (!draft.소장품) reason = '소장품 장착 상태를 선택하세요.';
      else if (!draft.큐브_레벨) reason = '큐브 레벨을 입력하세요.';
      else if (!current && (!row.기업 || !row.이름)) reason = '니케 이름과 기업을 확인하세요.';
      const result = reason ? {ok:false,reason} : engine.estimate(table,draft,options);
      output.classList.toggle('pending', !result.ok);
      output.textContent = result.ok ? result.power.toLocaleString('ko-KR', {
        minimumFractionDigits:2,maximumFractionDigits:2
      }) : '계산 보류 · ' + result.reason;
    }

    card.querySelectorAll('[data-mode]').forEach(button => {
      button.onclick = () => {
        mode = button.dataset.mode;
        card.querySelectorAll('[data-mode]').forEach(b => b.setAttribute('aria-pressed', String(b===button)));
        find('[data-current]').hidden = mode !== 'current';
        find('[data-fixed]').hidden = mode === 'current';
        find('[data-level]').hidden = mode !== 'custom';
        update();
      };
    });
    body.oninput = event => {
      const target = event.target;
      if (cube && target === cube) {
        find('[data-preview="cube"]').value = cube.value;
        cubeOverride = false;
      }
      if (target.dataset.preview === 'cube') cubeOverride = true;
      // Final stats include cube and collection bonuses. Require fresh totals after changing either.
      const itemChanged = previousItem && previousItem !== value('item');
      const cubeChanged = previousCube && previousCube !== value('cube');
      previousItem = value('item');
      previousCube = value('cube');
      const gearChanged = /_(티어|레벨|기업장비)$/.test(target.dataset.key || '') && target !== cube;
      if (gearChanged) {
        card.querySelectorAll('[data-preview^="gear"]').forEach(field => {
          field.value = '';
          field.placeholder = '재입력';
        });
      }
      if (itemChanged || cubeChanged || gearChanged || ['돌파','코강','호감도'].includes(target.dataset.key)) {
        card.querySelectorAll('[data-current] input').forEach(field => {
          field.value = '';
          field.placeholder = '재입력';
        });
      }
      update();
    };
    const retry = find('[data-retry]');
    async function start() {
      retry.hidden = true;
      output.textContent = '계산 준비 중…';
      try {
        [engine,table] = await load();
      } catch {
        if (!card.isConnected || !isActive()) return;
        output.textContent = '계산 보류 · 계산기 또는 수치표를 불러오지 못했습니다.';
        retry.hidden = false;
        return;
      }
      update();
    }
    retry.onclick = start;
    start();
  };
})();

function renderPowerCalculator() {
  const details = document.getElementById('powerDetails');
  const account = activeAccount;
  let selected;
  const picker = document.getElementById('powerPicker');
  const search = picker.querySelector('input');
  const list = picker.querySelector('div');
  const normalize = value => value.toLowerCase().replace(/[\s:：]/g, '');
  const characters = data.map(({이름,기업,클래스},index) => ({이름,기업,클래스,index}))
    .sort((a,b) => a.이름.localeCompare(b.이름,'ko'));
  function filter() {
    const query = normalize(search.value);
    const rows = characters.filter(row => normalize(row.이름).includes(query));
    list.innerHTML = rows.map(row => `<button type="button" data-index="${row.index}" aria-pressed="${selected===row.index}">
      ${esc(row.이름)}<span>${esc(row.기업)} · ${esc(row.클래스)}</span></button>`).join('') || '<p>검색 결과가 없습니다.</p>';
    list.scrollTop = 0;
  }
  function select(index) {
    const row = data[index];
    selected = index;
    list.querySelectorAll('button').forEach(button => {
      button.setAttribute('aria-pressed', String(Number(button.dataset.index) === index));
    });
    const keys = ['호감도','돌파','코강','스킬1','스킬2','버스트스킬'];
    details.innerHTML = `
      <header><h3>${esc(row.이름)}</h3><span>${esc(row.기업)} · ${esc(row.클래스)} · ${esc(row.무기)}</span></header>
      <div class="power-form">
        <div class="edit-grid">${keys.map(key => field(key,key,row[key])).join('')}</div>
        <div class="power-parts">${gearParts.map(part => pieceHTML(part,row)).join('')}</div>
      </div>`;
    const form = details.querySelector('.power-form');
    mountPowerPreview(form, row, () => account === activeAccount && data[index] === row && selected === index);
    form.querySelector('.power-note').textContent = '이 화면에서 변경한 값은 계정에 저장되지 않습니다.';
  }
  search.value = '';
  search.oninput = filter;
  list.onclick = event => {
    const button = event.target.closest('[data-index]');
    if (button && Number(button.dataset.index) !== selected) select(Number(button.dataset.index));
  };
  filter();
  if (characters.length) {
    const first = data.findIndex(row => num(row.전투력) > 0);
    select(first < 0 ? characters[0].index : first);
  } else {
    details.textContent = '계정에 등록된 니케가 없습니다.';
  }
}
