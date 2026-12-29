// All dimensions use the same viewBox. Native HTML controls sit on the matching
// SVG parts so the instrument works with keyboard, pointer and touch input.
const variants = [
  { id: 'mic', x: 10, y: 44, label: 'MIC', name: 'マイク', cable: 'violet',
    symbol: '<rect x="-8" y="-22" width="16" height="28" rx="8"/><path d="M-15-3v2a15 15 0 0 0 30 0v-2M0 14v8m-8 0H8"/>' },
  { id: 'music', x: 10, y: 304, label: 'MUSIC', name: '音楽', cable: 'orange',
    symbol: '<path d="M-10 13v-27l28-6V8M-10-6l28-6"/><ellipse cx="-16" cy="14" rx="7" ry="5.8" transform="rotate(-23 -16 14)" fill="currentColor"/><ellipse cx="12" cy="9" rx="7" ry="5.8" transform="rotate(-23 12 9)" fill="currentColor"/>' },
  { id: 'phones', x: 624, y: 202, label: 'PHONES', name: 'ヘッドフォン', cable: 'teal',
    symbol: '<path d="M-20 6v-6a20 20 0 0 1 40 0v6"/><rect x="-20" y="1" width="10" height="18" rx="4"/><rect x="10" y="1" width="10" height="18" rx="4"/>' },
];
const defs = `
  <defs>
    <linearGradient id="shell" x1="0" y1="0" x2=".4" y2="1">
      <stop stop-color="#fdfdfd"/><stop offset=".4" stop-color="#e4e3df"/><stop offset=".94" stop-color="#d7d7d4"/><stop offset="1" stop-color="#c4c4c1"/>
    </linearGradient>
    <linearGradient id="ivory" x1=".35" x2=".57" y1="0" y2="1">
      <stop stop-color="white"/><stop offset="1" stop-color="#efeeeb"/>
    </linearGradient>
    <linearGradient id="gunmetal" x1=".15" x2=".7" y1="0" y2=".95">
      <stop stop-color="#48484c"/><stop offset=".47" stop-color="#313136"/><stop offset=".87" stop-color="#27272a"/><stop offset="1" stop-color="#212124"/>
    </linearGradient>
    <linearGradient id="black-edge" x2="0" y2="1">
      <stop stop-color="#838387"/><stop offset=".07" stop-color="#5a5a5e"/><stop offset=".72" stop-color="#2b2b30"/><stop offset="1" stop-color="#17171a"/>
    </linearGradient>
    <linearGradient id="chrome" x2="0" y2="1">
      <stop stop-color="#393939"/><stop offset=".1" stop-color="#c6c6c6"/><stop offset=".2" stop-color="#fff"/><stop offset=".31" stop-color="#88888b"/>
      <stop offset=".45" stop-color="#e3e3df"/><stop offset=".7" stop-color="#535353"/><stop offset=".84" stop-color="#181819"/><stop offset=".94" stop-color="#939393"/><stop offset="1" stop-color="#414145"/>
    </linearGradient>
    <linearGradient id="relief" x2="0" y2="1">
      <stop stop-color="white" stop-opacity=".3"/><stop offset=".44" stop-color="white" stop-opacity="0"/>
      <stop offset=".94" stop-color="#1f192b" stop-opacity=".12"/><stop offset="1" stop-color="#1f192b" stop-opacity=".25"/>
    </linearGradient>
    <linearGradient id="recess" x2="0" y2="1">
      <stop stop-color="#151517"/><stop offset=".22" stop-color="#0d0d10"/><stop offset=".96" stop-color="#515154"/><stop offset="1" stop-color="#727274"/>
    </linearGradient>
    <linearGradient id="grip-shading" x2="0" y2="1">
      <stop stop-color="#000" stop-opacity=".44"/><stop offset=".15" stop-color="white" stop-opacity=".09"/>
      <stop offset=".29" stop-color="white" stop-opacity=".34"/><stop offset=".42" stop-color="white" stop-opacity=".04"/>
      <stop offset=".65" stop-color="#000" stop-opacity=".1"/><stop offset=".92" stop-color="#000" stop-opacity=".5"/><stop offset="1" stop-color="#000" stop-opacity=".3"/>
    </linearGradient>
    <radialGradient id="lit-led" cx=".36" cy=".25" r=".74">
      <stop stop-color="#f1ffe2"/><stop offset=".36" stop-color="#87ffbd"/><stop offset=".78" stop-color="#34ed8b"/><stop offset="1" stop-color="#21b555"/>
    </radialGradient>
    <radialGradient id="paper" cy=".65" r=".8">
      <stop stop-color="#fff8d6"/><stop offset=".6" stop-color="#ffe6ae"/><stop offset=".9" stop-color="#fcca7b"/><stop offset="1" stop-color="#b37633"/>
    </radialGradient>
    <linearGradient id="glass" x2="0" y2="1">
      <stop stop-color="#542908" stop-opacity=".55"/><stop offset=".05" stop-color="#7d470d" stop-opacity=".16"/>
      <stop offset=".12" stop-color="#ffcd94" stop-opacity="0"/><stop offset=".88" stop-color="#ffcd94" stop-opacity="0"/>
      <stop offset="1" stop-color="#874900" stop-opacity=".33"/>
    </linearGradient>
    <linearGradient id="screw-metal" x2="0" y2="1">
      <stop stop-color="#bcbcb8"/><stop offset=".45" stop-color="#686869"/><stop offset="1" stop-color="#313134"/>
    </linearGradient>
    <radialGradient id="ridge" cx=".36" cy=".07" r=".93">
      <stop stop-color="#757576"/><stop offset=".53" stop-color="#363639"/><stop offset=".88" stop-color="#1b1b20"/><stop offset="1" stop-color="#09090b"/>
    </radialGradient>
    <linearGradient id="knob" x2=".38" y2="1">
      <stop stop-color="#626265"/><stop offset=".2" stop-color="#424246"/><stop offset=".66" stop-color="#28282b"/><stop offset="1" stop-color="#18181a"/>
    </linearGradient>
    <pattern id="brushed" width="4" height="4" patternUnits="userSpaceOnUse">
      <path d="M0 .3h4M0 2.1h4" stroke="white" opacity=".06" stroke-width=".4"/>
      <path d="M0 1.2h4M0 3.3h4" stroke="black" opacity=".054" stroke-width=".6"/>
    </pattern>
    <filter id="case-shadow" x="-.75" y="-.6" width="2.5" height="2.5" color-interpolation-filters="sRGB">
      <feDropShadow dx=".5" dy="3" stdDeviation="2" flood-color="#211e2c" flood-opacity=".19"/>
      <feDropShadow dx="3" dy="11" stdDeviation="9" flood-color="#1d172b" flood-opacity=".14"/>
      <feDropShadow dx="10" dy="19" stdDeviation="19" flood-color="#29223a" flood-opacity=".09"/>
    </filter>
    <filter id="edge-shadow" x="-.5" y="-.5" width="2" height="2" color-interpolation-filters="sRGB">
      <feDropShadow dx=".5" dy="2" stdDeviation="1.5" flood-color="#111019" flood-opacity=".3"/>
      <feDropShadow dx="2" dy="6" stdDeviation="5" flood-color="#111019" flood-opacity=".16"/>
    </filter>
    <filter id="wire-shadow" x="-.45" y="-.6" width="2" height="2.6">
      <feDropShadow dx="1" dy="2" stdDeviation="1" flood-color="#130a22" flood-opacity=".21"/>
      <feDropShadow dx="4" dy="9" stdDeviation="4" flood-color="#130a22" flood-opacity=".21"/>
    </filter>
    <filter id="bloom" x="-1.5" y="-1.5" width="4" height="4"><feGaussianBlur stdDeviation="3.5"/></filter>
    <filter id="soft" x="-.1" y="-.1" width="1.2" height="1.3"><feGaussianBlur stdDeviation=".8"/></filter>
    <g id="screw">
      <circle r="6.1" cy=".6" fill="#ffffff" opacity=".25"/><circle r="6.1" fill="#111114"/>
      <circle r="5" fill="url(#screw-metal)"/>
      <path d="M-3.2 0h6.4M0-3.2v6.4" stroke="#eee" stroke-width="2" transform="translate(0 .55)" opacity=".23"/>
      <path d="M-3.2 0h6.4M0-3.2v6.4" stroke="#141417" stroke-width="2"/>
    </g>
    <g id="jack">
      <rect x="-3" y="-17" width="9" height="34" rx="1.8" fill="url(#chrome)"/>
      <rect x="5" y="-14" width="5" height="28" fill="url(#chrome)"/>
      <rect x="9" y="-15" width="19" height="30" rx="4" fill="#202023"/>
      <rect x="9" y="-15" width="19" height="30" rx="4" fill="url(#grip-shading)"/>
      <rect x="13" y="-15" width="4" height="30" fill="currentColor"/>
      <rect x="13" y="-15" width="4" height="30" fill="url(#grip-shading)"/>
      <path d="M19-14v28m3-28v28m3-28v28" stroke="black" opacity=".6"/>
      <path d="M28-10h7l4 3V7l-4 3h-7Z" fill="currentColor"/>
      <path d="M28-10h7l4 3V7l-4 3h-7Z" fill="url(#grip-shading)"/>
      <path d="M31-10v20m3-20v20" stroke="black" opacity=".24" stroke-width="1.8"/>
    </g>
  </defs>`;


