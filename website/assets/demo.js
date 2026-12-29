// Visual signal only. This script never opens an audio device.
(() => {
  const rig = document.querySelector('.rig');
  if (!rig) return;
  const units = {mic:true, music:true, phones:true};
  const dial = rig.querySelector('.dial-hit');
  const hand = rig.querySelector('#knob-hand');
  const label = rig.querySelector('#knob-label');
  const needle = rig.querySelector('#peak-hand');
  const bars = rig.querySelectorAll('.blank');
  const toggle = rig.querySelector('.meter-hit');
  const motion = matchMedia('(prefers-reduced-motion: reduce)');
  let paused = motion.matches, visible = true, timer, time = 0;
  function draw() {
    const vocals = units.mic ? .5 + .14 * Math.sin(time * 2.4) + .1 * Math.sin(time * 7) : 0;
    const beat = units.music ? .46 + .13 * Math.cos(time * 4.2) + .04 * Math.sin(time * 9.2) : 0;
    const level = Math.min(1, (vocals + beat) * dial.valueAsNumber / 95);
    needle.setAttribute('transform', 'rotate(' + (level * 108 - 54).toFixed(1) + ')');
    bars.forEach((bar, i) => {
      const lit = Math.min(27, Math.round(level * (27 - i * (2 + Math.cos(time * 6.7)))));
      bar.setAttribute('x', lit * 7);
      bar.setAttribute('width', (27 - lit) * 7);
    });
  }
  function animate() {
    clearInterval(timer);
    const action = paused ? 'メーターを再生' : 'メーターを一時停止';
    toggle.setAttribute('aria-label', action);
    toggle.title = action;
    rig.classList.toggle('paused', paused);
    if (!visible || document.hidden || paused) return;
    timer = setInterval(() => {time += .105; draw();},105);
  }
  rig.querySelectorAll('[data-unit]').forEach(button => {
    const id = button.dataset.unit;
    const panel = rig.querySelector('#unit-' + id);
    const wire = rig.querySelector('#wire-' + id);
    button.addEventListener('click', () => {
      units[id] = !units[id];
      button.setAttribute('aria-pressed', String(units[id]));
      panel.classList.toggle('unplugged', !units[id]);
      wire.classList.toggle('unplugged', !units[id]);
      draw();
    });
    button.addEventListener('pointerenter', () => panel.classList.add('hover'));
    button.addEventListener('pointerleave', () => panel.classList.remove('hover'));
  });

  function gain() {
    hand.setAttribute('transform', 'rotate(' + (dial.valueAsNumber * 2.7 - 135) + ')');
    label.textContent = dial.value + '%';
    draw();
  }
  dial.addEventListener('input', gain);
  dial.addEventListener('blur', () => {label.textContent = 'GAIN';});
  let drag;
  // Keep the range input for keyboard/assistive technology. Map a drag up or to
  // the right to clockwise rotation, without jumping to the pointer on press.
  dial.addEventListener('pointerdown', event => {
    if (event.button !== 0 || drag) return;
    event.preventDefault();
    dial.focus({preventScroll:true});
    dial.setPointerCapture(event.pointerId);
    drag = {id:event.pointerId, x:event.clientX, y:event.clientY, value:dial.valueAsNumber};
    gain();
  });
  dial.addEventListener('pointermove', event => {
    if (drag?.id !== event.pointerId) return;
    const dx = event.clientX - drag.x, dy = drag.y - event.clientY;
    dial.value = String(Math.round(drag.value + (dx + dy) / 1.65));
    gain();
  });
  dial.addEventListener('lostpointercapture', () => {drag = null;});
  dial.addEventListener('dblclick', () => {dial.value = '65'; gain();});
  toggle.addEventListener('click', () => {paused = !paused; animate();});
  motion.addEventListener('change', () => {paused = motion.matches; animate();});
  document.addEventListener('visibilitychange', animate);
  if ('IntersectionObserver' in window) {
    new IntersectionObserver(([entry]) => {
      visible = entry.isIntersecting;
      animate();
    }).observe(rig);
  }
  draw();
  animate();
})();
