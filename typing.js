import {typingLibrary} from './typing-library.js';
import {element} from './ui.js';

export const TYPING_PASS = 85;

const splitLine = text => Array.from(text.normalize('NFC'));
const prepare = text => text.normalize('NFC').split(/\r?\n/)
  .map(line => line.trim().replace(/\s+/g,' '))
  .filter(Boolean)
  .flatMap(line => line.length <= 220 ? [line] : line.match(/.{1,200}(?:\s|$)|.{1,200}/gu).map(part => part.trim()).filter(Boolean));

export function typing({body,save,signal,complete}) {
  body.innerHTML = '<div class="typing-workspace stack"><div class="row typing-toolbar"><label>연습 글감<select></select></label><button type="button" data-paste>글감 붙여넣기</button></div><div class="typing-metrics"><div>현재 속도 <strong data-speed>0자/분</strong></div><div>정확도 <strong data-accuracy>—</strong></div><div>진행 <strong data-line>—</strong></div></div><div class="typing-copy" id="sentence"></div><label>따라 치기<input class="typing-input" spellcheck="false" autocomplete="off" autocapitalize="off"></label><p role="status"></p><div class="row"><button data-retry>다시 입력</button><button data-next>다음 줄</button><button class="blue" data-record disabled>기록 저장</button></div></div>';
  const select = body.querySelector('select');
  const paste = body.querySelector('[data-paste]');
  const input = body.querySelector('input');
  const copy = body.querySelector('#sentence');
  const status = body.querySelector('[role=status]');
  const retry = body.querySelector('[data-retry]');
  const next = body.querySelector('[data-next]');
  const record = body.querySelector('[data-record]');
  const speedLabel = body.querySelector('[data-speed]');
  const accuracyLabel = body.querySelector('[data-accuracy]');
  const lineLabel = body.querySelector('[data-line]');
  const entries = typingLibrary.map(item => ({...item,lines:item.lines.flatMap(prepare)}));
  for (const item of entries) select.add(new Option(item.title,item.id));
  select.value = entries.find(item => item.lines.length)?.id || entries[0].id;
  let lines = [], row = 0, started = 0, finished = false, composing = false;
  let speed = 0, accuracy = 0, letters = [], version = 0;
  const item = () => entries.find(entry => entry.id === select.value);
  function reset() {
    version++;
    started = 0;
    finished = composing = false;
    speed = accuracy = 0;
    input.value = '';
    const text = lines[row] || '';
    letters = splitLine(text);
    input.disabled = retry.disabled = !letters.length;
    next.disabled = lines.length < 2;
    record.disabled = true;
    copy.replaceChildren();
    speedLabel.textContent = '0자/분';
    accuracyLabel.textContent = '—';
    lineLabel.textContent = lines.length ? `${row+1} / ${lines.length}` : '—';
    if (!letters.length) {
      copy.textContent = '아직 등록된 원문이 없어요.';
      status.textContent = '이 글감의 원문을 붙여넣으면 바로 연습할 수 있어요.';
      return;
    }
    input.maxLength = text.length + 5;
    status.textContent = '첫 글자를 입력하면 시간이 시작됩니다.';
    paint([]);
  }
  function paint(typed) {
    const line = document.createDocumentFragment();
    for (const word of letters.join('').match(/\S+\s*|\s+/gu) || []) {
      const group = element('span',null,'typing-word');
      for (const character of splitLine(word)) group.append(element('span',character));
      line.append(group);
    }
    copy.replaceChildren(line);
    [...copy.querySelectorAll('.typing-word > span')].forEach((span,index) => {
      if (index < typed.length) span.className = typed[index] === letters[index] ? 'correct' : 'wrong';
      else if (index === typed.length) span.className = 'cursor';
    });
  }
  function choose() {
    lines = item().lines;
    row = 0;
    reset();
  }
  select.onchange = choose;
  retry.onclick = () => { reset(); input.focus(); };
  next.onclick = () => { row = (row+1) % lines.length; reset(); input.focus(); };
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
    cancel.onclick = () => { form.remove(); paste.disabled = false; select.disabled = false; paste.focus(); };
    label.append(text);
    const controls = element('div',null,'row');
    controls.append(submit,cancel);
    form.append(label,controls);
    paste.disabled = select.disabled = true;
    copy.before(form);
    text.focus();
    form.onsubmit = event => {
      event.preventDefault();
      const supplied = prepare(text.value);
      if (!supplied.length) { text.focus(); return; }
      current.lines = supplied;
      cancel.click();
      choose();
      input.focus();
    };
  };
  input.addEventListener('beforeinput',event => {
    if (event.inputType === 'insertFromPaste' || event.inputType === 'insertFromDrop') event.preventDefault();
    else if (event.inputType?.startsWith('insert') && !started) started = performance.now();
  });
  function measure() {
    if (composing || finished || !letters.length) return;
    const typed = splitLine(input.value);
    paint(typed);
    if (!typed.length) { accuracyLabel.textContent = '—'; speedLabel.textContent = '0자/분'; return; }
    started ||= performance.now();
    const matches = typed.filter((char,index) => char === letters[index]).length;
    accuracy = Math.round(100 * matches / typed.length);
    speed = Math.min(1500,Math.round(matches * 60000 / Math.max(1000,performance.now()-started)));
    speedLabel.textContent = speed.toLocaleString('ko-KR') + '자/분';
    accuracyLabel.textContent = accuracy + '%';
    if (typed.length < letters.length) return;
    finished = true;
    input.disabled = true;
    record.disabled = !speed;
    status.textContent = accuracy >= TYPING_PASS
      ? `연습 줄 완료 · 정확도 ${TYPING_PASS}% 이상`
      : `정확도 ${TYPING_PASS}%부터 체험을 이수할 수 있어요.`;
    if (accuracy >= TYPING_PASS) complete();
    (next.disabled ? retry : next).focus();
  }
  input.addEventListener('compositionstart',() => { composing = true; started ||= performance.now(); });
  input.addEventListener('compositionend',() => { composing = false; measure(); });
  input.addEventListener('input',event => { if (!event.isComposing) measure(); });
  record.onclick = async () => {
    const attempt = version;
    record.disabled = true;
    const saved = await save('typing',speed,accuracy);
    if (!signal.aborted && attempt === version) record.disabled = saved;
  };
  choose();
}
