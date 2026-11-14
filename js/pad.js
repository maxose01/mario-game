'use strict';
// The phone controller. Join a room, build and buy your kart, tap Ready, then race with
// drag (or tilt, or arrow-button) steering, a hold-to-drift button and an item button.
// It talks to the big screen through net.js; the big screen runs the actual race.
// Steering is sent the moment the finger moves (not on a timer), and shaped by the chosen
// steering feel so that a small movement is a small correction.

// Steering feel (controller settings). throw: how far the finger drags to full lock, in CSS
// pixels; tilt: degrees of tilt to full lock; expo: how gently the first part of the travel
// steers (see U.steerCurve). Direct is the wheel as it used to be: short and straight through.
const STEER_FEEL = {
  soft: { throw: 150, tilt: 36, expo: 0.6 },
  normal: { throw: 120, tilt: 30, expo: 0.4 },
  direct: { throw: 90, tilt: 26, expo: 0 },
};

const P = {
  link: null,
  id: null,
  slot: 0,
  name: '',
  config: Object.assign({}, DEFAULT_KART),
  owned: freeParts(),
  bank: 0,
  settings: null,
  tracks: [],
  leader: false,
  ready: false,
  phase: 'join',
  kind: 'character',
  // controls
  steer: 0,
  dragSteer: 0,
  tiltSteer: 0,
  held: { left: false, right: false, drift: false, brake: false, gas: false },
  itemCount: 0,
  back: false,
  opts: { steer: 'drag', feel: 'normal', autoGas: true, haptics: 'full' },
};
const $ = (id) => document.getElementById(id);
function el(tag, cls, text) {
  const e = document.createElement(tag);
  if (cls) e.className = cls;
  if (text !== undefined) e.textContent = text;
  return e;
}
const ordinal = (n) => n + (n === 1 ? 'st' : n === 2 ? 'nd' : n === 3 ? 'rd' : 'th');
const REPLACED = 'This controller was opened again somewhere else, which has your seat now. Tap Try again to race from here.';

function boot() {
  Clay.init();
  P.id = Store.get('claykart.pad.id', null);
  if (!P.id) {
    P.id = Math.random().toString(36).slice(2, 12);
    Store.set('claykart.pad.id', P.id);
  }
  const opts = Store.get('claykart.pad.opts', {});
  Object.assign(P.opts, opts);
  // older controllers saved an on/off vibration switch
  if (typeof P.opts.buzz === 'boolean') {
    if (!opts.haptics) P.opts.haptics = P.opts.buzz ? 'full' : 'off';
    delete P.opts.buzz;
  }
  if (!STEER_FEEL[P.opts.feel]) P.opts.feel = 'normal';
  Buzz.init(P.opts.haptics);
  const saved = Store.get('claykart.pad.profile', {});
  P.name = saved.name || '';
  if (saved.config) P.config = sanitizeKart(saved.config);
  const q = new URLSearchParams(location.search);
  $('code').value = (q.get('room') || saved.room || '').toUpperCase().slice(0, 4);
  $('name').value = P.name;
  if ($('code').value) $('name').focus();
  $('joinForm').addEventListener('submit', (e) => {
    e.preventDefault();
    join();
  });
  $('code').addEventListener('input', () => ($('code').value = $('code').value.toUpperCase().replace(/[^A-Z]/g, '')));
  $('overlayBtn').addEventListener('click', () => location.reload());
  buildLobby();
  buildRace();
  buildResults();
  // auto-join straight from the QR code if we already know this phone's name
  if (q.get('room') && P.name) join();
}

function show(v) {
  P.phase = v;
  for (const id of ['join', 'lobby', 'race', 'results']) $('v-' + id).hidden = id !== v;
  document.body.dataset.phase = v;
}
function overlay(text, retry) {
  $('overlay').hidden = !text;
  $('overlayText').textContent = text || '';
  $('overlayBtn').hidden = !retry;
}

