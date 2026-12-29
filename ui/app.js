'use strict';
(() => {
  const $ = (sel, where = document) => where.querySelector(sel);
  const all = (sel, where = document) => Array.from(where.querySelectorAll(sel));
  const { icon } = Icons;
  const host = $('#app'), popover = $('#popover'), dialog = $('#dialog');
  const esc = x => String(x).replace(/[&<>"']/g,c => ({'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;',"'":'&#39;'}[c]));
  const accents = { mic:'#0caa91',system:'#df8534',app:'#438be8',virtual:'#467ddf',tone:'#cf7a35',
    speaker:'#c16593',headphones:'#c16593',meter:'#4297ab',bus:'#8061ee' };
  const labels = { mic:'マイク',system:'システム',app:'アプリ',virtual:'仮想デバイス',tone:'発振器',
    speaker:'スピーカー',headphones:'ヘッドフォン',meter:'メーター',bus:'ステレオバス' };
  const kinds = {input:'入力',bus:'ミックスバス',output:'出力'};
  const sides = ['L','R'];
  const nodeMap = new Map();
  const uid = () => 'n-' + crypto.getRandomValues(new Uint32Array(2)).join('-');
  const field = (label,control) => `<label class="field">${label}${control}</label>`;
  const option = (value,label,selected=false) => `<option value="${esc(value)}" ${selected?'selected':''}>${esc(label)}</option>`;
  const textInput = (name,value='') => `<input name="${name}" type="text" required maxlength="64" value="${esc(value)}" autocomplete="off">`;
  const actionButton = (name,code,text,style='secondary') =>
    `<button type="button" class="${style}" data-act="${name}">${code ? icon(code,16) : ''}${esc(text)}</button>`;
  const fromPath = (e,selector) => e.composedPath().find(node => node instanceof Element && node.matches(selector));
  const current = () => model.patches.find(p=>p.id===model.active);
  const findNode = id => current().nodes.find(n=>n.id===id);
  const deviceOf = n => devices.find(d=>d.kind===n.kind && d.id===n.device);
  const roleOf = n => n.kind==='bus' ? 'bus' : deviceOf(n)?.role || (n.kind==='input'?'mic':'speaker');
  const root = () => host.shadowRoot;
  const ui = selector => $(selector,root());
  const valueOf = (form,name) => form.elements.namedItem(name).value;
  const dbText = x => (x>0?'+':'') + Number(Number(x).toFixed(1)).toString().replace('-','−');
  const frameObserver = new ResizeObserver(()=>scheduleLayout());
  let model, devices = [], transport = {}, history = {}, revision, zoom = 1;
  let pending = 0, queue = Promise.resolve(), polling = false, loading = false, layoutFrame = 0;
  let toastTimeout, menuActions = [], connector = null, dragging = null, visibleWarning = '', group = '';
  let editorCleanup = null;
  let drawnPatch = '', restoreScroll = null;
  const previewNodes = new Map();
  // Keep file and URL drops in the OS. They must never navigate the app.
  for (const name of ['dragover','drop']) document.addEventListener(name,e=>e.preventDefault());

  async function call(command) {
    let reply;
    if (window.webkit?.messageHandlers?.patch) {
      reply = JSON.parse(await window.webkit.messageHandlers.patch.postMessage(JSON.stringify(command)));
    } else if (typeof window.patchRequest === 'function') {
      reply = await window.patchRequest(command);
    } else throw Error('ネイティブ接続がありません。Patch-I/O アプリから開いてください。');
    if (!reply?.ok) throw Error(reply?.error || '音声エンジンに接続できません');
    return reply.data;
  }
  function toast(message,ms=3000) {
    const el = $('#toast');
    clearTimeout(toastTimeout);
    el.textContent = message;
    el.hidden = false;
    toastTimeout = setTimeout(()=>el.hidden=true,ms);
  }
  function report(error) {
    const message = error?.message || String(error);
    if (dialog.open && $('.form-error',dialog)) $('.form-error',dialog).textContent = message;
    else toast(message,4700);
  }
  function apply(data,redraw=true) {
    model = data.state;
    devices = data.devices || devices;
    revision = data.transport.revision;
    history = { undo:data.undo, redo:data.redo };
    if (redraw) draw();
    updateStats(data.transport);
  }
  async function reload() {
    const data = await call({op:'state'});
    apply(data);
  }
  function send(command,redraw=true) {
    pending++;
    const task = queue.then(async()=>{
      try {
        const data = await call({...command,ifRevision:revision});
        apply(data,redraw);
        return data;
      } catch (error) {
        await reload();
        throw error;
      } finally {pending--;}
    });
    queue = task.catch(()=>{});
    return task;
  }
  const change = (op,redraw=true,group='') => send({op:'edit',changes:Array.isArray(op)?op:[op],group},redraw);
  function updateStats(stats) {
    const changed = transport.running !== stats.running;
    transport = stats;
    if (!root()) return;
    const live = stats.running;
    const button = ui('.transport');
    if (changed || !button.childElementCount) {
      button.innerHTML = icon(live?'stop':'play',16) + (live?'停止':'開始');
      button.classList.toggle('running',live);
      ui('.engine').classList.toggle('running',live);
      ui('.engine span').textContent = live?'動作中':'停止中';
      ui('.patch[aria-current=true]')?.classList.toggle('live',live);
    }
    ui('.backend').textContent = stats.backend;
    const details = ui('.stats');
    details.textContent = live ?
      `${+(stats.sampleRate/1000).toFixed(2)} kHz　${stats.blockSize} frames` :
      `${current().nodes.length} ノード　${current().links.length} 接続`;
    details.title = live?`アンダーラン ${stats.underruns} 回・オーバーラン ${stats.overruns} 回`:'';
    for (const key of ['undo','redo']) ui(`[data-act="${key}"]`).disabled = !history[key];
    if (stats.warning && stats.warning !== visibleWarning) toast(stats.warning,5000);
    visibleWarning = stats.warning;
    updateMeters(nodeMap,stats.levels);
    updateMeters(previewNodes,stats.levels);
  }
  function updateMeters(nodes,levels) {
    for (const [id,el] of nodes) {
      const values = levels[id];
      const panel = el.panel;
      let maxLevel = 0;
      for (const [i,key] of ['leftDb','rightDb'].entries()) {
        const db = values?.[key] ?? -120;
        const row = el.meters[i];
        const normalized = Math.min(1,Math.max(0,1+db/60));
        maxLevel = Math.max(maxLevel,normalized);
        const side = sides[i].toLowerCase();
        panel.style.setProperty('--db-'+side,db);
        panel.style.setProperty('--level-'+side,normalized);
        row.fill.style.setProperty('--empty',((1-normalized)*100)+'%');
        const peak = db<=-100?'−∞':dbText(Math.round(db));
        if (row.text.textContent!==peak) row.text.textContent = peak;
        row.text.classList.toggle('clip',db>=0);
        row.text.title = `${db<=-100?'−∞':db} dBFS · クリップ ${values?.clipFrames||0} フレーム`;
      }
      panel.style.setProperty('--level',maxLevel);
    }
  }
  async function poll() {
    if (model && !pending && !loading && !polling) {
      polling = true;
      const seen = revision;
      try {
        const data = await call({op:'meters'});
        if (!pending && seen === revision && !loading) {
          if (data.revision !== revision) {
            await reload();
            if (dialog.open) {
              const form = $('form',dialog);
              if (form.checkConflict) form.checkConflict();
              else if ($('#connect',form)) routing();
            }
          } else updateStats(data);
        }
      } catch (e) {report(e);}
      finally {polling=false;}
    }
    setTimeout(poll,document.hidden ? 1000 : transport.running?65:440);
  }
  async function play() {
    if (loading) return;
    const button = ui('.transport');
    // Remember the action and revision shown when the user clicked. A queued
    // device or patch change can stop playback while this request is waiting.
    const command = transport.running ? {op:'stop'} : {op:'start',ifRevision:revision};
    loading = button.disabled = true;
    button.textContent = transport.running?'停止中…':'準備中…';
    try {
      await queue;
      updateStats(await call(command));
    } catch (e) {
      await reload();
      throw e;
    } finally {
      loading = button.disabled = false;
      updateStats(transport);
    }
  }

  function makePart(name,html) {
    const part = document.createElement('div');
    part.className = name;
    part.innerHTML = html;
    return part;
  }
  function channelLabel(n,d) {
    if (n.kind==='bus') return 'ステレオバス';
    if (!d) return 'デバイス未接続';
    if (n.muteOriginal) return labels[d.role]+' · ミキサーのみ';
    const start = n.pair*2+1;
    const pair = d.channels > 2 ? `CH ${start}–${Math.min(start+1,d.channels)}` :
      d.channels === 1 ? 'モノラル' : 'ステレオ';
    return labels[d.role]+' · '+pair;
  }
  function displayGain(strip,x) {
    const slider = $('.gain',strip);
    $('.panel',strip).style.setProperty('--gain-db',x);
    slider.style.setProperty('--gain',((Number(x)+60)/72*100)+'%');
    slider.setAttribute('aria-valuetext',x+' dB');
    $('.db span',strip).textContent = dbText(x);
  }
  function makeNode(n,preview=false) {
    const d = deviceOf(n), role = roleOf(n), color = accents[role] || accents.bus;
    const el = document.createElement('article');
    el.className = 'node';
    el.dataset.muted = String(n.mute);
    el.dataset.id = n.id;
    el.dataset.kind = n.kind;
    el.setAttribute('aria-label',n.name);
    el.style.setProperty('--node-color',color);
    const header = makePart('header',`
      <span class="badge">${icon(role==='virtual'?'loop':role,23)}</span>
      <div class="names"><span class="name" title="${esc(n.name)}">${esc(n.name)}</span>
        <span class="type">${esc(channelLabel(n,d))}</span></div>
      <button class="more" data-act="node-menu" title="ノードメニュー" aria-label="${esc(n.name)} のメニュー">${icon('more',19)}</button>`);
    if (!d && n.kind !== 'bus') header.classList.add('unavailable');
    const channels = makePart('channels',sides.map(side=>`<div class="channel" data-side="${side}">
      <span class="side">${side}</span><div class="meter"><span class="meter-fill"></span></div><span class="reading">−∞</span>
    </div>`).join(''));
    const controls = makePart('controls',`
      <button class="speaker" title="${n.mute?'ミュート解除':'ミュート'}" aria-label="${esc(n.name)} ミュート"
        aria-pressed="${n.mute}" data-act="mute">${icon(n.mute?'mute':'micLevel',17)}</button>
      <input type="range" min="-60" max="12" step="0.5" class="gain" aria-label="${esc(n.name)} のゲイン" value="${n.gainDb}" title="ゲイン · ダブルクリックで 0 dB">
      <button class="db" data-act="node-edit" title="ゲインとバランスを調整"><span></span><small>dB</small></button>`);
    controls.classList.toggle('muted',n.mute);
    const problem = Skins.mount(el,'node',n.skin,{header,channels,controls});
    if (problem && !preview) toast('デザインを標準表示に戻しました。'+problem);
    const strip = el.shadowRoot;
    el.panel = $('.panel',strip);
    el.panel.style.setProperty('--balance',n.pan);
    displayGain(strip,n.gainDb);
    el.meters = all('.channel',channels).map(row=>({row,fill:$('.meter-fill',row),text:$('.reading',row)}));
    for (const direction of ['in','out']) {
      if ((direction==='in' && n.kind==='input') || (direction==='out' && n.kind==='output')) continue;
      for (const side of sides) {
        const port = document.createElement('button');
        port.className = 'port '+direction;
        port.dataset.direction = direction;
        port.dataset.side = side;
        port.dataset.id = n.id;
        port.dataset.kind = n.kind;
        const label = n.name+' '+side+' '+(direction==='in'?'入力':'出力');
        port.setAttribute('aria-label',label);
        port.title = label+' · ドラッグまたはクリックで配線';
        const link = current().links.find(l=>direction==='in'?l.to===n.id && l.in===side:l.from===n.id && l.out===side);
        port.classList.toggle('linked',!!link);
        if (link && direction==='in') port.style.setProperty('--pin',accents[roleOf(findNode(link.from))]);
        strip.append(port);
      }
    }
    return el;
  }
  function makeScene(container,theme,preview=false) {
    const parts = {};
    const template = $('#layout').content.cloneNode(true);
    Icons.fill(template);
    for (const key of ['sidebar','toolbar','canvas','status']) parts[key] = $('.'+key,template);
    const problem = Skins.mount(container,'app',theme,parts);
    if (problem && !preview) toast('テーマを標準表示に戻しました。'+problem);
    const shadow = container.shadowRoot, graph = current();
    $('.patch-list',shadow).innerHTML = model.patches.map(p=>`
      <button class="patch" data-act="patch" data-id="${p.id}" title="${esc(p.name)}" aria-current="${p.id===model.active}">
        ${icon(p.id==='voice'?'mic':p.id==='check'?'wave':'bus',18)}<span>${esc(p.name)}</span>
      </button>`).join('');
    $('.title span',shadow).textContent = graph.name;
    if (preview) $('.transport',shadow).innerHTML = icon('play',15)+'開始';
    const scene = {shadow,nodes:preview?new Map():nodeMap};
    for (const [kind,label] of Object.entries(kinds)) {
      const nodes = graph.nodes.filter(n=>n.kind===kind);
      const column = makePart('column',`<div class="column-head">${icon(kind==='bus'?'sliders':kind)}
        <h2>${label}</h2><span class="count">${nodes.length}</span>
        <button data-act="add" class="add-node" data-kind="${kind}" title="${label}を追加" aria-label="${label}を追加">${icon('plus',16)}</button>
        </div><div class="stack"></div>`);
      const stack = $('.stack',column);
      for (const n of nodes) {
        const el = makeNode(n,preview);
        scene.nodes.set(n.id,el);
        stack.append(el);
      }
      if (!nodes.length) stack.innerHTML = `<button data-act="add" data-kind="${kind}" class="empty">${icon('plus')}${label}を追加</button>`;
      $('.surface',shadow).append(column);
    }
    return scene;
  }
  function draw() {
    const patchList = root() && ui('.patch-list');
    const viewport = root() && ui('.viewport');
    if (drawnPatch !== model.active) restoreScroll = null;
    else if (viewport && !restoreScroll) restoreScroll = {left:viewport.scrollLeft,top:viewport.scrollTop};
    const navScroll = patchList?.scrollTop || 0;
    drawnPatch = model.active;
    cancelConnection();
    hideMenu();
    frameObserver.disconnect();
    nodeMap.clear();
    makeScene(host,model.theme);
    ui('.patch-list').scrollTop = navScroll;
    ui('.patch[aria-current=true]')?.scrollIntoView({block:'nearest'});
    frameObserver.observe(ui('.viewport'));
    for (const node of nodeMap.values()) frameObserver.observe(node);
    scheduleLayout();
  }

  function scheduleLayout() {
    if (layoutFrame) return;
    layoutFrame = requestAnimationFrame(()=>{
      layoutFrame = 0;
      layout({shadow:root(),nodes:nodeMap},zoom);
      if (restoreScroll) {
        ui('.viewport').scrollTo(restoreScroll);
        restoreScroll = null;
      }
    });
  }
  const pin = (node,direction,side) => $(`.port.${direction}[data-side="${side}"]`,node.shadowRoot);
  function curve(a,b) {
    const dx = Math.max(34,Math.abs(b.x-a.x)*.46);
    return `M ${a.x} ${a.y} C ${a.x+dx} ${a.y} ${b.x-dx} ${b.y} ${b.x} ${b.y}`;
  }
  function point(port,bounds,ratio) {
    const rect = port.getBoundingClientRect();
    return { x:(rect.left + rect.width/2 - bounds.left)/ratio, y:(rect.top + rect.height/2 - bounds.top)/ratio };
  }
  function minimumWidth(surface) {
    const css = getComputedStyle(surface);
    return 3*210 + 2*parseFloat(css.columnGap) + parseFloat(css.paddingLeft) + parseFloat(css.paddingRight);
  }
  function layout({shadow,nodes},scale) {
    const viewport = $('.viewport',shadow), frame = $('.frame',shadow), surface = $('.surface',shadow);
    if (!viewport || !viewport.clientWidth) return;
    const width = Math.max(minimumWidth(surface),Math.floor(viewport.clientWidth/scale));
    surface.style.width = width+'px';
    surface.style.minHeight = Math.floor(viewport.clientHeight/scale)+'px';
    surface.style.transform = 'scale('+scale+')';
    frame.style.width = Math.ceil(width*scale)+'px';
    frame.style.height = Math.ceil(surface.offsetHeight*scale)+'px';
    const svg = $('.wires',shadow);
    svg.setAttribute('width',surface.offsetWidth);
    svg.setAttribute('height',surface.offsetHeight);
    const bounds = surface.getBoundingClientRect();
    const ratio = bounds.width/surface.offsetWidth;
    if (!ratio) return;
    for (const node of nodes.values()) {
      const box = node.getBoundingClientRect();
      for (const {row} of node.meters) {
        const r = row.getBoundingClientRect();
        const top = (r.top+r.height/2-box.top)/ratio;
        for (const dir of ['in','out']) {
          const port = pin(node,dir,row.dataset.side);
          if (port) port.style.top = top+'px';
        }
      }
    }
    let paths = '';
    for (const [index,link] of current().links.entries()) {
      const source = nodes.get(link.from),target = nodes.get(link.to);
      if (!source || !target) continue;
      const p = pin(source,'out',link.out), q = pin(target,'in',link.in);
      const path = curve(point(p,bounds,ratio),point(q,bounds,ratio));
      const sender = findNode(link.from), receiver = findNode(link.to);
      const color = accents[roleOf(sender)] || accents.bus;
      const muted = sender.mute || receiver.mute;
      paths += `<path d="${path}" class="wire" data-act="wire" data-link="${index}"><title>${esc(sender.name)} ${link.out} → ${esc(receiver.name)} ${link.in}</title></path>
        <path d="${path}" class="line${muted?' dim':''}" style="--cable:${color}"/>`;
    }
    svg.innerHTML = paths + '<path class="line preview"/>';
    const percent = $('.percent',shadow);
    percent.textContent = Math.round(scale*100)+'%';
    $('[data-act=zoom-in]',shadow).disabled = scale>=1.6;
    $('[data-act=zoom-out]',shadow).disabled = scale<=.5;
  }
  function changeZoom(value) {
    cancelConnection();
    zoom = Math.min(1.6,Math.max(.5,Math.round(value*100)/100));
    scheduleLayout();
  }
  function fit() {
    const view = ui('.viewport'), surface = ui('.surface');
    surface.style.minHeight = '0';
    changeZoom(Math.min(1,view.clientWidth/minimumWidth(surface),view.clientHeight/surface.offsetHeight));
    view.scrollTo(0,0);
  }
  function cancelConnection() {
    connector?.classList.remove('pending');
    connector = null;
    dragging = null;
    if (!root()) return;
    ui('.preview')?.removeAttribute('d');
    ui('.connect-help').hidden = true;
  }
  async function choosePort(port) {
    if (!connector) {
      connector = port;
      port.classList.add('pending');
      const label = ui('.connect-help');
      label.hidden = false;
      label.textContent = '接続する端子を選択　·　Esc でキャンセル';
      return;
    }
    const prev = connector;
    cancelConnection();
    if (prev===port) return;
    const [out,input] = prev.dataset.direction === 'out' ? [prev.dataset,port.dataset] : [port.dataset,prev.dataset];
    if (out.direction!=='out' || input.direction!=='in' || !(out.kind==='input' && input.kind==='bus' || out.kind==='bus' && input.kind==='output')) {
      toast('入力 → ミックスバス → 出力の順で端子を接続してください');
      return;
    }
    const link = {from:out.id,out:out.side,to:input.id,in:input.side};
    if (current().links.some(l=>Object.keys(link).every(k=>l[k]===link[k]))) {
      toast('すでに接続されています。ケーブルをクリックすると解除できます');
      return;
    }
    await change({op:'connect',...link});
  }
  function hoverPoint(event) {
    if (!connector) return;
    const surface = ui('.surface');
    const bounds = surface.getBoundingClientRect();
    const a = point(connector,bounds,zoom),b = {x:(event.clientX-bounds.x)/zoom,y:(event.clientY-bounds.y)/zoom};
    const line = ui('.line.preview');
    if (!line) return;
    line.style.setProperty('--cable',getComputedStyle(connector).getPropertyValue('--pin'));
    line.setAttribute('d',connector.dataset.direction==='out'?curve(a,b):curve(b,a));
  }
  function hideMenu() {
    popover.hidden = true;
    popover.replaceChildren();
    menuActions = [];
  }
  function menu(anchor,items,event) {
    hideMenu();
    menuActions = items;
    popover.innerHTML = items.map((item,i)=>item?`<button data-menu="${i}" class="${item[3]||''}">${icon(item[0])}${esc(item[1])}</button>`:'<hr>').join('');
    popover.hidden = false;
    const r = anchor.getBoundingClientRect();
    const x = event?.clientX ?? r.left, y = event?.clientY ?? r.bottom+5;
    popover.style.left = Math.max(8,Math.min(innerWidth-popover.offsetWidth-10,x))+'px';
    popover.style.top = Math.max(8,Math.min(innerHeight-popover.offsetHeight-10,y))+'px';
    $('button',popover)?.focus({preventScroll:true});
  }
  function modal(title,body,onSave=null,submit='保存',wide=false,destructive=false) {
    hideMenu();
    cancelConnection();
    dialog.classList.toggle('wide',wide);
    dialog.innerHTML = `<div class="dialog-head"><h2 id="dialog-title">${esc(title)}</h2>
      <button class="icon-button" type="button" data-close aria-label="閉じる">${icon('close',18)}</button></div>
      <form class="dialog-body">${body}<div class="form-error" role="alert"></div>
        ${onSave ? `<div class="actions"><button type="button" class="secondary" data-close>キャンセル</button>
          <button class="primary ${destructive?'delete':''}" type="submit">${esc(submit)}</button></div>` : ''}
      </form>`;
    dialog.setAttribute('aria-labelledby','dialog-title');
    const form = $('form',dialog);
    const initialRevision = revision;
    if (onSave) form.checkConflict = ()=>{
      const conflict = form.isStale ? form.isStale() : revision!==initialRevision;
      const message = $('.form-error',form);
      if (conflict) {
        message.dataset.conflict = 'true';
        message.textContent = '別の操作で編集中の設定が変更されました。入力内容をコピーしてから開き直してください。';
      } else if (message.dataset.conflict) {
        delete message.dataset.conflict;
        message.textContent = '';
      }
      $('button[type=submit]',form).disabled = conflict;
      return conflict;
    };
    form.onsubmit = async event=>{
      event.preventDefault();
      if (!onSave) return;
      const button = $('button[type=submit]',form);
      if (button.disabled || form.checkConflict()) return;
      button.disabled = true;
      try {
        await onSave(form);
        if (form.isConnected) dialog.close();
      } catch (e) {report(e);}
      finally {if (form.isConnected && dialog.open) form.checkConflict();}
    };
    if (!dialog.open) dialog.showModal();
    const first = $('input[type=text]',form);
    if (first) {first.focus();first.select();}
    return form;
  }
  function confirmRemove(label,description,op) {
    modal(label,`<p>${esc(description)}</p>`,()=>change(op),'削除',false,true);
  }
  function patchForm(op) {
    const duplicate = op==='patch.duplicate',rename = op==='patch.rename';
    const value = rename?current().name:duplicate?current().name+' のコピー':'新規パッチ';
    modal(rename?'パッチ名を変更':duplicate?'パッチを複製':'パッチを作成',
      field('パッチ名',textInput('name',value)),form=>change({op,name:valueOf(form,'name').trim()}),rename?'保存':'作成');
  }
  function patchMenu(anchor) {
    const p = current();
    const items = [
      ['pen','名前を変更',()=>patchForm('patch.rename')],
      ['copy','複製',()=>patchForm('patch.duplicate')],
      ['plus','新規パッチ',()=>patchForm('patch.add')]
    ];
    if (model.patches.length>1) items.push(null,['trash','パッチを削除',()=>confirmRemove('パッチを削除','「'+p.name+'」と配線を削除します。',{op:'patch.remove',id:p.id}),'danger']);
    menu(anchor,items);
  }
  function nodeMenu(anchor,n,event) {
    menu(anchor,[
      ['sliders','ノード設定',()=>nodeForm(n.kind,n)],
      ['palette','デザインを変更',()=>design(n.id)],
      [n.mute?'micLevel':'mute',n.mute?'ミュート解除':'ミュート',()=>change({op:'node.set',id:n.id,mute:!n.mute})],
      null,['trash','ノードを削除',()=>confirmRemove('ノードを削除','「'+n.name+'」と接続中のケーブルを削除します。',{op:'node.remove',id:n.id}),'danger']
    ],event);
  }
  async function refreshDevices() {
    devices = await call({op:'devices'});
    draw();
    updateStats(transport);
  }
  async function nodeForm(kind,n) {
    const bus = kind==='bus';
    if (!bus) await refreshDevices();
    const initial = n?.device || '';
    const deviceOptions = () => {
      const groups = {};
      for (const d of devices.filter(d=>d.kind===kind)) (groups[d.role] ||= []).push(d);
      const offline = initial && !devices.some(d=>d.id===initial && d.kind===kind);
      return `<option value="">デバイスを選択</option>` + (offline?option(initial,'未接続 · '+n.name,true):'') +
        Object.entries(groups).map(([role,items])=>`<optgroup label="${labels[role]}">${items.map(d=>option(d.id,d.name+(d.isDefault?'（既定）':''),d.id===initial)).join('')}</optgroup>`).join('');
    };
    const content = (bus?'':field('デバイス',`<div class="row"><select required name="device">${deviceOptions()}</select>
        <button class="icon-button" type="button" title="機器を再検索" aria-label="機器を再検索" id="refresh">${icon('refresh')}</button></div>`) +
        `<label class="field" id="pair-field" hidden>チャンネル<select name="pair"></select></label>`) +
      field('表示名',textInput('name',n?.name || (bus?'Mix Bus':'')))+
      `<div class="form-grid">
        ${field('ゲイン（dB）',`<input type="number" required name="gainDb" min="-60" max="12" step="any" value="${n?.gainDb??(bus?0:-6)}">`)}
        ${field('バランス（L −1 〜 R +1）',`<input type="number" required name="pan" min="-1" max="1" step="any" value="${n?.pan??0}">`)}
      </div><label class="switch"><input name="mute" type="checkbox" ${n?.mute || (!n && kind==='output')?'checked':''}>ミュート</label>
      <label class="switch" id="redirect" hidden><input name="muteOriginal" type="checkbox" ${n?.muteOriginal?'checked':''}>取り込み中は元の再生音を止める</label>
      <p class="source-note"></p>`;
    const form = modal(n?'ノード設定':kinds[kind]+'を追加',content,form=>{
      const data = {op:n?'node.set':'node.add',id:n?.id||uid(),name:valueOf(form,'name').trim(),
        gainDb:Number(valueOf(form,'gainDb')),pan:Number(valueOf(form,'pan')),mute:form.elements.mute.checked};
      if (!n) data.kind = kind;
      if (!bus) {data.device=valueOf(form,'device');data.pair=Number(valueOf(form,'pair'));}
      if (!bus && (!$('#redirect',form).hidden || n?.muteOriginal)) {
        data.muteOriginal = !$('#redirect',form).hidden && form.elements.muteOriginal.checked;
      }
      return change(data);
    },n?'保存':'追加');
    if (bus) return;
    const select = form.elements.device;
    function fillPair(updateName, pair=select.value===initial ? n?.pair??0 : 0) {
      const d = devices.find(d=>d.id===select.value && d.kind===kind);
      if (d && updateName) form.elements.namedItem('name').value = d.name;
      const count = d?.channels || 0;
      const pairs = Math.min(32,Math.ceil(count/2));
      const options = Array.from({length:pairs},(_,i)=>option(i,`CH ${i*2+1}–${Math.min(count,i*2+2)}`,pair===i));
      // Editing an offline node must not silently reroute it to channels 1–2.
      if (pair>=pairs) options.push(option(pair,`CH ${pair*2+1}–${pair*2+2}（未接続）`,true));
      form.elements.pair.innerHTML = options.join('');
      $('#pair-field',form).hidden = options.length<=1;
      const tap = select.value==='system' || select.value.startsWith('app:');
      $('#redirect',form).hidden = !tap;
      if (updateName) form.elements.muteOriginal.checked = false;
      const explain = () => {
        $('.source-note',form).textContent = tap ?
          (form.elements.muteOriginal.checked
            ? '動作中はこの入力の再生先がミキサーの出力だけになります。停止すると元に戻ります。'
            : '元の再生音はそのままです。スピーカーへも送ると二重に聞こえる場合があります。') +
          (select.value==='system'?' 個別に追加したアプリの音は除きます。':'') :
          kind==='output'?'マイクをスピーカーに接続する場合は、ハウリングにご注意ください。':'';
      };
      form.elements.muteOriginal.onchange = explain;
      explain();
    }
    fillPair(false);
    select.onchange = ()=>fillPair(true);
    $('#refresh',form).onclick = async()=>{
      const old = select.value, pair = Number(form.elements.pair.value);
      try {
        await refreshDevices();
        select.innerHTML = deviceOptions();
        select.value = old;
        fillPair(false,pair);
      } catch (e) {report(e);}
    };
  }

  function routing() {
    const graph = current();
    const rows = graph.links.map((link,index)=>`
      <div class="link-row">
        <div class="link-end"><span>${esc(findNode(link.from).name)}</span><b>${link.out}</b></div>
        ${icon('arrow',15)}
        <div class="link-end"><span>${esc(findNode(link.to).name)}</span><b>${link.in}</b></div>
        <button class="icon-button danger" data-remove="${index}" aria-label="この接続を解除" type="button">${icon('close',16)}</button>
      </div>`).join('');
    const sources = graph.nodes.filter(n=>n.kind!=='output');
    function ports(list) {
      return list.map(n=>['LR',...sides].map(side=>option(n.id+':'+side,n.name+' · '+side)).join('')).join('');
    }
    const form = modal('接続一覧',`<div class="link-rows">${rows}</div>
      <h3>接続を追加</h3>
      <div class="routing">
        <select name="from" aria-label="接続元" required>${ports(sources)}</select>
        ${icon('arrow',16)}
        <select name="to" aria-label="接続先" required></select>
        <button type="button" class="primary" id="connect">${icon('plus',15)}接続</button>
      </div><p>LR を選ぶと左右をまとめて接続できます。</p>`,null,null,true);
    const from = form.elements.from, to = form.elements.to;
    const update = ()=>{
      const [id,out] = from.value.split(':');
      const kind = findNode(id)?.kind==='input'?'bus':'output';
      const targets = graph.nodes.filter(n=>n.kind===kind);
      to.innerHTML = targets.map(n=>(out==='LR'?['LR']:sides).map(side=>option(n.id+':'+side,n.name+' · '+side)).join('')).join('');
      $('#connect',form).disabled = !to.value || !from.value;
    };
    update();
    from.onchange = update;
    const applyLink = async op=>{
      const scroll = $('.link-rows',form).scrollTop, previous = from.value;
      try {
        await change(op);
        if (!dialog.open) return;
        routing();
        const next = $('select[name=from]',dialog);
        next.value = previous;
        next.onchange();
        $('.link-rows',dialog).scrollTop = op.op==='connect'?1e6:scroll;
      } catch (e) {report(e);}
    };
    $('#connect',form).onclick = ()=>{
      const [id,out] = from.value.split(':'), [dest,input] = to.value.split(':');
      applyLink({op:'connect',from:id,to:dest,...(out==='LR'?{}:{out,in:input})});
    };
    for (const btn of all('[data-remove]',form))
      btn.onclick = ()=>applyLink({op:'disconnect',...graph.links[Number(btn.dataset.remove)]});
  }
  function design(target='') {
    const n = target?findNode(target):null, type = n?'node':'app';
    const skin = n?.skin || (n?{}:model.theme) || {};
    const patchId = model.active;
    const choices = option('','アプリ全体',!n)+current().nodes.map(node=>option(node.id,node.name,node.id===target)).join('');
    const presets = Object.entries(Skins.presets[type]).map(([id,p])=>option(id,p.name)).join('');
    const form = modal('デザイン',`
      <div class="form-grid">
        ${field('適用先',`<select name="targetId">${choices}</select>`)}
        ${field('プリセット',`<select name="preset">${option('custom','カスタム',true)}${presets}</select>`)}
      </div>
      <div class="editor">
        <div>
          ${field('HTML',`<textarea name="html" spellcheck="false" rows="5" placeholder="${esc(Skins.defaults[type])}">${esc(skin.html||Skins.defaults[type])}</textarea>`)}
          ${field('CSS',`<textarea name="css" spellcheck="false" rows="9" placeholder="${n?'.panel { --color: #db7841; }':'.workspace { --brand: #db7841; }'}">${esc(skin.css||'')}</textarea>`)}
        </div>
        <div class="editor-panel">
          <h3>プレビュー</h3>
          <div class="preview" inert></div>
          <p>${n?'ヘッダー・メーター・操作部の配置を変更できます。':'サイドバー・ツールバー・キャンバス・ステータスの配置を変更できます。'} HTML が空のときは標準の配置です。</p>
          <button type="button" class="secondary" id="reset-skin">標準に戻す</button>
        </div>
      </div>`,async form=>{
        const data = {html:valueOf(form,'html'),css:valueOf(form,'css')};
        Skins.verify(type,data);
        if (data.html === Skins.defaults[type]) data.html = '';
        await change({op:'skin',...(n?{id:n.id}:{}),...data});
        toast('デザインを保存しました');
      },'適用',true);
    // An agent moving a fader shouldn't discard a designer's work. Block an
    // overwrite only when the target itself changed or disappeared.
    form.isStale = ()=>{
      const latest = n ? findNode(n.id) : null;
      if (n && (model.active !== patchId || !latest)) return true;
      const next = n ? latest.skin : model.theme;
      return (next?.html||'') !== (skin.html||'') || (next?.css||'') !== (skin.css||'');
    };
    const el = form.elements;
    const pane = $('.preview',form);
    let timer = 0;
    if (editorCleanup) editorCleanup();
    editorCleanup = ()=>{clearTimeout(timer);previewNodes.clear();};
    function preview() {
      if (form.checkConflict()) return;
      const data = {html:el.html.value,css:el.css.value};
      try {
        Skins.verify(type,data);
        $('.form-error',form).textContent = '';
        previewNodes.clear();
        if (n) {
          const sample = makeNode({...n,skin:data},true);
          pane.replaceChildren(sample);
          previewNodes.set(n.id,sample);
          for (const {row} of sample.meters) {
            const y = row.getBoundingClientRect().top-sample.getBoundingClientRect().top+row.clientHeight/2;
            for (const dir of ['in','out']) {
              const port = pin(sample,dir,row.dataset.side);
              if (port) port.style.top = y+'px';
            }
          }
        } else {
          const box = document.createElement('div');
          box.className='app';
          pane.replaceChildren(box);
          const scene = makeScene(box,data,true);
          layout(scene,1);
          scene.nodes.forEach((v,k)=>previewNodes.set(k,v));
        }
        updateMeters(previewNodes,transport.levels);
      } catch (error) {$('.form-error',form).textContent = error.message;}
    }
    function preset() {
      const selected = Skins.presets[type][el.preset.value];
      el.html.value = (selected?.html??skin.html) || Skins.defaults[type];
      el.css.value = selected?.css??skin.css??'';
      preview();
    }
    const match = Object.entries(Skins.presets[type]).find(([id,p])=>
      p.html===(skin.html||'') && p.css===(skin.css||''));
    el.preset.value = match?.[0] || 'custom';
    el.preset.onchange = preset;
    el.targetId.onchange = ()=>design(el.targetId.value);
    $('#reset-skin',form).onclick = ()=>{el.preset.value='default';preset();};
    for (const area of [el.html,el.css]) area.oninput = ()=>{
      el.preset.value = 'custom';
      clearTimeout(timer);
      timer = setTimeout(preview,120);
    };
    preview();
  }

  async function agents() {
    const {cli} = await call({op:'integration'});
    const windows = cli.endsWith('.exe');
    const executable = windows ? "& '"+cli.replaceAll("'","''")+"'" : "'"+cli.replaceAll("'","'\\''")+"'";
    const formats = {
      codex: `[mcp_servers.patch-io]\ncommand = ${JSON.stringify(cli)}\nargs = ["mcp"]`,
      json: JSON.stringify({mcpServers:{'patch-io':{command:cli,args:['mcp']}}},null,2)
    };
    const target = current().nodes.find(n=>n.kind==='bus')?.id || '@app';
    const commands = `${executable} graph\n${executable} meters --watch\n${executable} skin get '${target}'`;
    const form = modal('エージェント連携',`
      <div class="row config-header"><h3>MCP サーバー</h3>
        <select id="config-format" aria-label="設定形式">
          <option value="codex">Codex · config.toml</option>
          <option value="json">汎用 · JSON</option>
        </select>
      </div>
      <p>クライアントの設定に追加すると、エージェントから配線やデザインの変更、音声の開始・停止、レベルの取得ができます。</p>
      <pre>${esc(formats.codex)}</pre>
      <button type="button" class="secondary" id="copy-config">${icon('copy',15)}設定をコピー</button>
      <h3>${windows?'PowerShell':'コマンドライン'}</h3><pre>${esc(commands)}</pre>
      <p>この端末内でアプリと設定を共有します。メーターは音量やクリップ回数のみを返します。</p>`,null,null,true);
    $('#config-format',form).onchange = event=>{
      $('pre',form).textContent = formats[event.target.value];
      $('#copy-config',form).innerHTML = icon('copy',15)+'設定をコピー';
    };
    $('#copy-config',form).onclick = async event=>{
      const button = event.currentTarget;
      const config = $('pre',form).textContent;
      try {
        if (navigator.clipboard?.writeText) await navigator.clipboard.writeText(config);
        else {
          const selection = getSelection();
          selection.selectAllChildren($('pre',form));
          if (!document.execCommand('copy')) throw Error();
          selection.removeAllRanges();
        }
        button.textContent = 'コピーしました';
      } catch {
        getSelection().selectAllChildren($('pre',form));
        button.textContent = '選択範囲をコピーしてください';
      }
    };
  }
  function help() {
    modal('Patch-I/O の使い方',`
      <h3>1　入力・バス・出力を選ぶ</h3>
      <p>各列の ＋ から追加します。「…」のノード設定で、機器やチャンネルペアを変更できます。</p>
      <h3>2　端子をつなぐ</h3>
      <p>入力からバスへ、バスから出力へ端子をドラッグします。端子を順にクリックしても接続できます。ケーブルをクリックして解除、または「接続一覧」で左右をまとめて編集します。</p>
      <h3>3　音を確認する</h3>
      <p>「開始」で音声処理が動きます。まずは「サウンドチェック」を選ぶと、テスト音を外に出さず確認できます。スピーカーアイコンでミュート、スライダーのダブルクリックで 0 dB に戻ります。</p>
      <p class="note">別アプリへ渡すには、BlackHole などの仮想デバイスを出力に指定し、受け取る側で同じ機器を入力に選びます。マイク音声のモニターにはヘッドフォンをおすすめします。</p>
      <h3>デザインの復旧</h3>
      <p>標準に戻すには「デザイン」で対象を選びます。画面が操作できないときは ⌘ / Ctrl + Shift + D でアプリ全体のデザイン編集を開けます。</p>`,null,null,true);
  }
  async function handleAction(el,event) {
    const n = findNode(el.getRootNode().host?.dataset.id);
    switch (el.dataset.act) {
      case 'patch': if (el.dataset.id!==model.active) await change({op:'patch.select',id:el.dataset.id}); break;
      case 'patch-menu': patchMenu(el); break;
      case 'patch-add': patchForm('patch.add'); break;
      case 'node-menu': nodeMenu(el,n); break;
      case 'node-edit': await nodeForm(n.kind,n); break;
      case 'add': await nodeForm(el.dataset.kind); break;
      case 'mute': await change({op:'node.set',id:n.id,mute:!n.mute}); break;
      case 'transport': await play(); break;
      case 'undo': case 'redo': await send({op:el.dataset.act}); break;
      case 'routing': routing(); break;
      case 'design': design(); break;
      case 'agents': await agents(); break;
      case 'help': help(); break;
      case 'zoom-in': changeZoom(zoom+.1); break;
      case 'zoom-out': changeZoom(zoom-.1); break;
      case 'zoom-reset': changeZoom(1); break;
      case 'fit': fit(); break;
      case 'wire': {
        const link = current().links[Number(el.dataset.link)];
        menu(el,[['close',link.out+' → '+link.in+' の接続を解除',()=>change({op:'disconnect',...link}),'danger']],event);
        break;
      }
    }
  }
  document.addEventListener('click',async event=>{
    try {
      if (event.target.closest('[data-close]')) {dialog.close();return;}
      const item = event.target.closest('[data-menu]');
      if (item) {
        const fn = menuActions[item.dataset.menu][2];
        hideMenu();
        await fn();
        return;
      }
      if (dialog.open) return;
      const port = fromPath(event,'.port');
      if (port && event.detail===0) {await choosePort(port);return;}
      if (port) return;
      const button = fromPath(event,'[data-act]');
      if (button && !button.disabled) await handleAction(button,event);
    } catch (error) {report(error);}
  });
  document.addEventListener('pointerdown',event=>{
    if (dialog.open || event.button!==0) return;
    if (!popover.contains(event.target)) hideMenu();
    const port = fromPath(event,'.port');
    if (!port) {cancelConnection();return;}
    event.preventDefault();
    dragging = {port,x:event.clientX,y:event.clientY,prior:connector};
    if (!connector) choosePort(port);
  });
  document.addEventListener('pointermove',hoverPoint);
  document.addEventListener('pointerup',event=>{
    if (!dragging) return;
    const {port,x,y,prior} = dragging;
    dragging = null;
    const hit = fromPath(event,'.port');
    if (hit && (hit!==port || prior)) choosePort(hit).catch(report);
    else if (!hit && Math.hypot(x-event.clientX,y-event.clientY)>5) cancelConnection();
  });
  document.addEventListener('pointercancel',cancelConnection);
  document.addEventListener('contextmenu',event=>{
    if (dialog.open) return;
    event.preventDefault();
    const node = fromPath(event,'.node');
    if (node) nodeMenu(node,findNode(node.dataset.id),event);
  });
  let gainTimer, latestGain;
  function flushGain() {
    if (!latestGain) return;
    clearTimeout(gainTimer);
    const {id,value,key} = latestGain;
    latestGain=null;
    change({op:'node.set',id,gainDb:value},false,key).catch(report);
  }
  function adjust(el) {
    const strip = el.getRootNode();
    const id = strip.host.dataset.id;
    const value = Number(el.value);
    if (!group) group = uid();
    displayGain(strip,value);
    if (latestGain && latestGain.id!==id) flushGain();
    const fresh = !latestGain;
    latestGain = {id,value,key:group};
    if (fresh) gainTimer = setTimeout(flushGain,38);
  }
  document.addEventListener('input',event=>{
    const slider = fromPath(event,'.gain');
    if (slider && !dialog.open) adjust(slider);
  });
  // "change" doesn't cross every WebKit shadow boundary. Flush mouse and key gestures too.
  for (const name of ['pointerup','keyup','focusout']) document.addEventListener(name,()=>{
    flushGain(); group = '';
  });
  document.addEventListener('dblclick',event=>{
    const slider = fromPath(event,'.gain');
    if (slider && !dialog.open) {slider.value='0';adjust(slider);flushGain();group='';}
  });
  document.addEventListener('keydown',event=>{
    if (event.key==='Escape') {cancelConnection();hideMenu();return;}
    if (dialog.open || !model || !(event.metaKey||event.ctrlKey)) return;
    if (event.key.toLowerCase()==='d' && event.shiftKey) {event.preventDefault();design();return;}
    if (event.key.toLowerCase()==='z') {
      const op = event.shiftKey?'redo':'undo';
      event.preventDefault();
      if (history[op]) send({op}).catch(report);
    }
  });
  dialog.addEventListener('close',()=>{editorCleanup?.();editorCleanup=null;dialog.replaceChildren();});
  window.addEventListener('resize',()=>{hideMenu();scheduleLayout();});
  window.addEventListener('blur',cancelConnection);
  reload().then(poll).catch(error=>{
    const el = $('#fatal');
    el.hidden=false;
    el.textContent='Patch-I/O を開けません。'+error.message;
  });
})();
