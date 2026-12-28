// 문정동 포트폴리오: 동아리 포트폴리오를 보고 별점을 남깁니다. 한 줄 피드백은 선택입니다.
import {portfolios} from './portfolios.js';
import {button,element} from './ui.js';

const LOCAL = /^(localhost|127\.0\.0\.1|\[::1\])$/.test(location.hostname);
const stars = n => '★'.repeat(n) + '☆'.repeat(5-n);

function viewerUrl(file) {
  const url = new URL(file,location.href).href;
  if (/\.pdf$/i.test(file)) return url;
  if (LOCAL) return null; // Office 미리보기는 인터넷에 공개된 주소에서만 열립니다.
  return 'https://view.officeapps.live.com/op/embed.aspx?src=' + encodeURIComponent(url);
}

export function portfolio({body,signal,api,currentUser,report,complete}) {
  const actor = currentUser();
  body.innerHTML = '<div class="stack portfolio"><div data-viewer class="portfolio-viewer" hidden></div><p role="status"></p><div data-list class="portfolio-list"></div></div>';
  const viewer = body.querySelector('[data-viewer]');
  const status = body.querySelector('[role=status]');
  const list = body.querySelector('[data-list]');
  let data = {stats:[],mine:[],comments:null};

  if (!portfolios.length) {
    status.textContent = '준비 중';
    return;
  }

  // PPT에서 뽑은 슬라이드 그림(폴더/1.png, 2.png …)을 사이트 안에서 넘겨 봅니다. PPT 프로그램이 없어도 열려요.
  function openSlides(item) {
    let index = 0;
    const last = item.slides.length-1;
    const src = n => `${item.images}/${n+1}.png`;
    const count = element('span',null,'muted');
    const page = document.createElement('img');
    page.className = 'pf-page';
    page.width = 1600;
    page.height = 900;
    page.tabIndex = -1;
    const stage = element('div',null,'pf-stage');
    stage.append(page);
    const back = button('← 이전',() => go(index-1));
    const next = button('다음 →',() => {
      if (index < last) { go(index+1); return; }
      enlarge(false);
      const form = list.querySelector(`[data-portfolio="${item.id}"] form`);
      form.scrollIntoView({block:'center',behavior:'smooth'});
      form.querySelector('input').focus({preventScroll:true});
    },'blue');
    function go(to) {
      index = Math.min(last,Math.max(0,to));
      page.src = src(index);
      page.alt = `${index+1}번 슬라이드. ${item.slides[index]}`;
      if (index < last) new Image().src = src(index+1);
      count.textContent = `${index+1} / ${item.slides.length}`;
      back.disabled = index === 0;
      next.textContent = index === last ? '별점 주러 가기 ↓' : '다음 →';
    }
    // 그림의 왼쪽 1/3을 누르면 이전, 나머지는 다음
    page.onclick = event => {
      go(event.offsetX < page.offsetWidth/3 ? index-1 : index+1);
    };
    const head = element('div',null,'row portfolio-viewer-head');
    head.append(element('strong',item.title),count);
    // 화면 가득 보기: 세로로 든 휴대폰에서는 슬라이드를 옆으로 돌려 꽉 채웁니다.
    const big = button('크게 보기',() => enlarge(!viewer.classList.contains('big')));
    function enlarge(on) {
      viewer.classList.toggle('big',on);
      big.textContent = on ? '작게 보기' : '크게 보기';
      page.focus({preventScroll:true});
    }
    head.append(big,button('닫기',() => { enlarge(false); viewer.hidden = true; viewer.replaceChildren(); }));
    const controls = element('div',null,'row pf-controls');
    controls.append(back,next);
    viewer.replaceChildren(head,stage,controls);
    viewer.onkeydown = event => {
      if (event.key === 'ArrowRight') go(index+1);
      else if (event.key === 'ArrowLeft') go(index-1);
      else if (event.key === 'Escape' && viewer.classList.contains('big')) enlarge(false);
      else return;
      event.preventDefault();
    };
    enlarge(false);
    go(0);
    viewer.hidden = false;
    page.focus({preventScroll:true});
    viewer.scrollIntoView({block:'nearest',behavior:'smooth'});
  }

  function open(item) {
    if (item.slides) { openSlides(item); return; }
    viewer.onkeydown = null;
    const src = viewerUrl(item.file);
    const close = button('닫기',() => { viewer.hidden = true; viewer.replaceChildren(); });
    const head = element('div',null,'row portfolio-viewer-head');
    head.append(element('strong',item.title),close);
    if (src) {
      const frame = document.createElement('iframe');
      frame.src = src;
      frame.title = item.title + ' 슬라이드';
      frame.loading = 'lazy';
      frame.allowFullscreen = true;
      viewer.replaceChildren(head,frame);
    } else {
      viewer.replaceChildren(head,element('p','이 PC(로컬 실행)에서는 PPT 미리보기가 열리지 않아요. 배포된 사이트에서 보거나 「파일 받기」로 확인해 주세요.','muted'));
    }
    viewer.hidden = false;
    viewer.scrollIntoView({block:'nearest',behavior:'smooth'});
  }

  function card(item) {
    const stat = data.stats.find(entry => entry.id === item.id);
    const mine = data.mine.find(entry => entry.id === item.id);
    const box = element('article',null,'portfolio-card' + (mine ? ' rated' : ''));
    box.dataset.portfolio = item.id;
    box.append(element('h3',item.title));
    if (item.author) box.append(element('p',item.author,'muted'));
    if (item.summary) box.append(element('p',item.summary));
    box.append(element('p',stat ? `★ ${Number(stat.average).toFixed(1)} · ${stat.count}명` : '첫 별점을 주세요','portfolio-score'));

    const links = element('div',null,'row');
    links.append(button('슬라이드 보기',() => open(item),'blue'));
    if (item.file) {
      const download = element('a',/\.pptx$/i.test(item.file) ? 'PPT 받기' : '파일 받기','button');
      download.href = item.file;
      download.download = '';
      links.append(download);
    }
    box.append(links);

    const form = element('form',null,'stack portfolio-form');
    const picker = element('fieldset',null,'star-picker');
    picker.append(element('legend',mine ? '내 별점' : '별점 주기'));
    for (let n = 1; n <= 5; n++) {
      const label = element('label');
      const input = document.createElement('input');
      input.type = 'radio';
      input.name = 'rating';
      input.value = String(n);
      input.checked = mine?.rating === n;
      input.setAttribute('aria-label',`별 ${n}개`);
      // 별을 누르면 바로 저장됩니다.
      input.onchange = () => send(n,mine?.comment ?? '',`★ ${n}`,() => list.querySelector(`[data-portfolio="${item.id}"] input:checked`)?.focus({preventScroll:true}));
      label.append(input,element('span','★'));
      picker.append(label);
    }
    form.append(picker);
    async function send(rating,comment,message,after) {
      picker.disabled = true;
      try {
        data = await api('portfolio_rate',{id:item.id,rating,comment},actor);
        if (signal.aborted) return;
        report(message);
        complete();
        render();
        after?.();
      } catch (error) {
        if (signal.aborted) return;
        report(error.message);
        render();
      }
    }
    // 별점을 준 뒤에만 나오는 선택 항목
    if (mine) {
      const extra = element('details',null,'portfolio-note');
      extra.open = Boolean(mine.comment);
      extra.append(element('summary','한 줄 피드백 (선택)'));
      const row = element('div',null,'row');
      const text = document.createElement('input');
      text.name = 'comment';
      text.maxLength = 100;
      text.minLength = 2;
      text.value = mine.comment ?? '';
      text.setAttribute('aria-label','한 줄 피드백');
      row.append(text,element('button','남기기','blue'));
      extra.append(row);
      form.append(extra);
    }
    form.onsubmit = event => {
      event.preventDefault();
      if (mine) void send(mine.rating,form.elements.comment.value.trim(),'피드백 저장');
    };
    box.append(form);

    // 관리자에게만 받은 피드백 전체가 보입니다.
    const comments = data.comments?.filter(entry => entry.portfolio_id === item.id) ?? [];
    if (data.comments) {
      const panel = element('details',null,'portfolio-comments');
      panel.append(element('summary',`받은 피드백 ${comments.length}개 (관리자)`));
      for (const entry of comments) {
        const line = element('div',null,'item');
        line.append(element('strong',`${stars(entry.rating)} ${entry.student_no} ${entry.name}`),element('p',entry.comment || '(별점만)'));
        line.append(button('삭제',async () => {
          if (!confirm(`${entry.name}님의 피드백을 지울까요?`)) return;
          try { data = await api('portfolio_remove',{id:item.id,account:entry.account_id},actor); render(); }
          catch (error) { report(error.message); }
        },'small'));
        panel.append(line);
      }
      box.append(panel);
    }
    return box;
  }

  function render() {
    list.replaceChildren(...portfolios.map(card));
  }

  async function load() {
    status.textContent = '불러오는 중…';
    render();
    try {
      data = await api('portfolio_list',{},actor);
      if (signal.aborted) return;
      status.textContent = '';
      if (data.mine?.length) complete();
      render();
    } catch (error) {
      if (!signal.aborted) status.textContent = error.message;
    }
  }
  void load();
}