function led(x, y, size = 4.8) {
  return `<g transform="translate(${x} ${y})">
    <circle r="${size+2.2}" cy=".6" fill="#ffffff" opacity=".25"/>
    <circle r="${size+2.2}" fill="#0f1011"/><circle r="${size}" fill="#545451"/>
    <g class="lamp"><circle r="${size}" fill="url(#lit-led)"/>
      <circle r="${size+1}" fill="#56ff88" filter="url(#bloom)" opacity=".48"/>
    </g></g>`;
}
function modulePlate({id, x, y, symbol, label}) {
  return `<g id="unit-${id}" transform="translate(${x} ${y})" text-anchor="middle">
    <rect x="0" y="6" width="118" height="147" rx="21" fill="#a5a4a4" filter="url(#case-shadow)"/>
    <rect y="2" width="118" height="148" rx="21" fill="url(#shell)" stroke="#b3b2b2"/>
    <rect width="118" height="146" rx="21" fill="url(#ivory)" stroke="#d0cfce" stroke-width="1.3"/>
    <rect x="2" y="2" width="114" height="142" rx="19" stroke="white" stroke-width="2" fill="none"/>
    <rect width="118" height="146" rx="21" fill="url(#brushed)"/>
    <rect x="14" y="13" width="90" height="93" rx="13" fill="#a09fa0"/>
    <rect x="14.8" y="14.3" width="88.4" height="91" rx="12" fill="#565552"/>
    <g class="cap">
      <rect x="16.8" y="13" width="84.4" height="89" rx="10" fill="#a5a5a4" filter="url(#edge-shadow)"/>
      <rect x="16.8" y="11" width="84.4" height="89" rx="10" fill="url(#shell)"/>
      <rect x="17.5" y="10" width="83" height="86" rx="10" fill="url(#ivory)" stroke="#e2e1de"/>
      <rect x="18.8" y="11" width="80.4" height="83.5" rx="9" fill="none" stroke="white" stroke-width="2"/>
      <g transform="translate(59 53)" fill="none" color="#28282a" stroke="currentColor" stroke-linecap="round" stroke-linejoin="round" stroke-width="3.8">${symbol}</g>
    </g>
    ${led(label === 'MIC' ? 33 : label === 'MUSIC' ? 25 : 20,125,4)}
    <text x="67" y="130" fill="#3b3b3e" font-size="13" font-weight="700" letter-spacing="1.4">${label}</text>
  </g>`;
}