// ---------- connection ----------
function join() {
  const code = $('code').value.trim().toUpperCase();
  P.name = $('name').value.trim().slice(0, 12) || 'Racer';
  if (code.length !== 4) {
    $('joinErr').textContent = 'The room code has 4 letters (it is on the big screen).';
    return;
  }
  Store.set('claykart.pad.profile', { name: P.name, config: P.config, room: code });
  overlay('Connecting to the big screen…');
  const online = new URLSearchParams(location.search).get('online') === '1';
  if (P.link) P.link.close();
  P.joinAt = performance.now();
  P.link = new PadLink(code, { id: P.id, name: P.name, config: P.config }, {
    onOpen: () => {
      P.retries = 0;
      P.joinAt = 0;
      P.lastPong = performance.now();
      overlay(null);
      $('joinErr').textContent = '';
      if (P.phase === 'join') show('lobby');
      wakeLock();
      flushLogs();
    },
    onMessage: (m) => onMessage(m),
    onClose: (reason) => {
      // dropped mid-party: quietly try to get back in (the big screen keeps our seat)
      if (reason === 'lost' && P.phase !== 'join' && (P.retries = (P.retries || 0) + 1) <= 20) {
        overlay('Reconnecting to the big screen…');
        setTimeout(join, 1500);
        return;
      }
      const msg = {
        'no-room': 'No game with that room code. Check the code on the big screen.',
        full: 'This race is full (four racers).',
        lost: 'Lost the connection to the big screen.',
        'no-server': 'Could not reach the big screen. Are you on the same Wi-Fi?',
        'no-peerjs': 'Could not load the online connector.',
        network: 'Network trouble. Check your connection.',
        replaced: REPLACED,
      }[reason] || 'Disconnected.';
      P.joinAt = 0;
      if (P.phase === 'join') {
        overlay(null);
        $('joinErr').textContent = msg;
      } else overlay(msg, true);
    },
    onHost: (present) => {
      if (present) P.resync = true;
      // (while the party server says the big screen is away, its silence is no reason to rebuild
      // the link: the server tells us when it is back)
      P.hostGone = !present;
      P.lastPong = performance.now();
      overlay(present ? null : 'The big screen went away. Waiting for it to come back…');
    },
  }, online);
  P.link.connect();
}
function send(m) {
  if (P.link) P.link.send(m);
}

function onMessage(m) {
  if (!m || typeof m !== 'object') return;
  switch (m.t) {
    case 'welcome':
      P.slot = m.slot;
      P.name = m.name;
      if (P.resync) {
        // the big screen reloaded: it only knows our first hello, so remind it
        P.resync = false;
        send({ t: 'cfg', config: P.config });
        if (P.ready) send({ t: 'ready', v: true });
      } else P.config = sanitizeKart(m.config);
      document.documentElement.style.setProperty('--slot', m.color);
      markSlot();
      renderLobby();
      break;
    case 'state':
      P.slot = m.slot;
      P.name = m.name;
      P.leader = m.leader;
      P.ready = m.ready;
      P.config = sanitizeKart(m.config);
      P.owned = m.owned || P.owned;
      P.bank = m.bank;
      P.settings = m.settings;
      P.tracks = m.tracks || [];
      P.players = m.players || [];
      document.documentElement.style.setProperty('--slot', m.color);
      markSlot();
      Store.set('claykart.pad.profile', { name: P.name, config: P.config, room: m.code || $('code').value });
      // joined while a race is already running? wait in the garage for the next one
      if (m.phase === 'race' && m.racing !== false) show('race');
      else if (m.phase === 'results' && P.haveResults) show('results');
      else show('lobby');
      setPaused(P.phase === 'race' && !!m.paused, m.pausedBy);
      renderLobby();
      if (m.phase === 'race' && m.racing === false) $('meStatus').textContent = 'A race is on: you join the next one!';
      renderLeadGate();
      break;
    case 'loading':
      // the big screen is building a course and readying its graphics, which holds it up for a
      // few seconds (longer on a slow screen): it says 'go' when it is done
      P.goAt = P.loadingAt = performance.now();
      break;
    case 'go':
      P.haveResults = false;
      // (the big screen is back from building the course: its answers to our pings count from now)
      P.loadingAt = 0;
      P.goAt = P.lastPong = performance.now();
      $('hLap').textContent = m.secs ? `${m.lapMode ? 'Lap' : 'Section'} 1/${m.secs}` : `Lap 1/${P.settings ? P.settings.laps : 3}`;
      show('race');
      $('sheet').hidden = true;
      setPaused(false);
      // full screen (if allowed without a tap now) and, once it is, turned on its side
      goFullscreen(true);
      break;
    case 'hud':
      renderHud(m);
      break;
    case 'hx':
      // jolts: [[name, strength], ...]
      if (Array.isArray(m.e)) for (const [name, s] of m.e) Buzz.play(name, s);
      break;
    case 'hr':
      Buzz.rumble(m.a, m.f, m.j);
      break;
    case 'fx':
      if (m.k === 'finallap') banner('FINAL LAP!');
      if (m.k === 'section') banner(`${m.lapMode ? 'Lap' : 'Section'} ${m.n}` + (m.name ? '\n' + m.name : ''), 2);
      if (m.k === 'finalsection') banner((m.lapMode ? 'FINAL LAP!' : 'FINAL SECTION!') + (m.name ? '\n' + m.name : ''), 2.2);
      if (m.k === 'key') banner('🔑 Find the gate!');
      if (m.k === 'gate') banner('Secret route!');
      break;
    case 'bought':
      if (m.err) toast(m.err);
      break;
    case 'wait':
      // the big screen refused to start: someone isn't ready yet
      Buzz.play('locked');
      if (P.phase === 'lobby') toast(`Waiting for ${m.who} to tap Ready`);
      renderLeadGate();
      break;
    case 'results':
      Buzz.stop();
      renderResults(m);
      show('results');
      break;
    case 'paused':
      if (m.v) Buzz.stop();
      setPaused(!!m.v, m.by);
      if (!m.v) banner('Go!');
      break;
    case 'full':
      overlay('This race is full (four racers). Ask someone to free a seat.', true);
      break;
    case 'kicked':
      overlay('You were removed from the race.', true);
      P.link.close();
      break;
    case 'replaced':
      // this controller was opened again (another tab): that one has the seat now
      overlay(REPLACED, true);
      P.link.close();
      break;
    case 'pong':
      P.ping = performance.now() - m.c;
      P.lastPong = performance.now();
      P.relinks = 0;
      break;
  }
}

