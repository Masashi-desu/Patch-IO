'use strict';
const Skins = (() => {
  const tags = new Set('div section article header footer main aside strong small span p i b em code h1 h2 h3 hr br slot'.split(' '));
  const defaults = {
    app: '<slot name="sidebar"></slot>\n<slot name="toolbar"></slot>\n<slot name="canvas"></slot>\n<slot name="status"></slot>',
    node: '<slot name="header"></slot>\n<slot name="channels"></slot>\n<slot name="controls"></slot>'
  };
  const presets = {
    app: {
      default: {name:'スタンダード',html:'',css:''},
      /* graphite-preset */
      dusk: {name:'ナイト',html:'',css:
`.workspace {
  --paper: #20222d;
  --side: #1b1d27;
  --ground: #171923;
  --ink: #f0f1f9;
  --muted: #abb1c6;
  --line: #343746;
  --grid: #303340;
  --brand: #a695ff;
  --primary: #7155db;
  --tint: #332e4f;
  --hover: #2c2f3f;
  --node-bg: #262936;
  --node-line: #393c4d;
  --node-rail: #45495a;
  color-scheme: dark;
}`},
      paper: {name:'ペーパー',html:'',css:
`.workspace {
  --brand: #a4512b;
  --primary: #a4512b;
  --paper: #fffef9;
  --side: #f8f5ec;
  --ground: #f5f3ea;
  --ink: #3c342b;
  --muted: #817667;
  --line: #e1dcd0;
  --grid: #dad4c4;
  --tint: #f5e8d8;
  --hover: #f1ede4;
  --node-bg: #fffefa;
  --node-line: #dfd7c6;
  --node-rail: #eae5d7;
}`}
    },
    node: {
      default: {name:'スタンダード',html:'',css:''},
      /* needle-preset */
      rack: {name:'ラック',html:
`<div class="rail">
  <span>●</span> PATCH · SERIES 01 <span>●</span>
</div>
<slot name="header"></slot>
<div class="display"><slot name="channels"></slot></div>
<slot name="controls"></slot>`,
        css:`.panel {
  --surface: #262831;
  --text: #f7f6f1;
  --sub: #b5b9bf;
  --edge: #12141a;
  --rail: #3a3e43;
  --color: #fba84c;
  background: linear-gradient(#40434b, #20232b);
  border-radius: 7px;
  box-shadow: inset 0 2px #ffffff38, 0 5px 9px #15131c2b;
}
.rail {
  display: flex;
  justify-content: space-between;
  margin: -5px -7px 12px;
  font: 10px ui-monospace, monospace;
  letter-spacing: 2px;
  color: #b8bdc6;
}
.rail span { color: #171920; text-shadow: 0 1px #ffffff45; }
.display {
  margin: 14px 0;
  background: #17191e;
  border-radius: 3px;
  box-shadow: inset 0 2px 5px #0009, 0 1px #ffffff42;
}
.channels { padding: 9px 8px; margin: 0; }
.meter-fill { background: #ffb657; }
.badge { background: #17191e; color: #fba84c; }
.gain::-webkit-slider-thumb { border-radius: 3px; width: 10px; height: 20px; }`},
      silver: {name:'シルバー',html:
`<slot name="header"></slot>
<div class="glass">
  <div class="scale">−60　−30　−18　−6　0</div>
  <slot name="channels"></slot>
</div>
<slot name="controls"></slot>`,
        css:`.panel {
  --surface: #d9d9db;
  --text: #292928;
  --sub: #5b5650;
  --color: #b1602a;
  --rail: #b2aeaa;
  --edge: #b1b0ac;
  background: linear-gradient(165deg, #fff, #d7d7d5 75%, #eeeeeb);
  box-shadow: inset 0 1px #fff, 0 3px #b2afaa, 0 5px 9px #44382122;
  border-radius: 8px;
}
.glass {
  margin: 16px 0;
  background: linear-gradient(#efd8a9,#fff1d4);
  padding: 8px 10px;
  border: 2px solid #4a4036;
  box-shadow: inset 0 2px 5px #42230044;
  border-radius: 5px;
}
.scale { font: 9px ui-monospace,monospace; text-align: center; }
.channels { margin: 3px 0 0; }
.meter { --rail: #e5c995; }
.badge { background: #3b3937; color: #ffdfab; }`}
    }
  };
  function sheet(id) {
    const el = document.getElementById(id);
    if (el.tagName === 'STYLE') return el.textContent;
    return Array.from(el.sheet.cssRules, rule => rule.cssText).join('\n');
  }
  const base = {app: sheet('base'), node: sheet('strip')};
  function build(type, skin, parts) {
    const css = skin?.css || '';
    if (/@import|@namespace|@font-face|url\s*\(|image-set\s*\(|\\/i.test(css.replace(/\/\*[\s\S]*?\*\//g,'')))
      throw Error('外部参照や CSS エスケープは使用できません');
    const template = document.createElement('template');
    template.innerHTML = skin?.html?.trim() || defaults[type];
    const seen = new Set();
    let count = 0;
    function copy(input,output,depth) {
      if (depth > 16) throw Error('HTML の入れ子は 16 階層までです');
      for (const child of input.childNodes) {
        if (++count > 512) throw Error('HTML の要素数が多すぎます');
        if (child.nodeType === Node.TEXT_NODE) {output.append(child.data); continue;}
        if (child.nodeType === Node.COMMENT_NODE) continue;
        const tag = child.localName;
        if (!tags.has(tag) || child.namespaceURI !== 'http://www.w3.org/1999/xhtml')
          throw Error('使用できない要素です <' + tag + '>');
        for (const attr of child.attributes) {
          if (attr.name !== 'class' && !(tag === 'slot' && attr.name === 'name'))
            throw Error('使用できない属性です ' + attr.name);
        }
        if (tag === 'slot') {
          const key = child.getAttribute('name');
          if (!Object.hasOwn(parts,key) || seen.has(key)) throw Error('不明または重複するスロットです ' + key);
          seen.add(key);
          output.append(parts[key]);
          continue;
        }
        const node = document.createElement(tag);
        if (child.className) node.className = child.className;
        copy(child,node,depth+1);
        output.append(node);
      }
    }
    const panel = document.createElement('div');
    panel.className = type === 'app' ? 'workspace' : 'panel';
    copy(template.content,panel,0);
    for (const name of Object.keys(parts)) if (!seen.has(name)) throw Error('必須のスロットがありません ' + name);
    const style = document.createElement('style');
    style.textContent = '@layer patchDefaults {\n' + base[type] + '\n}\n' + css;
    return [style,panel];
  }
  function mount(host,type,skin,parts) {
    const shadow = host.shadowRoot || host.attachShadow({mode:'open'});
    try {
      shadow.replaceChildren(...build(type,skin,parts));
      return '';
    } catch (error) {
      shadow.replaceChildren(...build(type,{},parts));
      return error.message;
    }
  }
  function verify(type,skin) {
    const parts = {};
    for (const match of defaults[type].matchAll(/name="(\w+)"/g)) parts[match[1]] = document.createElement('div');
    build(type,skin,parts);
  }
  return {mount,verify,presets,defaults};
})();
