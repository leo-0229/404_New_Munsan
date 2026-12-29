import {button,element,recordNames,scoreText} from './ui.js';
import {skimPanel} from './skim.js';

export async function renderAdmin({body,signal,api,report,openDesk}) {
  body.innerHTML = '<div class="stack"><a class="button blue" href="./desk.html" target="_blank" rel="noopener">도장 데스크 열기 ↗</a><div class="row" data-tabs></div><div class="stack" data-content></div></div>';
  body.querySelector('a').onclick = openDesk;
  const tabs = body.querySelector('[data-tabs]');
  const content = body.querySelector('[data-content]');
  const names = {accounts:'계정 및 접속자',records:'기록',guests:'방명록',skim:'빼돌리기'};
  let tab = 'accounts';
  let generation = 0;
  let pending = false;
  async function run(action,args,question) {
    if (pending || (question && !window.confirm(question))) return;
    pending = true;
    try {
      await api(action,args);
      if (signal.aborted) return;
      report('변경 사항을 저장했습니다.');
      await load();
    } catch (error) {
      if (!signal.aborted) report(error.message);
    } finally { pending = false; }
  }

  function addItem(title, description, actions) {
    const item = element('article',null,'item');
    const controls = element('div',null,'row');
    controls.append(...actions);
    item.append(element('h3',title),element('p',description),controls);
    content.append(item);
  }

  async function load() {
    const id = ++generation;
    const selected = tab;
    for (const control of tabs.children) control.setAttribute('aria-pressed',String(control.dataset.tab === tab));
    content.replaceChildren(element('p','불러오는 중…','muted'));
    try {
      if (selected === 'skim') {
        const desk = (action,args) => api('desk',{action,args});
        const {snacks} = await desk('summary',{});
        if (signal.aborted || generation !== id) return;
        const panel = skimPanel({desk,report});
        panel.draw(snacks);
        content.replaceChildren(panel.node);
        return;
      }
      const data = (await api('admin_data'))[selected];
      if (signal.aborted || generation !== id) return;
      content.replaceChildren();
      if (selected === 'records') {
        const group = element('div',null,'row');
        for (const [game,title] of Object.entries(recordNames)) {
          group.append(button(title + ' 초기화',() => run('record_reset',{game},title + ' 기록을 모두 삭제할까요?')));
        }
        content.append(group);
      }
      if (!data.length) content.append(element('p','표시할 항목이 없습니다.','muted'));
      for (const entry of data) {
        if (selected === 'accounts') {
          const status = entry.disabled ? '비활성' : entry.online ? '접속 중' : '오프라인';
          const action = (title,kind,question) => button(title,() => run('account_action',{id:entry.id,kind},question));
          addItem(`${entry.student_no} ${entry.name}`,status,[
            action('강제 로그아웃','kick','이 계정의 모든 PC 세션을 종료할까요?'),
            action(entry.disabled ? '활성화' : '비활성화',entry.disabled ? 'enable' : 'disable'),
            action('PIN 잠금 해제','unlock'),
            action('계정 삭제','delete','이 계정과 관련 기록을 삭제할까요?')
          ]);
        } else if (selected === 'guests') {
          const signedAt = new Date(entry.created_at).toLocaleString('ko-KR',{timeZone:'Asia/Seoul'});
          addItem(entry.name,signedAt,[
            button('삭제',() => run('guest_delete',{id:entry.id},'이 방명록 기록을 삭제할까요?'))
          ]);
        } else if (selected === 'records') {
          addItem(`${recordNames[entry.game]} · ${entry.student_no} ${entry.name}`,scoreText(entry),[
            button('삭제',() => run('record_delete',{id:entry.id},'이 기록을 삭제할까요?'))
          ]);
        }
      }
    } catch (error) {
      if (!signal.aborted && generation === id) content.replaceChildren(element('p',error.message,'error'));
    }
  }
  for (const [key,title] of Object.entries(names)) {
    const control = button(title,() => { tab = key; void load(); });
    control.dataset.tab = key;
    tabs.append(control);
  }
  await load();
}