// The player lights on the controller's rail: the one for your seat is lit.
function markSlot() {
  const leds = document.querySelectorAll('.joy-r .rail b');
  leds.forEach((b, i) => b.classList.toggle('on', i === P.slot));
}

// ---------- lobby / garage ----------
function buildLobby() {
  for (const k of CATALOG_KINDS) {
    const b = el('button', '', KIND_LABELS[k]);
    b.type = 'button';
    b.dataset.kind = k;
    b.setAttribute('role', 'tab');
    b.addEventListener('click', () => {
      P.kind = k;
      renderLobby();
    });
    $('tabs').appendChild(b);
  }
  $('readyBtn').addEventListener('click', () => {
    P.ready = !P.ready;
    send({ t: 'ready', v: P.ready });
    renderLobby();
    Buzz.play('ready');
  });
  const seg = (id, opts, act) => {
    for (const [label, v] of opts) {
      const b = el('button', '', label);
      b.type = 'button';
      b.dataset.v = String(v);
      b.addEventListener('click', () => send({ t: 'lead', act, v }));
      $(id).appendChild(b);
    }
  };
  seg('sLaps', [['1', 1], ['2', 2], ['3', 3], ['5', 5]], 'laps');
  seg('sCC', [['50', 50], ['100', 100], ['150', 150], ['200', 200]], 'cc');
  seg('sBots', [['On', true], ['Off', false]], 'bots');
  seg('sItems', [['On', true], ['Off', false]], 'items');
  $('leadStart').addEventListener('click', () => send({ t: 'lead', act: 'start' }));
}

function owns(kind, id) {
  return !!P.owned[partKey(kind, id)];
}

function renderLobby() {
  $('badge').textContent = 'P' + (P.slot + 1);
  $('meName').textContent = P.name;
  $('meStatus').textContent = P.ready ? 'Ready! Tap ✓ Ready again to change your kart' : 'Pick your racer and kart, then tap Ready';
  $('bank').textContent = P.bank;
  for (const b of $('tabs').children) b.classList.toggle('on', b.dataset.kind === P.kind);
  const wrap = $('parts');
  wrap.innerHTML = '';
  for (const part of CATALOG[P.kind]) {
    const own = owns(P.kind, part.id);
    const on = P.config[P.kind] === part.id;
    const b = el('button', 'part' + (on ? ' on' : '') + (own ? '' : ' locked'));
    b.type = 'button';
    b.appendChild(Icons.canvas(64, 50, (g) => Icons.part(g, P.kind, part, 32, 25, 48, P.config)));
    b.appendChild(el('span', 'pn', part.name));
    b.appendChild(el('span', 'pp', own ? (on ? 'Selected' : 'Owned') : `🪙 ${part.price}`));
    b.addEventListener('click', () => pick(part));
    wrap.appendChild(b);
  }
  describe(findPart(P.kind, P.config[P.kind]));
  const rb = $('readyBtn');
  rb.textContent = P.ready ? '✓ Ready' : "I'm ready!";
  rb.classList.toggle('on', P.ready);
  // leader controls: every course with its difficulty, laps (or sections) and secret route
  $('leadCard').hidden = !P.leader || !P.settings;
  if (P.leader && P.settings) {
    const tr = $('tracks');
    tr.innerHTML = '';
    const laps = P.settings.laps;
    for (const t of P.tracks) {
      const b = el('button', t.id === P.settings.track ? 'on' : '');
      b.type = 'button';
      b.dataset.track = t.id;
      const head = el('span', 'tt');
      head.append(el('b', '', t.name), difficultyPips(t.difficulty));
      b.appendChild(head);
      const kind = t.sections ? `Point-to-point · ${t.sections} ${t.lapMode ? 'laps' : 'sections'}` : `${laps} lap${laps > 1 ? 's' : ''}`;
      const bits = [kind, t.found ? '🔑 secret route found' : '🔒 secret route hidden'];
      if (t.staff) bits.push('⏱ staff ' + t.staff);
      b.appendChild(el('small', '', bits.join(' · ')));
      b.addEventListener('click', () => send({ t: 'lead', act: 'track', v: t.id }));
      tr.appendChild(b);
    }
    const mark = (id, v) => {
      for (const b of $(id).children) b.classList.toggle('on', b.dataset.v === String(v));
    };
    mark('sLaps', P.settings.laps);
    mark('sCC', P.settings.cc);
    mark('sBots', P.settings.bots);
    mark('sItems', P.settings.items);
    // a point-to-point course is one run: no laps to pick
    const course = P.tracks.find((t) => t.id === P.settings.track);
    const p2p = !!(course && course.sections);
    for (const b of $('sLaps').children) b.disabled = p2p;
    $('lapsNote').hidden = !p2p;
    if (p2p) $('lapsNote').textContent = course.lapMode ? `${course.name} has ${course.sections} different laps along one road.` : `${course.name} is one run from top to bottom in ${course.sections} sections.`;
  }
  const pl = $('players');
  pl.innerHTML = '';
  for (const q of P.players || []) {
    if (!q) continue;
    const s = el('span', '', `P${q.slot + 1} ${q.name}${q.ready || q.kind === 'local' ? ' ✓' : ''}`);
    s.style.setProperty('--c', SLOT_COLORS[q.slot]);
    pl.appendChild(s);
  }
}