// The three cables and their ends share a colour. Dark backs, highlights and
// separate drop shadows make the patching readable against the dotted canvas.
function wire({id, cable}, y1, y2) {
  const right = id === 'phones';
  const x = right ? 507 : 128, end = right ? 624 : 245;
  const d = `M${x+29} ${y1}C${x+80} ${y1} ${end-80} ${y2} ${end-29} ${y2}`;
  const color = {violet:'#8057ff',orange:'#ff7829',teal:'#16b69b'}[cable];
  const shade = {violet:'#4623b9',orange:'#b8430b',teal:'#067869'}[cable];
  return `<g id="wire-${id}" color="${color}" class="cable">
    <g fill="none" stroke-linecap="round" filter="url(#wire-shadow)">
      <path d="${d}" stroke="${shade}" stroke-width="13.4"/>
      <path d="${d}" stroke="currentColor" stroke-width="11.4" transform="translate(-.55 -1.15)"/>
      <path d="${d}" stroke="#fff" opacity=".29" stroke-width="3" transform="translate(-1.2 -3.3)" filter="url(#soft)"/>
    </g>
    <use href="#jack" transform="translate(${x} ${y1}) scale(.76 .92)"/>
    <use href="#jack" transform="translate(${end} ${y2}) scale(-.76 .92)"/>
  </g>`;
}
const repeat = (length, render) => Array.from({length}, (_, i) => render(i)).join('');
const point = (deg, r) => {
  const angle = deg * Math.PI / 180;
  return [Math.round(Math.sin(angle)*r*100)/100, Math.round(-Math.cos(angle)*r*100)/100];
};
function scale(r, start, end) {
  return `M${point(start, r)}A${r} ${r} 0 0 1 ${point(end, r)}`;
}
function meter() {
  const marks = ['−60','−45','−30','−20','−10','−6','−3','0'];
  return `<g transform="translate(131 173)">
    <rect x="-113" y="-124" width="226" height="126" rx="11" fill="url(#recess)"/>
    <rect x="-109" y="-119" width="218" height="117" rx="8" fill="#0f0e0f"/>
    <rect x="-106" y="-116" width="212" height="110" rx="5" fill="url(#paper)"/>
    <g stroke="#4a321a" fill="none">
      <path d="${scale(83,-54,21)}" stroke-width="1.7"/>
      <path d="${scale(84,21,54)}" stroke="#d44520" stroke-width="4.4"/>
      ${repeat(36, i => `<path d="M0-85v-${i%5===0 ? 11 : i>28 ? 5 : 6}" transform="rotate(${-54+i*108/35})" stroke="${i>=25?'#c83d18':'#352718'}" stroke-width="${i%5===0 ? 1.6 : .86}"/>`)}
      ${marks.map((mark,i) => {
        const a = -54 + i * 108/7;
        const [x,y] = point(a,103);
        return `<text x="${x}" y="${y+3.2}" text-anchor="middle" fill="${i>=5?'#b12b0f':'#443120'}" font-size="10" font-weight="600" stroke="none">${mark}</text>`;
      }).join('')}
    </g>
    <g text-anchor="middle" fill="#4d341e">
      <text y="-47" font-size="15" font-weight="700" letter-spacing="2">PEAK</text>
      <text y="-32" font-size="10" font-weight="600" letter-spacing="1">dBFS</text>
      <path d="M-81-23h44m74 0h44" stroke="#ab772d" opacity=".6"/>
    </g>
    <g id="peak-hand" transform="rotate(17)">
      <path d="M-1.8-13 0-107 2-13Z" transform="translate(2 2)" fill="#763407" filter="url(#soft)" opacity=".35"/>
      <path d="M-1.9-13-.6-107H.6L1.9-13Z" fill="#c22d15"/>
    </g>
    <path d="M-23-6a23 21 0 0 1 46 0" stroke="#3a2012" fill="url(#knob)"/>
    <path d="M-20-6a20 18 0 0 1 40 0" stroke="#fbe9af" opacity=".67" fill="none"/>
    <rect x="-106" y="-116" width="212" height="110" rx="5" fill="url(#glass)"/>
    <path d="M-106-51V-111q0-5 5-5H91Z" fill="white" opacity=".12"/>
  </g>`;
}


