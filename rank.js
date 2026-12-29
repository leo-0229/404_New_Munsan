import {client,connectionHint,request} from './db.js';
import {element} from './ui.js';

const boards = [
  ['typing','타자 연습',record => `${record.score.toLocaleString('ko-KR')}타`,record => `정확도 ${record.accuracy}%`],
  ['flight','플래피 비행',record => `${record.score.toLocaleString('ko-KR')}개`,() => ''],
  ['ten','10초 (오차)',record => record.score ? `±${(record.score/1000).toFixed(3)}` : '10.000',() => ''],
  ['tetris','블록 드롭',record => `${record.score.toLocaleString('ko-KR')}점`,() => ''],
  ['binary','비트 러시',record => `${record.score}점`,() => ''],
  ['tictactoe','틱택토 연승',record => `${record.score}연승`,() => ''],
  ['lotto','로또 최소 (회)',record => record.score.toLocaleString('ko-KR'),() => ''],
  ['lotto_max','로또 최다 (회)',record => record.score.toLocaleString('ko-KR'),() => '']
];
const medals = ['🥇','🥈','🥉'];
const columns = document.querySelector('#rank-columns');
const views = boards.map(([game,title]) => {
  const section = element('section',null,'rank-column panel');
  const list = element('ol',null,'rank-list');
  section.append(element('h2',title),list);
  columns.append(section);
  return {game,list};
});

async function load() {
  try {
    const results = await Promise.all(boards.map(([game]) => request('board',{game,size:5})));
    results.forEach((records,index) => {
      const [,,score,detail] = boards[index];
      const {list} = views[index];
      if (!records.length) { list.replaceChildren(element('li','첫 1등 도전!','rank-empty')); return; }
      list.replaceChildren(...records.map(record => {
        const item = element('li',null,record.place <= 3 ? `top top-${record.place}` : '');
        item.append(element('span',medals[record.place-1] ?? String(record.place),'rank-place'),
          element('span',record.avatar || '🙂','rank-face'),
          element('strong',record.name,'rank-name'),
          element('span',score(record),'rank-score'),
          element('small',detail(record),'rank-detail'));
        return item;
      }));
    });
    document.querySelector('#rank-updated').textContent = new Date().toLocaleTimeString('ko-KR',{timeZone:'Asia/Seoul'}) + ' 갱신';
  } catch (error) {
    document.querySelector('#rank-updated').textContent = error.message;
  }
}

if (!client) {
  const notice = document.querySelector('#rank-notice');
  notice.hidden = false;
  notice.textContent = connectionHint;
} else {
  void load();
  setInterval(load,15000);
}