// Four pips for a course's difficulty (1 easiest .. 4 hardest).
function difficultyPips(n) {
  n = U.clamp(n || 1, 1, 4);
  const wrap = el('i', 'pips d' + n);
  wrap.setAttribute('aria-label', `Difficulty ${n} of 4`);
  for (let i = 0; i < 4; i++) wrap.appendChild(el('b', i < n ? 'on' : ''));
  return wrap;
}

function describe(part) {
  $('blurb').textContent = (part.blurb || (part.special ? 'A shimmering special paint.' : 'A fresh coat of clay paint.')) + (owns(P.kind, part.id) ? '' : ` Costs ${part.price} coins from your wallet.`);
  const now = kartStats(P.config);
  const next = kartStats(Object.assign({}, P.config, { [P.kind]: part.id }));
  const dl = $('stats');
  dl.innerHTML = '';
  for (const s of STAT_KEYS) {
    dl.appendChild(el('dt', '', STAT_LABELS[s]));
    const dd = el('dd');
    const bar = el('div', 'bar');
    const a = el('i', 'now');
    a.style.width = (now[s] / 6) * 100 + '%';
    const b = el('i', next[s] > now[s] ? 'up' : 'down');
    b.style.left = (Math.min(now[s], next[s]) / 6) * 100 + '%';
    b.style.width = (Math.abs(next[s] - now[s]) / 6) * 100 + '%';
    bar.append(a, b);
    dd.appendChild(bar);
    dl.appendChild(dd);
  }
}

function pick(part) {
  if (!owns(P.kind, part.id)) {
    if (P.bank < part.price) {
      toast(`Needs ${part.price - P.bank} more coins. Win races to fill your wallet!`);
      describe(part);
      return;
    }
    send({ t: 'buy', kind: P.kind, id: part.id });
    return;
  }
  P.config[P.kind] = part.id;
  send({ t: 'cfg', config: P.config });
  Store.set('claykart.pad.profile', { name: P.name, config: P.config, room: $('code').value });
  renderLobby();
}

let toastT = 0;
function toast(text) {
  const o = $('meStatus');
  o.textContent = text;
  clearTimeout(toastT);
  toastT = setTimeout(renderLobby, 2600);
}

