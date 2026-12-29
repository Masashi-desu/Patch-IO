(() => {
  document.body.classList.add('js');

  const menu = document.querySelector('.menu-toggle');
  const nav = document.querySelector('.nav');
  const bar = document.querySelector('.topbar');
  function menuOpen(open) {
    nav.classList.toggle('is-open',open);
    menu.setAttribute('aria-expanded',String(open));
    menu.setAttribute('aria-label',open ? 'メニューを閉じる' : 'メニュー');
    if (open) nav.querySelector('a').focus();
  }
  menu.addEventListener('click', () => menuOpen(!nav.classList.contains('is-open')));
  nav.addEventListener('click', () => menuOpen(false));
  document.addEventListener('keydown', event => {
    if (event.key==='Escape' && nav.classList.contains('is-open')) {
      menuOpen(false);
      menu.focus();
    }
  });
  for (const type of ['click','focusin']) document.addEventListener(type,event => {
    if (nav.classList.contains('is-open') && !bar.contains(event.target)) menuOpen(false);
  });
  matchMedia('(max-width:820px)').addEventListener('change', () => menuOpen(false));

  // Give short chapter jumps and long trips back to the top a consistent pace.
  const reducedMotion = matchMedia('(prefers-reduced-motion: reduce)');
  let scrollFrame;
  function cancelScroll() {
    cancelAnimationFrame(scrollFrame);
    scrollFrame = 0;
  }
  for (const type of ['wheel','touchstart','pointerdown','keydown','popstate','pagehide']) {
    addEventListener(type,cancelScroll,{passive:true});
  }
  function scrollToAnchor(target) {
    cancelScroll();
    const root = document.documentElement;
    const start = scrollY;
    const offset = parseFloat(getComputedStyle(root).scrollPaddingTop) || 0;
    const top = target.getBoundingClientRect().top + start - offset;
    const end = Math.max(0,Math.min(top,root.scrollHeight-root.clientHeight));
    const delta = end - start;
    const duration = Math.min(640,280 + Math.abs(delta)*.14);
    const begin = performance.now();
    function step(now) {
      const t = reducedMotion.matches ? 1 : Math.min(1,Math.max(0,(now-begin)/duration));
      scrollTo({top:start + delta*t*t*(3-2*t),behavior:'instant'});
      scrollFrame = t < 1 ? requestAnimationFrame(step) : 0;
    }
    if (Math.abs(delta)>1) scrollFrame = requestAnimationFrame(step);
  }
  document.addEventListener('click',event => {
    const link = event.target.closest('a[href]');
    if (!link?.hash || link.target || link.hasAttribute('download') || event.defaultPrevented ||
        event.button || event.ctrlKey || event.shiftKey || event.metaKey || event.altKey || reducedMotion.matches) return;
    if (link.href.split('#')[0] !== location.href.split('#')[0]) return;
    const target = document.getElementById(link.hash.slice(1));
    if (!target) return;
    // Preserve deep links and Back without triggering the browser's initial jump.
    try {
      if (link.hash !== location.hash) history.pushState(null,'',link.hash);
    } catch { return; }
    event.preventDefault();
    if (!target.hasAttribute('tabindex')) {
      target.tabIndex = -1;
      target.addEventListener('blur',()=>target.removeAttribute('tabindex'),{once:true});
    }
    target.focus({preventScroll:true});
    scrollToAnchor(target);
  });
  // Leave reloads and history traversals at their restored positions.
  if (performance.getEntriesByType('navigation')[0]?.type === 'navigate') {
    addEventListener('pageshow',event => {
      const target = document.getElementById(location.hash.slice(1));
      if (!target || event.persisted || reducedMotion.matches || scrollY) return;
      scrollToAnchor(target);
    },{once:true});
  }

  const gallery = document.querySelector('.gallery');
  if (gallery) {
    const picker = gallery.querySelector('.view-options');
    const options = gallery.querySelectorAll('.view-option');
    const panels = gallery.querySelectorAll('.shot');
    const captions = gallery.querySelectorAll('.screen-caption span');
    function select(index) {
      picker.style.setProperty('--index',index);
      gallery.dataset.current = options[index].dataset.screen;
      options.forEach((option,i) => {
        const active = i === index;
        if (active) option.setAttribute('aria-current','true');
        else option.removeAttribute('aria-current');
        panels[i].inert = !active;
        for (const el of [panels[i],captions[i]]) {
          if (active) el.removeAttribute('aria-hidden');
          else el.setAttribute('aria-hidden','true');
        }
      });
    }
    options.forEach((option,i) => {
      option.addEventListener('click', event => {
        if (event.ctrlKey || event.shiftKey || event.metaKey || event.altKey) return;
        event.preventDefault();
        select(i);
      });
      option.addEventListener('keydown', event => {
        if (event.ctrlKey || event.shiftKey || event.metaKey || event.altKey) return;
        const count = options.length;
        const next = {ArrowLeft:(i+count-1)%count, ArrowRight:(i+1)%count, Home:0, End:count-1}[event.key];
        if (next === undefined) return;
        event.preventDefault();
        options[next].focus({preventScroll:true});
        select(next);
      });
    });
  }

  const dialog = document.querySelector('.lightbox');
  const viewer = dialog.querySelector('.viewer-body');
  if (dialog.showModal) {
    document.querySelectorAll('[data-zoom]').forEach(anchor => {
      anchor.addEventListener('click',event => {
        if (event.ctrlKey || event.shiftKey || event.metaKey || event.altKey) return;
        event.preventDefault();
        const img = viewer.querySelector('img');
        const alt = anchor.querySelector('img').alt;
        const center = () => {
          viewer.scrollTop = 0;
          viewer.scrollLeft = Math.max(0, (viewer.scrollWidth - viewer.clientWidth) / 2);
        };
        img.onload = center;
        img.src = anchor.href;
        img.alt = alt;
        dialog.querySelector('p').textContent = alt;
        dialog.showModal();
        if (img.complete) center();
      });
    });
    dialog.addEventListener('click', event => {if (event.target===dialog) dialog.close();});
  }

  const mobileIndex = document.querySelector('.mobile-index');
  mobileIndex?.addEventListener('click', event => {
    if (event.target.closest('a')) mobileIndex.open = false;
  });
  const toc = [...document.querySelectorAll('.doc-contents .toc a')];
  if (toc.length) {
    const chapters = toc.map(a=>document.getElementById(a.hash.slice(1)));
    let scheduled = false;
    function highlight() {
      scheduled = false;
      const top = bar.getBoundingClientRect().bottom + 55;
      let current = -1;
      chapters.forEach((el,i)=>{if(el.getBoundingClientRect().top < top) current=i;});
      if (innerHeight+scrollY+3>=document.documentElement.scrollHeight) current=chapters.length-1;
      toc.forEach((a,i)=>{if (i===current) a.setAttribute('aria-current','location'); else a.removeAttribute('aria-current');});
    }
    addEventListener('scroll',()=>{
      if (!scheduled) {scheduled = true; requestAnimationFrame(highlight);}
    },{passive:true});
    highlight();
  }

  const lab = document.querySelector('.lab');
  if (lab) {
    const host = lab.querySelector('.mini-node');
    if (!host.shadowRoot) host.attachShadow({mode:'open'}).append(host.querySelector('template').content.cloneNode(true));
    const themes = {
      navy:['#232738','#191d29','#f8faff','#c5ccdf','#464d63'],
      graphite:['#242522','#161712','#fff9ed','#dad7cd','#51534d'],
      ivory:['#fff8eb','#d6cab6','#302d2a','#625d54','#e1dacc'],
      paper:['#ffffff','#d6dbe9','#242535','#646978','#e6e8f2'],
    };
    const props = ['surface','edge','text','sub','rail','color'];
    const style = host.shadowRoot.querySelector('.palette-style');
    const code = lab.querySelector('code');
    function refresh() {
      const material = lab.querySelector('#material').value;
      const radius = lab.querySelector('#rounding').value;
      const colors = [...themes[material],lab.querySelector('input[name="paint"]:checked').value];
      const variables = props.map((key,i)=>`  --${key}: ${colors[i]};`).join('\n');
      style.textContent = code.textContent = `.panel {\n${variables}\n  border-radius: ${radius}px;\n}`;
      lab.querySelector('output').textContent = radius + ' px';
    }
    lab.addEventListener('input', refresh);
    refresh();
  }

  document.querySelectorAll('.copy').forEach(button => {
    let timer;
    button.addEventListener('click', async () => {
      const code = button.closest('.code-block').querySelector('code');
      const caption = button.querySelector('span');
      clearTimeout(timer);
      try {
        await navigator.clipboard.writeText(code.textContent);
        button.classList.add('copied');
        caption.textContent = 'コピーしました';
      } catch {
        // Some file viewers disable clipboard access. Select exactly the code.
        const selection = getSelection();
        const range = document.createRange();
        range.selectNodeContents(code);
        selection.removeAllRanges();
        selection.addRange(range);
        caption.textContent = '選択範囲をコピーしてください';
      }
      timer = setTimeout(() => {
        caption.textContent = 'コピー';
        button.classList.remove('copied');
      }, 2400);
    });
  });
})();
