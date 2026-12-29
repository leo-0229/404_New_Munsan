// 빼돌리기: 부원이 몰래 먹은 간식 수를 셉니다. 도장 데스크와 관리자 도구가 같이 씁니다.
// desk(action,args)는 booth_desk를 부르는 함수입니다.
import {button,element} from './ui.js';

export function skimPanel({desk,report,changed = () => {}}) {
  const node = element('div',null,'stack');
  const total = element('p',null,'big-score');
  const list = element('div',null,'skim-list');
  node.append(total,list);
  let busy = false;

  async function press(action,args) {
    if (busy) return;
    busy = true;
    try {
      await desk(action,args);
      draw((await desk('summary',{})).snacks);
      changed();
    } catch (error) { report(error.message); }
    finally { busy = false; }
  }
  function draw(snacks) {
    if (!snacks?.every(snack => 'skimmed' in snack)) {
      list.replaceChildren(element('p','Supabase SQL Editor에서 최신 SQL(snacks.sql)을 실행하면 쓸 수 있어요.','muted'));
      return;
    }
    total.replaceChildren(element('b',snacks.reduce((sum,snack) => sum+snack.skimmed,0).toLocaleString('ko-KR')),element('span','개 빼돌림'));
    list.replaceChildren(...snacks.map(snack => {
      const row = element('div',null,'skim-row');
      const name = element('div');
      name.append(element('strong',snack.label),element('small',`${snack.left}개 남음`));
      const minus = button('−',() => press('unskim',{item:snack.item}));
      minus.setAttribute('aria-label',`${snack.label} 하나 취소`);
      minus.disabled = !snack.skimmed;
      const plus = button('+',() => press('give',{item:snack.item,quantity:1,source:'skim',recipient:'부원'}),'blue');
      plus.setAttribute('aria-label',`${snack.label} 하나 빼돌리기`);
      plus.disabled = snack.left <= 0;
      row.append(name,minus,element('b',String(snack.skimmed)),plus);
      return row;
    }));
  }
  return {node,draw};
}