// ---------- race controller ----------
function buildRace() {
  const steer = $('steer');
  let pid = null, x0 = 0;
  // when the phone was last touched (for the health log: did the touches stop, or the link?)
  document.addEventListener('pointerdown', () => (P.touchAt = performance.now()), true);
  steer.addEventListener('pointerdown', (e) => {
    if (P.opts.steer !== 'drag') return;
    pid = e.pointerId;
    x0 = e.clientX;
    steer.setPointerCapture(pid);
  });
  const move = (e) => {
    if (e.pointerId !== pid) return;
    // the drag to full lock (by the steering feel), or what there is room for when the finger
    // went down close to the edge of the screen
    const feel = STEER_FEEL[P.opts.feel] || STEER_FEEL.normal;
    const dx = e.clientX - x0;
    const w = dx < 0 ? Math.max(60, Math.min(feel.throw, x0 - 6)) : feel.throw;
    const was = P.dragSteer;
    P.dragSteer = U.clamp(dx / w, -1, 1);
    // the wheel clicks through the centre and knocks at full lock
    if (Math.abs(P.dragSteer) >= 1 && Math.abs(was) < 1) Buzz.click(12);
    else if ((was < 0 && P.dragSteer >= 0) || (was > 0 && P.dragSteer <= 0)) Buzz.click(5);
    // recentre the anchor when dragging past full lock, so reversing is instant
    if (Math.abs(dx) > w) x0 = e.clientX - Math.sign(dx) * w;
    // tell the big screen now, not on the next timer tick
    if (P.dragSteer !== was) sendInput();
  };
  steer.addEventListener('pointermove', move);
  // (where the browser offers it, the finger's position as it comes in, ahead of the next frame)
  if ('onpointerrawupdate' in steer) steer.addEventListener('pointerrawupdate', move);
  const end = (e) => {
    if (e.pointerId !== pid) return;
    pid = null;
    P.dragSteer = 0;
    sendInput(true);
  };
  steer.addEventListener('pointerup', end);
  steer.addEventListener('pointercancel', end);

  for (const b of document.querySelectorAll('#v-race [data-b]')) {
    const act = b.dataset.b;
    let y0 = 0;
    b.addEventListener('pointerdown', (e) => {
      e.preventDefault();
      b.setPointerCapture(e.pointerId);
      b.classList.add('down');
      y0 = e.clientY;
      Buzz.click();
      if (act === 'item') {
        P.back = false;
        return;
      }
      if (act === 'back') {
        // Y: use the item, thrown backwards
        P.back = true;
        P.itemCount++;
        sendInput(true);
        return;
      }
      P.held[act] = true;
      sendInput(true);
    });
    b.addEventListener('pointermove', (e) => {
      if (act === 'item' && b.classList.contains('down')) P.back = e.clientY - y0 > 40;
    });
    const up = (e) => {
      if (!b.classList.contains('down')) return;
      b.classList.remove('down');
      if (act === 'item') {
        P.itemCount++;
        sendInput(true);
        P.back = false;
        return;
      }
      if (act === 'back') {
        P.back = false;
        sendInput(true);
        return;
      }
      P.held[act] = false;
      sendInput(true);
    };
    b.addEventListener('pointerup', up);
    b.addEventListener('pointercancel', up);
    b.addEventListener('lostpointercapture', up);
  }
  const seg = (id, opts, key) => {
    for (const [label, v] of opts) {
      const b = el('button', '', label);
      b.type = 'button';
      b.dataset.v = String(v);
      b.addEventListener('click', () => {
        if (key === 'steer' && v === 'tilt') return enableTilt();
        P.opts[key] = v;
        Store.set('claykart.pad.opts', P.opts);
        applyOpts();
        // feel the new strength straight away
        if (key === 'haptics') {
          Buzz.setLevel(v);
          Buzz.play('sample');
        }
      });
      $(id).appendChild(b);
    }
  };
  seg('optSteer', [['Drag', 'drag'], ['Tilt', 'tilt'], ['Buttons', 'buttons']], 'steer');
  seg('optFeel', [['Soft', 'soft'], ['Normal', 'normal'], ['Direct', 'direct']], 'feel');
  seg('optGas', [['On', true], ['Off', false]], 'autoGas');
  seg('optBuzz', [['Off', 'off'], ['Light', 'light'], ['Strong', 'full']], 'haptics');
  $('menuBtn').addEventListener('click', () => {
    Buzz.click();
    openSheet();
  });
  $('lobbyCfg').addEventListener('click', () => {
    Buzz.click();
    openSheet();
  });
  // plus pauses (or carries on when paused); the pause menu has the rest
  $('plusBtn').addEventListener('click', () => {
    Buzz.click();
    send({ t: P.paused ? 'resume' : 'pause' });
  });
  $('psResume').addEventListener('click', () => {
    Buzz.click();
    send({ t: 'resume' });
  });
  $('psRestart').addEventListener('click', () => {
    Buzz.click();
    send({ t: 'lead', act: 'restart' });
  });
  $('psQuit').addEventListener('click', () => {
    Buzz.click();
    send({ t: 'lead', act: 'lobby' });
  });
  $('psControls').addEventListener('click', () => {
    Buzz.click();
    openSheet();
  });
  $('sheetClose').addEventListener('click', () => ($('sheet').hidden = true));
  $('fsBtn').addEventListener('click', () => {
    if (document.fullscreenElement && document.exitFullscreen) document.exitFullscreen().catch(() => {});
    else goFullscreen(P.phase === 'race');
  });
  document.addEventListener('fullscreenchange', fsLabel);
  $('pauseBtn').addEventListener('click', () => {
    send({ t: 'pause' });
    $('sheet').hidden = true;
  });
  applyOpts();
  // (steering and buttons are sent as they change; this is the keep-alive behind them)
  setInterval(() => {
    if (P.phase === 'race') sendInput();
  }, 50);
  setInterval(watchLink, 1000);
  requestAnimationFrame(animateWheel);
}

// The pause menu on every phone: anyone can carry on; the race leader can also restart the race
// or quit to the lobby, so nobody has to walk over to the big screen.
function setPaused(on, by) {
  P.paused = on;
  $('pauseSheet').hidden = !on || P.phase !== 'race';
  if (!on) return;
  $('pauseBy').textContent = by ? `Paused by ${by}` : 'The race is paused';
  for (const id of ['psRestart', 'psQuit']) $(id).hidden = !P.leader;
  $('pauseNote').hidden = P.leader;
  $('pauseNote').textContent = 'The race leader can restart the race or quit to the lobby.';
}

