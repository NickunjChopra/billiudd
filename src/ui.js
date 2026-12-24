import './style.css';
import { STICK } from './stick.js';

const svg = (body, vb = '0 0 24 24') => `<svg viewBox="${vb}" aria-hidden="true" focusable="false">${body}</svg>`;
const line = (d, w = 3) => `<path d="${d}" fill="none" stroke="currentColor" stroke-width="${w}" stroke-linecap="round" stroke-linejoin="round"/>`;
const solid = (d) => `<path d="${d}" fill="currentColor" stroke="currentColor" stroke-width="2.5" stroke-linejoin="round"/>`;
const speaker = solid('M4 9.5h3.5L12 6v12l-4.500-3.5H4z');
const I = {
  fish: svg('<path d="M2.500 6.500 8 10c2-3 4-4 7-4 4.500 0 7 4 7 6s-2.500 6-7 6c-3 0-5-1-7-4l-5.500 3.500c1-3 1-8 0-11z" fill="#ffb02e" stroke="#4a2f2a" stroke-width="2" stroke-linejoin="round"/><circle cx="17" cy="10.500" r="1.500" fill="#4a2f2a"/>'),
  paw: svg('<g fill="currentColor"><ellipse cx="12" cy="16.500" rx="6" ry="4.800"/><circle cx="4.500" cy="11" r="2.500"/><circle cx="9" cy="6" r="2.700"/><circle cx="15" cy="6" r="2.700"/><circle cx="19.500" cy="11" r="2.500"/></g>'),
  pause: svg(line('M8.500 6v12M15.500 6v12', 4.5)),
  play: svg(solid('M8 5.500v13L18.500 12z')),
  full: svg(line('M9 4.500H4.500V9M15 4.500h4.500V9M9 19.500H4.500V15M15 19.500h4.500V15')),
  fullOff: svg(line('M4.500 9H9V4.500M19.500 9H15V4.500M4.500 15H9v4.500M19.500 15H15v4.500')),
  tilt: svg('<rect x="8" y="4" width="8.500" height="16" rx="2" transform="rotate(18 12 12)" fill="none" stroke="currentColor" stroke-width="2.500"/>' + line('M3 9q-1.500 4 1 7.500M21 15q1.500-4-1-7.500', 2.3)),
  soundOn: svg(speaker + line('M15.500 9q2.500 3 0 6M18.500 6.500q5 5.500 0 11', 2.5)),
  soundOff: svg(speaker + line('M15.500 9.500l5 5M20.500 9.500l-5 5', 2.5)),
  left: svg(line('M14.500 5.500 8 12l6.500 6.500', 4)),
  right: svg(line('M9.500 5.500 16 12l-6.500 6.500', 4)),
  trophy: svg(solid('M7 4h10v5.500a5 5 0 0 1-10 0z') + line('M7 6H4q0 5 4 5M17 6h3q0 5-4 5M12 15v4M8 20h8', 2.3)),
  home: svg(solid('M5 11.500 12 5.500l7 6V20h-4.500v-5h-5v5H5z') + line('M3 11.500 12 4l9 7.500', 2.5)),
  ear: svg('<path d="M4 30Q4 8 9 3q8 4 15 17zM60 30q0-22-5-27-8 4-15 17z" fill="#ffb02e" stroke="#4a2f2a" stroke-width="4.500" stroke-linejoin="round"/><path d="M9 23q0-9 2-13 5 4 8 10zM55 23q0-9-2-13-5 4-8 10z" fill="#ff8f86"/>', '0 0 64 32'),
};

const TAIL = 'M10 44C40 52 66 30 96 32S142 46 154 30C162 18 152 6 141 12';

const fmt = (n) => Math.round(n || 0).toLocaleString('en-US');
const clock = (s) => `${Math.floor(s / 60)}:${String(Math.floor(s % 60)).padStart(2, '0')}`;

