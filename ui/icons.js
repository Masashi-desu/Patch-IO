'use strict';
const Icons = (() => {
  const paths = {
    plus:'M5 12h14M12 5v14',minus:'M5 12h14',close:'M6 6l12 12M18 6 6 18',
    check:'m4 12 5 5L20 6',chevron:'m6 9 6 6 6-6',arrow:'M5 12h14m-6-6 6 6-6 6',
    more:'M5 12h.01M12 12h.01M19 12h.01',
    mic:'M9 6a3 3 0 0 1 6 0v6a3 3 0 0 1-6 0ZM5 10v2a7 7 0 0 0 14 0v-2M12 19v3m-4 0h8',
    system:'M4 4h16q2 0 2 2v10q0 2-2 2H4q-2 0-2-2V6q0-2 2-2ZM8 21h8m-4-3v3M6 11h2l1-3 3 6 2-6 2 3h2',
    speaker:'M7 2h10a2 2 0 0 1 2 2v16a2 2 0 0 1-2 2H7a2 2 0 0 1-2-2V4a2 2 0 0 1 2-2ZM12 11a4 4 0 1 0 0 8 4 4 0 1 0 0-8M12 6.5h.01',
    headphones:'M3 16v-4a9 9 0 0 1 18 0v4M3 17a3 3 0 0 0 3 3h2v-8H6a3 3 0 0 0-3 3ZM21 17a3 3 0 0 1-3 3h-2v-8h2a3 3 0 0 1 3 3Z',
    virtual:'M3 9h3l3 6 5-11 3 5h4M3 15h2m14 0h2M5 5l-2 4 2 4M19 5l2 4-2 4',
    loop:'M20.5 9A8.6 8.6 0 0 0 5 6.8L3.5 9M4 4l-.5 5 5-.5M3.5 15A8.6 8.6 0 0 0 19 17.2l1.5-2.2m-.5 5 .5-5-5 .5M12 9a3 3 0 1 0 0 6 3 3 0 1 0 0-6',
    meter:'M3 18a10 10 0 1 1 18 0ZM12 14l5-6M6 14h.1M8 9h.1M12 7h.1M18 14h.1',
    tone:'M2 12h2c3 0 2-7 5-7s3 14 6 14 2-7 5-7h2',
    wave:'M2 10v4m4-8v12M10 3v18m4-14v10m4-12v14m4-9v4',
    micLevel:'M4 9h3l5-4v14l-5-4H4zM16 9q3 3 0 6m3-9q6 6 0 12',
    mute:'M3 9h3l5-4v14l-5-4H3zM16 9l6 6m0-6-6 6',
    bus:'M5 3v8m0 5v5M12 3v3m0 5v10M19 3v11m0 5v2M3 11h4v5H3zM10 6h4v5h-4zM17 14h4v5h-4z',
    sliders:'M4 6h8m4 0h4M4 12h3m4 0h9M4 18h10m4 0h2M12 6a2 2 0 1 0 4 0 2 2 0 1 0-4 0M7 12a2 2 0 1 0 4 0 2 2 0 1 0-4 0M14 18a2 2 0 1 0 4 0 2 2 0 1 0-4 0',
    input:'M3 12h12m-5-5 5 5-5 5M14 3h5a2 2 0 0 1 2 2v14a2 2 0 0 1-2 2h-5',
    output:'M10 3H5a2 2 0 0 0-2 2v14a2 2 0 0 0 2 2h5m-1-9h12m-5-5 5 5-5 5',
    app:'M5 3h14a2 2 0 0 1 2 2v14a2 2 0 0 1-2 2H5a2 2 0 0 1-2-2V5a2 2 0 0 1 2-2ZM3 8h18M7 5.5h.01m2.5 0h.01M10 12l5 2.5-5 2.5Z',
    palette:'M12 3a9 9 0 1 0 0 18c1.5 0 2.5-1.5 1.5-3s0-3 2-3H18a4 4 0 0 0 4-4c0-4.6-4-8-10-8ZM7 12h.2m1.8-4h.2M13 7h.2m3.8 3h.2',
    terminal:'M5 4h14q3 0 3 3v10q0 3-3 3H5q-3 0-3-3V7q0-3 3-3ZM6 9l3 3-3 3m6 0h5',
    help:'M12 2.5a9.5 9.5 0 1 0 0 19 9.5 9.5 0 1 0 0-19M9 9a3 3 0 1 1 4.7 2.5Q12 12.5 12 14m0 3h.01',
    undo:'M9 5 3 11l6 6m-6-6h12a6 6 0 0 1 6 6v2',
    redo:'M15 5l6 6-6 6m6-6H9a6 6 0 0 0-6 6v2',
    list:'M9 5h12M9 12h12M9 19h12M3 5h1m-1 7h1m-1 7h1',
    play:'M6 4a1 1 0 0 1 1.5-.85l13 8a1 1 0 0 1 0 1.7l-13 8A1 1 0 0 1 6 20Z',
    stop:'M6 4h12q2 0 2 2v12q0 2-2 2H6q-2 0-2-2V6q0-2 2-2Z',
    fit:'M9 4H4v5m11-5h5v5M4 15v5h5m6 0h5v-5',
    route:'M3 5h4c5 0 5 14 10 14h4M3 19h4c5 0 5-14 10-14h4',
    pen:'M4 16 16 4a3 3 0 0 1 4 4L8 20l-5 1ZM14 6l4 4',
    copy:'M9 9h12v12H9zM5 15H3V3h12v2',
    trash:'M4 6h16M9 6V3h6v3M6 6l1 15h10l1-15m-8 4v7m4-7v7',
    refresh:'M3 7a9 9 0 0 1 17 3m-4-1 4 1 1-4M21 17a9 9 0 0 1-17-3m4 1-4-1-1 4',
    plug:'M8 3v5m8-5v5M6 8h12v4a6 6 0 0 1-12 0ZM12 18v4',
    code:'m8 6-6 6 6 6m8-12 6 6-6 6M14 3l-4 18'
  };
  const icon = (name, size = 18) => {
    const filled = ['play','stop'].includes(name);
    return '<svg aria-hidden="true" width="' + size + '" height="' + size + '" viewBox="0 0 24 24" fill="' +
      (filled ? 'currentColor' : 'none') + '" stroke="currentColor" stroke-width="' +
      (name === 'more' ? 3.5 : filled ? 0 : 1.8) + '" stroke-linecap="round" stroke-linejoin="round"><path d="' +
      (paths[name] || paths.wave) + '"/></svg>';
  };
  return { icon, fill(root) {
    root.querySelectorAll('[data-icon]').forEach(el => {el.innerHTML = icon(el.dataset.icon);});
  }};
})();