// ---------- link watchdog ----------
// The big screen answers every ping. If the answers stop (a link that died without saying so:
// flaky Wi-Fi, a half-open connection), reconnect instead of carrying on into the void: during a
// race after 4 s of silence, otherwise after 10 s. Pings go out every second in a race, with a
// few words about what the controller is doing for the big screen's health log.
P.lastPong = P.visibleAt = performance.now();
P.goAt = P.loadingAt = P.touchAt = P.joinAt = 0;
P.relinks = 0; // reconnects in a row without an answer in between
let pingTick = 0;
function watchLink() {
  if (!P.link) return;
  const now = performance.now();
  const awake = now - P.visibleAt > 4000 && document.visibilityState === 'visible';
  if (!P.link.open) {
    // a connection attempt that neither opens nor fails is tried again
    if (P.joinAt && now - P.joinAt > 15000 && awake) {
      if (P.phase === 'join') {
        P.link.close();
        P.joinAt = 0;
        overlay(null);
        $('joinErr').textContent = 'The big screen did not answer. Check the room code, and that your phone is on the same Wi-Fi.';
      } else join();
    }
    return;
  }
  const racing = P.phase === 'race';
  if (racing || ++pingTick % 3 === 0) send({ t: 'ping', c: now, rtt: Math.round(P.ping || 0), st: racing ? padState(now) : undefined });
  if (P.hostGone) P.lastPong = now;
  const quiet = now - P.lastPong;
  // the big screen stalls while it builds a course and readies its graphics: it gets 30 s from
  // saying so until it says 'go', and 10 s after the start; and each reconnect that brings no
  // answer waits twice as long as the last
  const loading = P.loadingAt && now - P.loadingAt < 30000;
  const limit = (loading ? 30000 : racing && now - P.goAt > 10000 ? 4000 : 10000) * Math.min(4, 2 ** P.relinks);
  // (a phone that was asleep or in the background gets a moment before it is judged)
  if (quiet > limit && awake) {
    const data = { phase: P.phase, rtt: Math.round(P.ping || 0), mode: P.link.mode, relinks: P.relinks, pad: racing ? padState(now) : undefined };
    P.relinks++;
    overlay('Reconnecting to the big screen…');
    P.lastPong = now;
    join();
    // (told over the new link once it is up: the old one swallows everything)
    logToScreen('warn', 'relink', `No answer from the big screen for ${(quiet / 1000).toFixed(1)} s: reconnected`, data);
  }
}
// What the controller is doing, for the big screen's health log: seconds since the last touch,
// the steering and the buttons held, what covers the controls, and data stuck in the send queue.
function padState(now) {
  const h = P.held;
  const ui = [['overlay', 'overlay'], ['sheet', 'settings'], ['pauseSheet', 'pause']].filter(([id]) => !$(id).hidden).map(([, name]) => name);
  return {
    touch: P.touchAt ? Math.round((now - P.touchAt) / 100) / 10 : -1,
    s: Math.round(currentSteer() * 100) / 100,
    held: Object.keys(h).filter((k) => h[k]).join(),
    steer: P.opts.steer,
    ui: ui.join(),
    fs: !!document.fullscreenElement,
    queue: P.link && P.link.ws ? P.link.ws.bufferedAmount : 0,
  };
}

// ---------- health log ----------
// Problems this phone notices (its own script errors, a link it had to rebuild) go to the big
// screen's health log; if the link is down they wait for it to come back.
P.logs = [];
function logToScreen(level, kind, msg, data) {
  P.logs.push({ t: 'log', level, kind, msg: String(msg).slice(0, 300), data });
  if (P.logs.length > 10) P.logs.shift();
  flushLogs();
}
function flushLogs() {
  if (!P.link || !P.link.open) return;
  while (P.logs.length) send(P.logs.shift());
}
let errorsSent = 0;
function phoneError(message, stack, file, line) {
  if (++errorsSent > 8) return; // a broken loop shouldn't flood the log
  logToScreen('error', 'error', message || 'Script error', { stack: String(stack || '').slice(0, 800), file, line, phase: P.phase, ua: navigator.userAgent.slice(0, 120) });
}
window.addEventListener('error', (e) => phoneError(e.message, e.error && e.error.stack, e.filename, e.lineno));
window.addEventListener('unhandledrejection', (e) => {
  const r = e.reason || {};
  phoneError('Unhandled promise rejection: ' + (r.message || String(r)), r.stack);
});

// The controller settings, from the lobby (before the race) or from minus during it.
function openSheet() {
  const racing = P.phase === 'race';
  // (opened from the pause menu, it goes back to that)
  $('pauseBtn').hidden = !racing || P.paused;
  $('sheetClose').textContent = !racing ? 'Done' : P.paused ? 'Back' : 'Back to racing';
  fsLabel();
  applyOpts();
  $('sheet').hidden = false;
}
function fsLabel() {
  const can = !!(document.fullscreenEnabled || document.webkitFullscreenEnabled);
  $('fsBtn').hidden = !can;
  $('fsBtn').textContent = document.fullscreenElement ? 'Leave full screen' : 'Full screen';
  // iPhones can't make a web page full screen: added to the home screen it opens without bars
  $('fsNote').hidden = can || !BUZZ_IOS;
}