function levelBar(y, side) {
  return `<g transform="translate(27 ${y})">
    <text fill="#dededc" font-size="11" font-weight="600" y="9">${side}</text>
    <g transform="translate(16 0)">
      <rect x="-3" y="-2" width="195" height="14" rx="3" fill="#000" stroke="#606065" stroke-width=".8"/>
      <rect x="0" y="0" width="189" height="10" rx="1" fill="#29292b"/>
      <g id="led-${side}">
        <rect width="138" height="10" fill="#6dec9c"/><rect x="138" width="30" height="10" fill="#ffcb52"/>
        <rect x="168" width="21" height="10" fill="#ff6b4a"/>
      </g>
      <rect class="blank" x="${side==='L' ? 154 : 140}" width="${side==='L' ? 35 : 49}" height="10" fill="#353738"/>
      <path stroke="#121214" stroke-width="1.8" d="${repeat(26,i=>`M${i*7+6.5} 0v10`)}"/>
      <rect width="189" height="10" rx="1" fill="url(#relief)"/>
    </g>
  </g>`;
}
function rotary() {
  return `<g transform="translate(131 307)">
    <circle r="63" fill="url(#recess)"/>
    ` + repeat(31, i => `<path d="M0-68v-${i%5===0 ? 9 : 4}" stroke="${i%5===0 ? '#f1f1f1':'#b1b1b5'}" stroke-width="${i%5===0 ? 2.7 : 1.45}" transform="rotate(${-135+9*i})"/>`) + `
    <g class="knob-face">
      <circle cy="4" r="58" fill="#0e0e12" filter="url(#edge-shadow)"/>
      <circle r="57" fill="#161619" stroke="#131315" stroke-width="1.5"/>
      <circle r="56" fill="url(#ridge)" stroke="#69696c" stroke-width="1"/>
      <circle r="52.8" fill="none" stroke="#111114" stroke-width="6" stroke-dasharray="1 2.77"/>
      <circle r="49" fill="url(#black-edge)" stroke="#19191c"/>
      <circle r="45.5" fill="url(#knob)" stroke="#59595b" stroke-width=".8"/>
      <circle r="45.2" fill="url(#brushed)"/>
      <g id="knob-hand" transform="rotate(40)">
        <rect x="-3" y="-53" width="6" height="23" rx="2" fill="#151516"/>
        <rect x="-2" y="-53" width="4" height="22" rx="1.5" fill="#fff"/>
      </g>
    </g>
    <g fill="#eee" font-weight="600" font-size="15" text-anchor="middle">
      <text x="-41" y="69">−</text><text x="41" y="69">+</text>
      <text y="71" font-size="11.8" letter-spacing="1.8" id="knob-label">GAIN</text>
    </g>
  </g>`;
}
function main() {
  return `<g transform="translate(245 44)">
    <rect y="8" width="262" height="394" rx="24" fill="#1b1b1e" filter="url(#case-shadow)"/>
    <rect y="4" width="262" height="395" rx="24" fill="#111114"/>
    <rect width="262" height="395" rx="24" fill="url(#black-edge)" stroke="#29292d" stroke-width="1.5"/>
    <rect x="2.5" y="2" width="257" height="389" rx="21.5" fill="url(#gunmetal)" stroke="#48484b"/>
    <rect x="2.5" y="3" width="257" height="387" rx="21.5" fill="url(#brushed)"/>
    <use href="#screw" transform="translate(19 20) rotate(17)"/>
    <use href="#screw" transform="translate(243 20) rotate(-36)"/>
    <use href="#screw" transform="translate(19 374) rotate(-7)"/>
    <use href="#screw" transform="translate(243 374) rotate(43)"/>
    <g id="main-lamp">${led(73,27)}</g>
    <text x="144" y="33" fill="#f6f6f6" font-weight="600" font-size="15.5" letter-spacing="2.5" text-anchor="middle">MAIN MIX</text>
    ${meter()}
    ${levelBar(189,'L')}${levelBar(206,'R')}
    ${rotary()}
  </g>`;
}

export function mixer() {
  return `<figure class="rig" aria-label="Patch-I/O の配線をイメージした無音の操作デモ">
    <div class="surface">
      <svg class="machine" width="752" height="498" viewBox="0 0 752 498" font-family="Helvetica Neue,Arial,sans-serif" aria-hidden="true">
        ${defs}
        ${wire(variants[0],117,206)}
        ${wire(variants[1],377,284)}
        ${wire(variants[2],201,275)}
        ${variants.map(modulePlate).join('')}
        ${main()}
      </svg>
      ${variants.map(({id,name})=>`<button type="button" class="hit hit-${id} js-only" data-unit="${id}"
        aria-label="${name}の接続" aria-pressed="true" title="${name}の接続を切り替え"></button>`).join('')}
      <button type="button" class="hit meter-hit js-only" aria-label="メーターを一時停止"></button>
      <input class="hit dial-hit js-only" type="range" aria-label="デモのゲイン" min="0" max="100" value="65" title="ゲインを調整">
    </div>
  </figure>`;
}
