// Called with a compact local index appended by build.mjs. No fetch is needed.
function initGuideSearch(sections) {
  const dialog = document.getElementById('search-dialog');
  if (!dialog?.showModal) return;
  const input = dialog.querySelector('input');
  const results = dialog.querySelector('nav');
  const status = dialog.querySelector('.search-status');
  const normalize = s => s.normalize('NFKC').toLowerCase();
  const list = sections.map(entry=>({...entry,keywords:normalize(entry.title+' '+entry.page+' '+entry.text)}));

  function render() {
    const words = normalize(input.value.trim()).split(/\s+/).filter(Boolean);
    const entries = words.length
      ? list.filter(entry => words.every(word=>entry.keywords.includes(word)))
        .sort((a,b) => rank(b) - rank(a))
      : list.filter(entry => !entry.url.includes('#'));
    function rank(entry) {
      return words.reduce((total,word)=>total +
        (normalize(entry.title).includes(word) ? 3 : 0) +
        (normalize(entry.page).includes(word) ? 1 : 0) +
        (normalize(entry.text).includes(word) ? 1 : 0),0);
    }
    results.replaceChildren();
    status.textContent = !words.length ? 'すべてのガイド'
      : entries.length ? entries.length + ' 件の結果' : '該当する項目がありません。別の言葉でお試しください。';
    for (const entry of entries) {
      const a = document.createElement('a');
      a.href = entry.url;
      const title = document.createElement('b');
      title.textContent = entry.title;
      if (entry.url.includes('#')) {
        const chapter = document.createElement('small');
        chapter.textContent = entry.page;
        a.append(chapter);
      }
      a.append(title);
      if (entry.text) {
        const p = document.createElement('span');
        const startAt = words.map(word=>normalize(entry.text).indexOf(word)).find(i=>i>=0) ?? 0;
        const start = Math.max(startAt - 18,0);
        p.textContent = (start ? '…':'') + entry.text.slice(start,start+86) + (entry.text.length>start+86?'…':'');
        a.append(p);
      }
      results.append(a);
    }
    results.scrollTop=0;
  }
  for (const button of document.querySelectorAll('.open-search')) {
    button.hidden = false;
    button.addEventListener('click', () => {
      input.value = '';
      dialog.showModal();
      render();
      input.focus();
    });
  }
  input.addEventListener('input',render);
  results.addEventListener('click',event=>{
    if (!event.target.closest('a')) return;
    dialog.close();
    document.querySelector('.mobile-index').open=false;
  });
  dialog.addEventListener('click',event=>{if(event.target===dialog)dialog.close();});
  dialog.addEventListener('keydown',event=>{
    if (event.isComposing) return;
    if (event.key==='Enter' && event.target===input) {
      event.preventDefault();
      results.querySelector('a')?.click();
    }
    if (!['ArrowDown','ArrowUp'].includes(event.key)) return;
    const anchors = [input, ...results.querySelectorAll('a')];
    const current = anchors.indexOf(event.target);
    if (current<0) return;
    event.preventDefault();
    anchors[Math.max(0,Math.min(anchors.length-1,current+(event.key==='ArrowDown'?1:-1)))].focus();
  });
}