function applyOpts() {
  const o = P.opts;
  if (o.steer === 'tilt' && !P.tiltOk) o.steer = 'drag';
  $('arrows').hidden = o.steer !== 'buttons';
  $('wheel').hidden = o.steer === 'buttons';
  $('steerHint').textContent = o.steer === 'tilt' ? 'Tilt your phone like a steering wheel' : o.steer === 'drag' ? 'Drag left and right to steer' : '';
  $('steerNote').textContent = o.steer === 'tilt' ? 'Hold the phone sideways and tilt it like a steering wheel.' : o.steer === 'drag' ? 'Drag the wheel on the left half left and right.' : 'Two arrow buttons on the left half.';
  // how the wheel answers: gentle around the middle, or straight through
  for (const b of $('optFeel').children) b.disabled = o.steer === 'buttons';
  $('feelNote').textContent = o.steer === 'buttons' ? 'Arrow buttons always steer full lock.' : { soft: 'Soft: a long, gentle wheel. Small movements are small corrections.', normal: "Normal: gentle around the middle, full lock a thumb's width away.", direct: 'Direct: a short wheel that answers straight away.' }[o.feel];
  // Y throws your item backwards, or is the gas pedal when auto-gas is off
  $('v-race').querySelector('.b-gas').hidden = o.autoGas;
  $('v-race').querySelector('.b-back').hidden = !o.autoGas;
  for (const [id, key] of [['optSteer', 'steer'], ['optFeel', 'feel'], ['optGas', 'autoGas'], ['optBuzz', 'haptics']]) {
    for (const b of $(id).children) b.classList.toggle('on', b.dataset.v === String(o[key]));
  }
  const sup = Buzz.support;
  $('buzzNote').hidden = sup === 'full';
  $('buzzNote').textContent = sup === 'taps' ? 'iPhones have no vibration motor control for web pages: you feel single taps for the big moments (where iOS allows them), but no rumble.' : 'This browser cannot vibrate the phone.';
  const tiltBtn = $('optSteer').children[1];
  tiltBtn.disabled = !window.DeviceOrientationEvent || !window.isSecureContext;
  if (tiltBtn.disabled) tiltBtn.title = 'Tilt steering needs an https page (online mode)';
}

async function enableTilt() {
  try {
    if (typeof DeviceOrientationEvent.requestPermission === 'function') {
      const r = await DeviceOrientationEvent.requestPermission();
      if (r !== 'granted') throw new Error('denied');
    }
    window.addEventListener('deviceorientation', (e) => {
      const angle = (screen.orientation && screen.orientation.angle) || window.orientation || 0;
      // landscape: front-back tilt steers; portrait: side tilt steers
      let v = angle === 90 ? e.beta : angle === -90 || angle === 270 ? -e.beta : e.gamma;
      if (v === null || v === undefined) return;
      P.tiltOk = true;
      // eased a little: the raw sensor trembles, and every tremble would be a steering input
      const feel = STEER_FEEL[P.opts.feel] || STEER_FEEL.normal;
      const was = P.tiltSteer;
      P.tiltSteer += (U.clamp(v / feel.tilt, -1, 1) - P.tiltSteer) * 0.4;
      if (P.opts.steer === 'tilt' && Math.abs(P.tiltSteer - was) > 0.002) sendInput();
    });
    P.tiltOk = true;
    P.opts.steer = 'tilt';
    Store.set('claykart.pad.opts', P.opts);
  } catch (e) {
    toast('Tilt steering is not available here');
  }
  applyOpts();
}

// Where the wheel is (-1..1): the finger's drag or the phone's tilt as it is, before the feel.
function wheelPos() {
  const o = P.opts;
  if (o.steer === 'buttons') return (P.held.right ? 1 : 0) - (P.held.left ? 1 : 0);
  if (o.steer === 'tilt') return U.deadzone(P.tiltSteer, 0.06);
  return P.dragSteer;
}
// What the kart is asked to steer: the wheel's position through the steering feel's curve, so
// the first part of the travel is a gentle correction and full lock is still full lock.
function currentSteer() {
  if (P.opts.steer === 'buttons') return wheelPos();
  return U.steerCurve(wheelPos(), (STEER_FEEL[P.opts.feel] || STEER_FEEL.normal).expo);
}

// The controls as they are now, to the big screen. Steering goes out as the finger moves, at
// most once every 8 ms (anything in between catches the next animation frame); a button press
// goes out at once (now = true). Unchanged controls are only repeated every 250 ms, so a lost
// packet heals quickly and the big screen knows this phone is still there.
let lastSent = '', sentAt = 0;
function sendInput(now) {
  const t = performance.now();
  if (!now && t - sentAt < 8) return;
  const s = Math.round(currentSteer() * 200) / 200;
  const brake = P.held.brake;
  const msg = { t: 'in', s, g: P.opts.autoGas ? !brake : P.held.gas, b: brake, d: P.held.drift, i: P.itemCount, k: P.back, a: P.opts.autoGas };
  const key = JSON.stringify(msg);
  if (key === lastSent && t - sentAt < 250) return;
  lastSent = key;
  sentAt = t;
  send(msg);
}

