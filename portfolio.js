// 문정동 포트폴리오: 동아리 포트폴리오를 보고 별점과 한 줄 피드백을 남깁니다.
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
  body.innerHTML = '<div class="stack portfolio"><p>문산중학교 정보동아리(문정동)의 포트폴리오예요. 2분이면 다 읽어요! 보고 나서 별점과 한 줄 피드백을 남겨 주세요.</p><div data-viewer class="portfolio-viewer" hidden></div><p role="status"></p><div data-list class="portfolio-list"></div></div>';
  const viewer = body.querySelector('[data-viewer]');
  const status = body.querySelector('[role=status]');
  const list = body.querySelector('[data-list]');
  let data = {stats:[],mine:[],comments:null};

  if (!portfolios.length) {
    status.textContent = '아직 올라온 포트폴리오가 없어요. 곧 올라올 예정이에요!';
    return;
  }

  // 사이트 안에서 넘겨 보는 카드형 슬라이드
  function openSlides(item) {
    let index = 0;
    const count = element('span',null,'muted');
    const page = element('article',null,'pf-slide');
    page.tabIndex = -1;
    const dots = element('div',null,'pf-dots');
    dots.setAttribute('aria-hidden','true');
    dots.append(...item.slides.map(() => element('i')));
    const back = button('← 이전',() => go(index-1));
    const next = button('다음 →',() => {
      if (index < item.slides.length-1) { go(index+1); return; }
      const form = list.querySelector(`[data-portfolio="${item.id}"] form`);
      form.scrollIntoView({block:'center',behavior:'smooth'});
      form.querySelector('input').focus({preventScroll:true});
    },'blue');
    function go(to) {
      index = Math.min(item.slides.length-1,Math.max(0,to));
      const slide = item.slides[index];
      page.style.setProperty('--pf-color',slide.color);
      const icon = element('div',slide.icon,'pf-icon');
      icon.setAttribute('aria-hidden','true');
      page.replaceChildren(icon,element('h3',slide.title));
      for (const text of slide.text ?? []) page.append(element('p',text));
      if (slide.list) {
        const items = element('ul');
        for (const [name,text] of slide.list) {
          const line = element('li');
          line.append(element('b',name),element('span',text));
          items.append(line);
        }
        page.append(items);
      }
      if (slide.answer) {
        const reveal = button(slide.ask ?? '정답 보기',() => {
          reveal.replaceWith(element('p',slide.answer,'pf-answer'));
          page.focus({preventScroll:true});
        });
        page.append(reveal);
      }
      count.textContent = `${index+1} / ${item.slides.length}`;
      [...dots.children].forEach((dot,i) => dot.classList.toggle('on',i <= index));
      back.disabled = index === 0;
      next.textContent = index === item.slides.length-1 ? '별점 주러 가기 ↓' : '다음 →';
    }
    const head = element('div',null,'row portfolio-viewer-head');
    head.append(element('strong',item.title),count,button('닫기',() => { viewer.hidden = true; viewer.replaceChildren(); }));
    const controls = element('div',null,'row pf-controls');
    controls.append(back,dots,next);
    viewer.replaceChildren(head,page,controls);
    viewer.onkeydown = event => {
      if (event.key === 'ArrowRight') go(index+1);
      else if (event.key === 'ArrowLeft') go(index-1);
      else return;
      event.preventDefault();
    };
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
    box.append(element('p',stat ? `★ ${Number(stat.average).toFixed(1)} · ${stat.count}명 평가` : '아직 평가가 없어요','portfolio-score'));

    const links = element('div',null,'row');
    links.append(button('슬라이드 보기',() => open(item),'blue'));
    if (item.file) {
      const download = element('a','파일 받기','button');
      download.href = item.file;
      download.download = '';
      links.append(download);
    }
    box.append(links);

    const form = element('form',null,'stack portfolio-form');
    const picker = element('fieldset',null,'portfolio-stars');
    picker.append(element('legend','별점'));
    for (let n = 1; n <= 5; n++) {
      const label = element('label');
      const input = document.createElement('input');
      input.type = 'radio';
      input.name = 'rating';
      input.value = String(n);
      input.required = true;
      input.checked = mine?.rating === n;
      label.append(input,element('span','★'.repeat(n)));
      label.title = `별 ${n}개`;
      picker.append(label);
    }
    const note = element('label','한 줄 피드백');
    const text = document.createElement('input');
    text.name = 'comment';
    text.maxLength = 100;
    text.minLength = 2;
    text.required = true;
    text.placeholder = '좋았던 점이나 아쉬운 점을 적어 주세요 (2~100자)';
    text.value = mine?.comment ?? '';
    note.append(text);
    const submit = element('button',mine ? '피드백 고치기' : '피드백 남기기','blue');
    form.append(picker,note,submit);
    if (mine) form.append(element('p','✓ 피드백을 남겼어요','game-done'));
    form.onsubmit = async event => {
      event.preventDefault();
      const values = new FormData(form);
      submit.disabled = true;
      try {
        data = await api('portfolio_rate',{id:item.id,rating:Number(values.get('rating')),comment:String(values.get('comment')).trim()},actor);
        if (signal.aborted) return;
        report('피드백을 남겼어요. 고마워요!');
        complete();
        render();
      } catch (error) {
        if (!signal.aborted) report(error.message);
      } finally { submit.disabled = false; }
    };
    box.append(form);

    // 관리자에게만 받은 피드백 전체가 보입니다.
    const comments = data.comments?.filter(entry => entry.portfolio_id === item.id) ?? [];
    if (data.comments) {
      const panel = element('details',null,'portfolio-comments');
      panel.append(element('summary',`받은 피드백 ${comments.length}개 (관리자)`));
      for (const entry of comments) {
        const line = element('div',null,'item');
        line.append(element('strong',`${stars(entry.rating)} ${entry.student_no} ${entry.name}`),element('p',entry.comment));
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
    status.textContent = '포트폴리오를 불러오는 중…';
    render();
    try {
      data = await api('portfolio_list',{},actor);
      if (signal.aborted) return;
      status.textContent = `포트폴리오 ${portfolios.length}개 · 하나 이상에 별점과 피드백을 남기면 체험 완료!`;
      if (data.mine?.length) complete();
      render();
    } catch (error) {
      if (!signal.aborted) status.textContent = error.message;
    }
  }
  void load();
}