export function createUI(root, { cats, initialCat, onStart, onSelect, onPause, onResume, onLand, onHome, onMute, getMuted, onSteer, onFullscreen }) {
  const coarse = matchMedia('(pointer: coarse)').matches;
  const logo = [...'Billi Udd'].map((c, i) => c === ' ' ? '<i class="gap"></i>'
    : `<span style="--i:${i};--a:${i - 4}">${i ? '' : I.ear}<b>${c}</b></span>`).join('');
  const btn = (act, label, html, cls = '') => `<button type="button" data-act="${act}" class="btn ${cls}" aria-label="${label}">${html}</button>`;

  root.innerHTML = `
  <section class="screen menu">
    <header>
      <h1 class="logo" aria-label="Billi Udd">${logo}</h1>
      <p class="hindi" lang="hi">बिल्ली उड़</p>
    </header>
    <div class="dock">
      <div class="picker">
        ${btn('prev', 'Previous cat', I.left, 'round')}
        <div class="card" aria-live="polite"><h2></h2><p></p><div class="dots">${cats.map(() => '<i></i>').join('')}</div></div>
        ${btn('next', 'Next cat', I.right, 'round')}
      </div>
      ${btn('start', 'Fly', `${I.paw}<span>FLY</span>`, 'primary fly')}
      <div class="meta">
        <div class="chip best">${I.trophy}<span>Best <b data-k="best">0</b></span></div>
        ${coarse ? btn('steer', 'Change steering', '', 'steer') : '<div class="chip controls">Mouse or WASD to steer</div>'}
      </div>
    </div>
  </section>

  <section class="screen play">
    <div class="topleft">
      <div class="score outlined">0</div>
      <div class="chip fishes">${I.fish}<b>0</b></div>
    </div>
    <div class="combo" hidden><span>Combo <b>x2</b></span><i><em></em></i></div>
    <div class="topright">
      ${btn('mute', 'Mute sound', '', 'round mute')}
      ${btn('pause', 'Pause', I.pause, 'round')}
      ${document.fullscreenEnabled ? btn('full', 'Full screen', I.full, 'round full') : ''}
    </div>
    <div class="speed">
      <svg viewBox="0 0 166 56" aria-hidden="true">
        <path class="edge" d="${TAIL}"/><path class="bed" d="${TAIL}"/><path class="fill" d="${TAIL}" pathLength="100"/>
      </svg>
      <div><span><b class="kmh">0</b> km/h</span><span class="alt"><b>0</b> m up</span></div>
    </div>
  </section>

  <section class="screen pause" role="dialog" aria-label="Paused">
    <div class="panel">
      <h2>Cat nap</h2>
      ${btn('resume', 'Resume', `${I.play}<span>Resume</span>`, 'primary')}
      ${btn('land', 'Land and see score', `${I.trophy}<span>Land and see score</span>`)}
      <div class="row">
        ${btn('home', 'Home', `${I.home}<span>Home</span>`)}
        ${btn('mute', 'Mute sound', '', 'mute labelled')}
      </div>
      ${coarse ? btn('steer', 'Change steering', '', 'steer') : ''}
    </div>
  </section>

  <section class="screen summary" role="dialog" aria-label="Flight summary">
    <div class="confetti" aria-hidden="true"></div>
    <div class="panel">
      <div class="head">
        <h2>Soft landing!</h2>
        <div class="total">0</div>
        <div class="record"></div>
      </div>
      <dl></dl>
      <div class="actions">
        ${btn('again', 'Fly again', `${I.paw}<span>Fly again</span>`, 'primary')}
        ${btn('home', 'Change cat', '<span>Change cat</span>')}
      </div>
    </div>
  </section>

  <div class="banner" aria-live="polite"><b class="outlined"></b><span></span></div>
  <div class="popups"></div>
  <div class="hint" hidden></div>
  <div class="stick" hidden><i></i></div>`;

  const $ = (s) => root.querySelector(s);
  const el = {
    best: $('[data-k=best]'), name: $('.card h2'), blurb: $('.card p'), card: $('.card'), dots: [...root.querySelectorAll('.dots i')],
    score: $('.score'), fish: $('.fishes b'), combo: $('.combo'), comboN: $('.combo b'), comboBar: $('.combo em'),
    speed: $('.speed'), tail: $('.speed .fill'), kmh: $('.kmh'), alt: $('.alt b'),
    banner: $('.banner'), popups: $('.popups'), hint: $('.hint'), stick: $('.stick'), knob: $('.stick i'),
    total: $('.total'), record: $('.record'), stats: $('.summary dl'), confetti: $('.confetti'),
  };

  let screen = '';
  let sel = Math.max(0, cats.findIndex((c) => c.id === initialCat));

  function renderCat() {
    const c = cats[sel];
    el.name.textContent = c.name;
    el.blurb.textContent = c.blurb;
    el.card.style.setProperty('--cat', c.color);
    el.dots.forEach((d, i) => d.classList.toggle('on', i === sel));
  }
  function pick(step) {
    sel = (sel + step + cats.length) % cats.length;
    renderCat();
    onSelect?.(cats[sel].id);
  }
  function renderMute() {
    const m = !!getMuted?.();
    for (const b of root.querySelectorAll('.mute')) {
      b.innerHTML = (m ? I.soundOff : I.soundOn) + (b.classList.contains('labelled') ? `<span>${m ? 'Sound off' : 'Sound on'}</span>` : '');
      b.setAttribute('aria-label', m ? 'Unmute sound' : 'Mute sound');
    }
  }

  const acts = {
    prev: () => pick(-1),
    next: () => pick(1),
    start: () => onStart?.(cats[sel].id),
    again: () => onStart?.(cats[sel].id),
    pause: () => onPause?.(),
    resume: () => onResume?.(),
    land: () => onLand?.(),
    home: () => onHome?.(),
    steer: () => onSteer?.(),
    full: () => onFullscreen?.(),
    mute: () => { onMute?.(!getMuted?.()); renderMute(); },
  };
  root.addEventListener('click', (e) => {
    const b = e.target.closest('button[data-act]');
    if (!b) return;
    if (e.detail) b.blur(); // pointer clicks must not leave focus for the game keys to re-trigger
    acts[b.dataset.act]();
  });

  addEventListener('keydown', (e) => {
    if (screen !== 'menu' || e.ctrlKey || e.metaKey || e.altKey) return;
    if (e.code === 'KeyA' || e.code === 'KeyD') { e.preventDefault(); pick(e.code === 'KeyA' ? -1 : 1); }
    else if (e.key === 'Enter' && !e.repeat && !e.target.closest?.('button')) { e.preventDefault(); acts.start(); }
  });
  let swipe = null;
  addEventListener('pointerdown', (e) => { swipe = screen === 'menu' && !e.target.closest?.('button') ? [e.clientX, e.clientY] : null; });
  addEventListener('pointercancel', () => { swipe = null; });
  addEventListener('pointerup', (e) => {
    if (!swipe || screen !== 'menu') return;
    const dx = e.clientX - swipe[0], dy = e.clientY - swipe[1];
    swipe = null;
    if (Math.abs(dx) > 40 && Math.abs(dx) > Math.abs(dy) * 1.3) pick(dx < 0 ? 1 : -1);
  });
  addEventListener('contextmenu', (e) => e.preventDefault());

  const last = {};
  const changed = (k, v) => last[k] !== v && ((last[k] = v), true);
  let hintText = null;
  let bannerTimer = 0;

  renderCat();
  renderMute();

  return {
    show(name) {
      screen = name;
      root.dataset.screen = name;
      document.activeElement?.blur?.();
      renderMute();
      if (name === 'menu' || name === 'summary') {
        el.popups.textContent = '';
        el.banner.classList.remove('on');
      }
    },
    select(id) {
      const i = cats.findIndex((c) => c.id === id);
      if (i >= 0) { sel = i; renderCat(); }
    },
    // tilting: which steering is on; note: replaces the label for a moment
    setSteer(tilting, note) {
      for (const b of root.querySelectorAll('.steer')) b.innerHTML = `${I.tilt}<span>${note ?? `Steering: ${tilting ? 'Tilt' : 'Touch'}`}</span>`;
    },
    setFullscreen(on) {
      const b = $('.full');
      if (b) { b.innerHTML = on ? I.fullOff : I.full; b.setAttribute('aria-label', on ? 'Exit full screen' : 'Full screen'); }
    },
    setBest(n) { el.best.textContent = fmt(n); },
    hud({ score, fish, speedKmh, altitude, combo, comboT, boost01 }) {
      if (changed('score', Math.floor(score))) {
        const s = fmt(last.score);
        el.score.textContent = s;
        el.score.classList.toggle('long', s.length > 7);
      }
      if (changed('fish', fish)) el.fish.textContent = fmt(fish);
      if (changed('combo', combo)) {
        el.combo.hidden = !(combo > 1);
        el.comboN.textContent = `x${combo}`;
      }
      if (combo > 1 && changed('comboT', Math.round(Math.max(0, Math.min(1, comboT)) * 100))) el.comboBar.style.transform = `scaleX(${last.comboT / 100})`;
      if (changed('kmh', Math.round(speedKmh))) el.kmh.textContent = last.kmh;
      // flight speed runs 38..170 m/s = 137..612 km/h
      if (changed('tail', Math.round(Math.max(6, Math.min(100, (speedKmh - 137) / 4.75))))) el.tail.style.strokeDasharray = `${last.tail} 200`;
      if (changed('alt', Math.max(0, Math.round(altitude)))) el.alt.textContent = fmt(last.alt);
      if (changed('boost', boost01 > 0.15)) el.speed.classList.toggle('boost', last.boost);
    },
    popup(text, sub) {
      const p = document.createElement('div');
      p.innerHTML = '<b class="outlined"></b><span></span>';
      p.firstChild.textContent = text;
      p.lastChild.textContent = sub ?? '';
      el.popups.append(p);
      while (el.popups.children.length > 3) el.popups.firstChild.remove();
      setTimeout(() => p.remove(), 1400);
    },
    banner(title, sub) {
      el.banner.firstChild.textContent = title;
      el.banner.lastChild.textContent = sub ?? '';
      el.banner.classList.remove('on');
      void el.banner.offsetWidth;
      el.banner.classList.add('on');
      clearTimeout(bannerTimer);
      bannerTimer = setTimeout(() => el.banner.classList.remove('on'), 3600);
    },
    hint(text) {
      if (text === hintText) return;
      hintText = text;
      el.hint.hidden = !text;
      el.hint.textContent = text ?? '';
    },
    stick(x0, y0, x, y) {
      const r = Math.min(innerWidth, innerHeight) * STICK.REACH;
      const k = Math.min(1, r / (Math.hypot(x - x0, y - y0) || 1));
      el.stick.hidden = false;
      el.stick.style.width = el.stick.style.height = `${r * 2}px`;
      el.stick.style.transform = `translate(${x0 - r}px, ${y0 - r}px)`;
      el.knob.style.transform = `translate(${(x - x0) * k}px, ${(y - y0) * k}px)`;
    },
    stickHide() { el.stick.hidden = true; },
    summary({ score, best, isBest, fish, rings, distanceKm, seconds, maxCombo, topKmh }) {
      el.total.textContent = fmt(score);
      el.record.innerHTML = `${I.trophy}<span>${isBest ? 'New best!' : `Best ${fmt(best)}`}</span>`;
      el.record.classList.toggle('new', !!isBest);
      el.stats.innerHTML = [
        ['Fish', fmt(fish)], ['Rings', fmt(rings)], ['Distance', `${(distanceKm || 0).toFixed(1)} km`],
        ['Air time', clock(seconds || 0)], ['Best combo', `x${maxCombo || 1}`], ['Top speed', `${fmt(topKmh)} km/h`],
      ].map(([k, v]) => `<div><dt>${k}</dt><dd>${v}</dd></div>`).join('');
      const colors = ['#ffb02e', '#ff6f61', '#6fcf97', '#6ec6ff', '#fff6e6'];
      el.confetti.innerHTML = isBest ? Array.from({ length: 36 }, (_, i) =>
        `<i style="left:${(i * 37) % 100}%;background:${colors[i % 5]};animation-delay:${((i * 53) % 100) / 40}s;--x:${((i * 29) % 60) - 30}px"></i>`).join('') : '';
    },
  };
}