function animateWheel() {
  requestAnimationFrame(animateWheel);
  if (P.phase !== 'race') return;
  // the wheel on the phone follows the finger itself
  const w = wheelPos();
  if (w !== animateWheel.last) {
    animateWheel.last = w;
    $('wheel').style.transform = `rotate(${w * 90}deg)`;
  }
  sendInput();
}

function renderHud(m) {
  if (P.phase !== 'race') show('race');
  $('hPlace').textContent = ordinal(m.place);
  $('hLap').textContent = m.secs ? `${m.lapMode ? 'Lap' : 'Section'} ${m.sec}/${m.secs}` : `Lap ${m.lap}/${m.laps}`;
  $('hCoins').textContent = m.coins;
  $('hKey').hidden = !m.key;
  const box = $('hItem');
  const key = (m.item || '') + (m.itemN || '');
  if (box.dataset.k !== key) {
    box.dataset.k = key;
    box.innerHTML = '';
    if (m.item === '?') box.appendChild(el('b', '', '?'));
    else if (m.item) box.appendChild(Icons.canvas(44, 44, (g) => Icons.item(g, m.item, 22, 22, 38)));
  }
  const drift = document.querySelector('.b-drift');
  drift.classList.toggle('lvl1', m.drift === 1);
  drift.classList.toggle('lvl2', m.drift === 2);
  drift.classList.toggle('lvl3', m.drift === 3);
  if (m.state === 'countdown' && m.count) banner(m.count + (P.opts.autoGas ? '\nHold Drift on 1 for a rocket start' : ''), 0.9);
  else if (m.wrong) banner('Wrong way!', 0.5);
  else if (m.finished && !P.finBanner) {
    P.finBanner = true;
    banner(ordinal(m.place) + '!', 3);
  }
  if (!m.finished) P.finBanner = false;
}

let bannerT = 0;
function banner(text, secs = 1.6) {
  const b = $('banner');
  b.textContent = text;
  b.hidden = false;
  clearTimeout(bannerT);
  bannerT = setTimeout(() => (b.hidden = true), secs * 1000);
}

// ---------- results ----------
function buildResults() {
  for (const b of document.querySelectorAll('[data-lead]')) b.addEventListener('click', () => send({ t: 'lead', act: b.dataset.lead }));
}
function renderResults(m) {
  P.haveResults = true;
  $('rPlace').textContent = m.place ? ordinal(m.place) : 'Finished';
  $('rEarned').textContent = `+${m.earned} coins · your wallet ${m.bank}`;
  $('rNote').hidden = !m.note;
  $('rNote').textContent = m.note || '';
  P.bank = m.bank;
  const ol = $('rList');
  ol.innerHTML = '';
  for (const r of m.rows) {
    const li = el('li', r.slot === P.slot ? 'me' : '', `${r.name}  ${r.time}`);
    ol.appendChild(li);
  }
  renderLeadGate();
}

// The race leader can only start a new race once everyone has tapped Ready: the start buttons
// (lobby and results) grey out and say who we are waiting for.
function renderLeadGate() {
  const waiting = (P.players || []).filter((q) => q && q.kind === 'phone' && q.connected && !q.ready);
  const names = waiting.map((q) => (q.slot === P.slot ? 'you' : q.name));
  const who = names.length > 1 ? names.slice(0, -1).join(', ') + ' and ' + names[names.length - 1] : names[0] || '';
  const text = waiting.length ? `Waiting for ${who} to tap Ready` : '';
  $('leadStart').disabled = waiting.length > 0;
  $('leadWait').hidden = !waiting.length;
  $('leadWait').textContent = text;
  for (const b of document.querySelectorAll('[data-lead="next"], [data-lead="again"]')) b.disabled = waiting.length > 0;
  $('rReady').hidden = !(P.leader && waiting.length);
  $('rReady').textContent = text;
  // the next-race buttons are the leader's (who may only now have heard that they lead)
  $('rLead').hidden = !P.leader;
  $('rWait').hidden = P.leader;
}

// ---------- phone niceties ----------
// Full screen, and for racing also turned on its side (browsers only lock the orientation of a
// full-screen page). From the lobby it stays upright until the race starts.
function goFullscreen(landscape) {
  const d = document.documentElement;
  const lock = () => {
    if (landscape && screen.orientation && screen.orientation.lock) screen.orientation.lock('landscape').catch(() => {});
  };
  try {
    if (document.fullscreenElement) lock();
    else if (d.requestFullscreen) d.requestFullscreen({ navigationUI: 'hide' }).then(lock).catch(() => {});
    else if (d.webkitRequestFullscreen) d.webkitRequestFullscreen();
  } catch (e) {
    /* optional */
  }
}
async function wakeLock() {
  try {
    if (navigator.wakeLock) await navigator.wakeLock.request('screen');
  } catch (e) {
    /* optional */
  }
}
document.addEventListener('visibilitychange', () => {
  if (document.visibilityState === 'visible') {
    P.visibleAt = performance.now();
    wakeLock();
  }
});

window.addEventListener('DOMContentLoaded', boot);
