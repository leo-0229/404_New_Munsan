import {typingLibrary} from './typing-library.js';
import {element} from './ui.js';

export const TYPING_PASS = 85;
export const TYPING_ROWS = 5;
const WRAP = 40;

const chars = text => Array.from(text.normalize('NFC'));
const wrap = line => {
  if (line.length <= WRAP) return [line];
  const parts = [];
  let current = '';
  for (const word of line.split(' ')) {
    if (current && (current + ' ' + word).length > WRAP) { parts.push(current); current = word; }
    else current = current ? current + ' ' + word : word;
    while (current.length > WRAP) { parts.push(current.slice(0,WRAP)); current = current.slice(WRAP); }
  }
  if (current) parts.push(current);
  return parts;
};
const prepare = text => text.normalize('NFC').split(/\r?\n/)
  .map(line => line.trim().replace(/\s+/g,' '))
  .filter(Boolean)
  .flatMap(wrap);

// 두벌식 기준 타수: 겹모음·겹받침은 2타, 쌍자음은 Shift와 함께 1타로 셉니다.
const DOUBLE_VOWELS = new Set([9,10,11,14,15,16,19]);
const DOUBLE_FINALS = new Set([3,5,6,9,10,11,12,13,14,15,18]);
export function strokes(character) {
  const code = character.codePointAt(0) - 0xac00;
  if (code < 0 || code > 11171) return 1;
  const vowel = Math.floor(code % 588 / 28);
  const final = code % 28;
  return 1 + (DOUBLE_VOWELS.has(vowel) ? 2 : 1) + (final ? (DOUBLE_FINALS.has(final) ? 2 : 1) : 0);
}

const clock = ms => {
  const seconds = Math.floor(ms / 1000);
  return `${Math.floor(seconds / 60)}:${String(seconds % 60).padStart(2,'0')}`;
};

