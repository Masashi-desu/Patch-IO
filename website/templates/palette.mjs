import {icon, codeBlock, escape} from './common.mjs';

// The app wraps ui/node.css in the same cascade layer before applying the skin.
// Reusing that stylesheet keeps the sample controls in sync without native IPC.
const sample = `.panel {
  --surface: #232738;
  --edge: #191d29;
  --text: #f8faff;
  --sub: #c5ccdf;
  --rail: #464d63;
  --color: #65e1c2;
  border-radius: 14px;
}`;

function channel(side, value) {
  const empty = Math.abs(value) / 60 * 100;
  return `<div class="channel" data-side="${side}"><span class="side">${side}</span>
    <div class="meter"><span class="meter-fill" style="--empty:${empty}%"></span></div>
    <span class="reading">−${Math.abs(value)}</span></div>`;
}

export function palette(style) {
  return `<div class="lab">
    <div class="lab-view js-only">
      <div class="mini-node" data-kind="bus" aria-label="Main Mix の配色プレビュー">
        <template shadowrootmode="open">
          <style>
            @layer patchDefaults {
              :host {--font:-apple-system,BlinkMacSystemFont,"Segoe UI","Hiragino Sans","Yu Gothic UI",sans-serif}
              ${style}
              .speaker,.db {display:flex;align-items:center;justify-content:center}
              .gain {height:4px;margin-block:9px;border-radius:4px;background:linear-gradient(to right,var(--color) 72%,var(--rail) 72%);position:relative}
              .gain::after {content:"";position:absolute;top:-5px;left:calc(72% - 7px);border-radius:50%;width:14px;height:14px;background:white;box-shadow:0 1px 3px #0003}
            }
          </style>
          <style class="palette-style">${sample}</style>
          <div class="panel">
            <div class="header"><span class="badge">${icon('sliders',21)}</span>
              <div class="names"><span class="name">Main Mix</span><span class="type">ステレオバス</span></div>
              <span class="more" aria-hidden="true">•••</span>
            </div>
            <div class="channels">${channel('L',-15)}${channel('R',-18)}</div>
            <div class="controls"><span class="speaker">${icon('audio',17)}</span><span class="gain"></span><span class="db">−8 <small>dB</small></span></div>
          </div>
        </template>
      </div>
      <div class="lab-options">
        <label>パネル<select id="material">
          <option value="navy">ネイビー</option><option value="ivory">アイボリー</option>
          <option value="graphite">チャコール</option><option value="paper">ホワイト</option>
        </select></label>
        <fieldset><legend>メーター</legend>
          <div class="paints">${[['#65e1c2','ミント'],['#ffb24c','アンバー'],['#a990ff','ラベンダー'],['#ed638a','ローズ'],['#146b5f','深緑']].map(([color,name],i)=>`<label class="paint" title="${name}">
            <input name="paint" type="radio" aria-label="${name}" value="${color}" style="--paint:${color}" ${i===0?'checked':''}></label>`).join('')}</div>
        </fieldset>
        <div><output for="rounding">14 px</output><label for="rounding">角の丸み</label>
          <input type="range" min="0" max="30" step="1" value="14" id="rounding"></div>
      </div>
    </div>
    ${codeBlock('CSS',sample)}
  </div>`;
}

export function samples() {
  return `<div class="sample-list">${[['needle','アナログメーター','ノード'],['graphite','グラファイト','アプリ全体']].map(
    ([slug,name,target])=>`<div class="sample"><div><small>${escape(target)}</small><strong>${escape(name)}</strong></div>
      <div>${['html','css'].map(ext=>`<a href="../examples/skins/${slug}.${ext}" download aria-label="${name}の ${ext} を保存">${icon('download',15)}${ext.toUpperCase()}</a>`).join('')}</div>
    </div>`).join('')}</div>`;
}