export function typing({body,save,signal,complete}) {
  body.innerHTML = `<div class="typing-workspace stack">
    <div class="row typing-toolbar"><label>연습 글감<select></select></label><button type="button" data-paste>글감 붙여넣기</button></div>
    <div class="typing-board">
      <div class="typing-status">
        <span>정확도 <i class="typing-gauge"><b data-accuracy-bar></b></i> <strong data-accuracy>0%</strong></span>
        <span>현재타수 <i class="typing-gauge"><b data-speed-bar></b></i> <strong data-speed>0타/분</strong></span>
        <span data-page>1쪽 / 총 1쪽</span>
        <span class="typing-clock" data-clock aria-label="경과 시간">0:00</span>
      </div>
      <div class="typing-sheet" data-sheet></div>
    </div>
    <p role="status"></p>
    <div class="row"><button data-retry>처음부터</button><button class="blue" data-record disabled>기록 저장</button></div>
  </div>`;
  const select = body.querySelector('select');
  const paste = body.querySelector('[data-paste]');
  const sheet = body.querySelector('[data-sheet]');
  const status = body.querySelector('[role=status]');
  const retry = body.querySelector('[data-retry]');
  const record = body.querySelector('[data-record]');
  const accuracyLabel = body.querySelector('[data-accuracy]');
  const accuracyBar = body.querySelector('[data-accuracy-bar]');
  const speedLabel = body.querySelector('[data-speed]');
  const speedBar = body.querySelector('[data-speed-bar]');
  const pageLabel = body.querySelector('[data-page]');
  const clockLabel = body.querySelector('[data-clock]');
  const entries = typingLibrary.map(item => ({...item,lines:item.lines.flatMap(prepare)}));
  for (const item of entries) select.add(new Option(item.title,item.id));
  select.value = entries.find(item => item.lines.length)?.id || entries[0].id;

  let lines = [], page = 0, row = 0, rows = [], done = [];
  let started = 0, stoppedAt = 0, timer = 0, composing = false, finished = false, version = 0;
  let speed = 0, accuracy = 0;
  const item = () => entries.find(entry => entry.id === select.value);
  const pages = () => Math.max(1,Math.ceil(lines.length / TYPING_ROWS));

  // 한 줄의 결과: 맞은 글자, 비교한 글자, 맞게 친 타수
  function score(letters,typed,pending,closed) {
    const judged = pending ? typed.slice(0,-1) : typed;
    let correct = 0, keys = 0;
    judged.forEach((character,index) => {
      if (character === letters[index]) { correct++; keys += strokes(character); }
    });
    return {correct,keys,total:closed ? Math.max(judged.length,letters.length) : judged.length};
  }

  function update() {
    let correct = 0, total = 0, keys = 0;
    for (const result of done) { correct += result.correct; total += result.total; keys += result.keys; }
    const current = rows[row];
    if (current && !finished) {
      const live = score(current.letters,chars(current.input.value),composing,false);
      correct += live.correct; total += live.total; keys += live.keys;
    }
    const elapsed = started ? (stoppedAt || performance.now()) - started : 0;
    accuracy = total ? Math.round(100 * correct / total) : 0;
    speed = elapsed ? Math.min(1500,Math.round(keys * 60000 / Math.max(3000,elapsed))) : 0;
    accuracyLabel.textContent = accuracy + '%';
    accuracyBar.style.width = accuracy + '%';
    speedLabel.textContent = speed.toLocaleString('ko-KR') + '타/분';
    speedBar.style.width = Math.min(100,speed / 6) + '%';
    clockLabel.textContent = clock(elapsed);
  }

  function paint(entry) {
    const typed = chars(entry.input.value);
    entry.spans.forEach((span,index) => {
      let state = '';
      if (index < typed.length) {
        if (composing && entry === rows[row] && index === typed.length - 1) state = 'pending';
        else state = typed[index] === entry.letters[index] ? 'correct' : 'wrong';
      } else if (index === typed.length && entry === rows[row] && !finished) state = 'cursor';
      span.className = state;
    });
  }

  function renderPage() {
    sheet.replaceChildren();
    rows = lines.slice(page * TYPING_ROWS,(page+1) * TYPING_ROWS).map(text => {
      const letters = chars(text);
      const source = element('p',null,'typing-source');
      const spans = letters.map(character => element('span',character));
      source.append(...spans);
      const input = document.createElement('input');
      input.className = 'typing-line';
      input.spellcheck = false;
      input.autocomplete = 'off';
      input.setAttribute('autocapitalize','off');
      input.setAttribute('aria-label',`따라 칠 문장: ${text}`);
      input.maxLength = letters.length + 2;
      input.disabled = true;
      const line = element('div',null,'typing-row');
      line.append(source,input);
      sheet.append(line);
      return {letters,spans,input,line};
    });
    pageLabel.textContent = `${page+1}쪽 / 총 ${pages()}쪽`;
    for (const entry of rows) bind(entry);
    focusRow(0);
  }

  function focusRow(index) {
    row = index;
    rows.forEach((entry,i) => {
      entry.line.classList.toggle('active',i === row);
      entry.input.disabled = i !== row || finished;
      paint(entry);
    });
    rows[row]?.input.focus({preventScroll:true});
  }

  function advance() {
    const entry = rows[row];
    if (!entry || finished || composing) return;
    const typed = chars(entry.input.value);
    if (!typed.length) return;
    done.push(score(entry.letters,typed,false,true));
    entry.input.disabled = true;
    entry.line.classList.remove('active');
    entry.line.classList.add('closed');
    if (row + 1 < rows.length) { focusRow(row + 1); update(); return; }
    const pageResults = done.slice(-rows.length);
    const pageCorrect = pageResults.reduce((sum,result) => sum + result.correct,0);
    const pageTotal = pageResults.reduce((sum,result) => sum + result.total,0);
    const pageAccuracy = pageTotal ? Math.round(100 * pageCorrect / pageTotal) : 0;
    if (pageAccuracy >= TYPING_PASS) complete();
    if (page + 1 < pages()) {
      status.textContent = `${page+1}쪽 완료 · 이 쪽 정확도 ${pageAccuracy}%${pageAccuracy >= TYPING_PASS ? '' : ` (이수 기준 ${TYPING_PASS}%)`}`;
      page++;
      renderPage();
      update();
      return;
    }
    finish(pageAccuracy);
  }

  function finish(pageAccuracy) {
    finished = true;
    stoppedAt = performance.now();
    clearInterval(timer);
    update();
    for (const entry of rows) { entry.input.disabled = true; paint(entry); }
    status.textContent = `끝까지 입력했어요 · ${speed.toLocaleString('ko-KR')}타/분 · 정확도 ${accuracy}%` +
      (pageAccuracy >= TYPING_PASS ? '' : ` · 마지막 쪽 정확도 ${pageAccuracy}%`);
    record.disabled = !speed;
    record.focus();
  }

  function startClock() {
    if (started) return;
    started = performance.now();
    timer = setInterval(update,250);
  }

  function bind(entry) {
    const {input} = entry;
    input.addEventListener('beforeinput',event => {
      if (event.inputType === 'insertFromPaste' || event.inputType === 'insertFromDrop') { event.preventDefault(); return; }
      if (event.inputType?.startsWith('insert')) startClock();
    });
    input.addEventListener('compositionstart',() => { composing = true; startClock(); });
    input.addEventListener('compositionend',() => {
      composing = false;
      paint(entry); update();
      if (entry.pendingEnter) { entry.pendingEnter = false; advance(); }
    });
    input.addEventListener('input',() => {
      paint(entry); update();
      // 줄 끝을 넘겨 한 글자 더 치면(보통 띄어쓰기) 다음 줄로 넘어갑니다.
      if (!composing && chars(input.value).length > entry.letters.length) {
        input.value = chars(input.value).slice(0,entry.letters.length).join('');
        advance();
      }
    });
    input.addEventListener('keydown',event => {
      if (event.key !== 'Enter') return;
      event.preventDefault();
      if (event.isComposing || event.keyCode === 229) { entry.pendingEnter = true; return; }
      advance();
    });
  }

  function reset() {
    version++;
    clearInterval(timer);
    started = stoppedAt = 0;
    finished = composing = false;
    page = 0;
    done = [];
    record.disabled = true;
    if (!lines.length) {
      sheet.replaceChildren(element('p','아직 등록된 원문이 없어요. 글감 붙여넣기로 원문을 넣어 주세요.','typing-empty'));
      rows = [];
      pageLabel.textContent = '—';
      status.textContent = '';
      update();
      return;
    }
    status.textContent = `첫 글자를 치면 시간이 흐릅니다. 한 줄을 다 치면 Enter로 다음 줄로 넘어가요. 한 쪽을 정확도 ${TYPING_PASS}% 이상으로 마치면 이수!`;
    renderPage();
    update();
  }

  function choose() { lines = item().lines; reset(); }
  select.onchange = choose;
  retry.onclick = reset;
  sheet.addEventListener('pointerdown',event => {
    if (!event.target.closest('input')) { event.preventDefault(); rows[row]?.input.focus(); }
  });
  paste.onclick = () => {
    const current = item();
    const form = element('form',null,'typing-paste panel');
    const label = element('label',current.title + ' 원문');
    const text = document.createElement('textarea');
    text.rows = 5;
    text.maxLength = 10000;
    text.required = true;
    text.placeholder = '연습할 원문을 줄 단위로 붙여넣으세요.';
    const submit = element('button','글감 사용','blue');
    const cancel = element('button','취소');
    cancel.type = 'button';
    cancel.onclick = () => { form.remove(); paste.disabled = select.disabled = false; paste.focus(); };
    label.append(text);
    const controls = element('div',null,'row');
    controls.append(submit,cancel);
    form.append(label,controls);
    paste.disabled = select.disabled = true;
    sheet.parentElement.before(form);
    text.focus();
    form.onsubmit = event => {
      event.preventDefault();
      const supplied = prepare(text.value);
      if (!supplied.length) { text.focus(); return; }
      current.lines = supplied;
      cancel.click();
      choose();
    };
  };
  record.onclick = async () => {
    const attempt = version;
    record.disabled = true;
    const saved = await save('typing',speed,accuracy);
    if (!signal.aborted && attempt === version) record.disabled = saved;
  };
  signal.addEventListener('abort',() => clearInterval(timer),{once:true});
  choose();
}
