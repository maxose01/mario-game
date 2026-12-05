// End-to-end party test: starts the real server, opens the big screen and two emulated phones in
// headless Chromium, and plays a party race with real phone input over the WebSocket relay, then
// starts the point-to-point runs (the mountain, Fable Fair, Big Blue Dive) and follows their
// sections on the phone.
//
//   npm run test:e2e
//   node tests/e2e.mjs [--shots dir]
import { createRequire } from 'module';
import { spawn } from 'child_process';
import fs from 'fs';
import os from 'os';
import path from 'path';
import { fileURLToPath } from 'url';

const require = createRequire(import.meta.url);
let pw;
try {
  pw = require('playwright');
} catch (e) {
  pw = require('/opt/node22/lib/node_modules/playwright');
}
const { chromium, devices } = pw;

const here = path.dirname(fileURLToPath(import.meta.url));
const root = path.resolve(here, '..');
const PORT = 8000 + Math.floor(Math.random() * 900);
const BASE = `http://localhost:${PORT}/`;
const shotsIdx = process.argv.indexOf('--shots');
const shots = shotsIdx > 0 ? process.argv[shotsIdx + 1] : null;

const results = [];
const check = (name, ok, detail = '') => {
  results.push(!!ok);
  console.log(`${ok ? 'PASS' : 'FAIL'}  ${name}${detail ? '  (' + detail + ')' : ''}`);
};
const wait = (ms) => new Promise((r) => setTimeout(r, ms));

// ---- server ----
// (its health log goes to a scratch folder, not the real logs/)
const logDir = fs.mkdtempSync(path.join(os.tmpdir(), 'claykart-e2e-logs-'));
const healthLog = () => {
  try {
    return fs.readFileSync(path.join(logDir, 'health.jsonl'), 'utf8').trim().split('\n').map((l) => JSON.parse(l));
  } catch (e) {
    return [];
  }
};
const server = spawn(process.execPath, [path.join(root, 'server.js')], { env: { ...process.env, PORT: String(PORT), QUIET: '1', LOG_DIR: logDir }, stdio: ['ignore', 'pipe', 'pipe'] });
let serverErr = '';
server.stderr.on('data', (d) => (serverErr += d));
for (let i = 0; i < 50; i++) {
  try {
    const r = await fetch(BASE + 'api/info');
    if (r.ok) break;
  } catch (e) {
    /* not up yet */
  }
  await wait(100);
}
const info = await (await fetch(BASE + 'api/info')).json();
check('server answers /api/info', info.app === 'clay-kart');
const blocked = await fetch(BASE + '.git/config');
check('server refuses dotfiles', blocked.status === 403 || blocked.status === 404);

const browser = await chromium.launch({ args: ['--use-gl=angle', '--use-angle=swiftshader', '--enable-unsafe-swiftshader', '--autoplay-policy=no-user-gesture-required'] });
const errors = [];
// (errors this test raises on purpose, to see them reach the health log, carry this tag)
const PLANTED = 'e2e planted error';
const watch = (page, tag) => {
  page.on('pageerror', (e) => errors.push(`${tag}: ${e.message}`));
  page.on('console', (m) => {
    if (m.type() === 'error' && !m.text().includes(PLANTED)) errors.push(`${tag}: ${m.text()}`);
  });
};
const shot = async (page, name) => {
  if (shots) await page.screenshot({ path: path.join(shots, name + '.png') });
};

try {
  // ---- big screen ----
  const hostCtx = await browser.newContext({ viewport: { width: 1024, height: 640 } });
  await hostCtx.addInitScript(() => {
    try {
      if (!sessionStorage.getItem('e2e')) {
        localStorage.clear();
        localStorage.setItem('claykart.params.v1', JSON.stringify({ renderScale: 0.5, autoRes: false, particles: 0.3 }));
        sessionStorage.setItem('e2e', '1');
      }
    } catch (e) {
      /* storage blocked */
    }
  });
  const host = await hostCtx.newPage();
  watch(host, 'screen');
  await host.goto(BASE);
  await host.waitForFunction(() => typeof App !== 'undefined' && App.screen === 'title' && App.demo, null, { timeout: 30000 });
  check('title screen with an attract-mode race', await host.evaluate(() => App.demo.karts.length === 8 && !!App.demoView));
  await shot(host, 'title');

  await host.click('text=Party Race');
  await host.waitForFunction(() => Party.code && Party.joinUrl, null, { timeout: 15000 });
  const code = await host.evaluate(() => Party.code);
  check('party room opened', /^[A-Z]{4}$/.test(code), code);
  check('QR code drawn', await host.evaluate(() => {
    const c = document.getElementById('qr');
    const d = c.getContext('2d').getImageData(0, 0, c.width, c.height).data;
    let dark = 0;
    for (let i = 0; i < d.length; i += 4) if (d[i] < 100) dark++;
    return dark > 500;
  }));
  const joinUrl = (await host.evaluate(() => Party.joinUrl)).replace(/\/\/[^/]+\//, `//localhost:${PORT}/`);
  check('join link points at the controller', joinUrl.includes('pad.html?room=' + code), joinUrl);

  // ---- phones ----
  const phones = [];
  for (const name of ['Ana', 'Bo']) {
    const ctx = await browser.newContext({ ...devices['Pixel 7'] });
    // record what the controller asks the vibration motor to do
    await ctx.addInitScript(() => {
      window.__vib = [];
      Object.defineProperty(Navigator.prototype, 'vibrate', { configurable: true, value: (p) => (window.__vib.push(p), true) });
    });
    const ph = await ctx.newPage();
    watch(ph, 'phone ' + name);
    await ph.goto(joinUrl);
    check(`${name}'s phone prefilled the room code`, (await ph.inputValue('#code')) === code);
    await ph.fill('#name', name);
    await ph.click('text=Join the race');
    await ph.waitForSelector('#v-lobby:not([hidden])', { timeout: 10000 });
    phones.push(ph);
  }
  await host.waitForFunction(() => Party.list().length === 2, null, { timeout: 5000 });
  const slots = await host.evaluate(() => Party.list().map((p) => `${p.slot}:${p.name}:${p.kind}`));
  check('both phones took a seat', slots.join() === '0:Ana:phone,1:Bo:phone', slots.join());
  check('first phone is the race leader', await phones[0].isVisible('#leadCard'));
  check('second phone is not the leader', !(await phones[1].isVisible('#leadCard')));

  // ---- the big screen reloads: same room, phones come straight back ----
  await host.reload();
  await host.waitForFunction(() => typeof App !== 'undefined' && Party.code, null, { timeout: 30000 });
  check('a reloaded big screen reopens the same room', (await host.evaluate(() => Party.code)) === code);
  await host.waitForFunction(() => Party.list().length === 2, null, { timeout: 10000 }).catch(() => {});
  check('phones rejoin a reloaded big screen', (await host.evaluate(() => Party.list().map((p) => p.name).join())) === 'Ana,Bo');
  await host.click('text=Party Race');
  await host.waitForFunction(() => App.screen === 'lobby', null, { timeout: 5000 });

  // ---- garage on the phone ----
  const [ana, bo] = phones;
  await bo.click('#tabs button[data-kind="character"]');
  await bo.click('#parts .part:has-text("Dumpling")');
  await bo.click('#tabs button[data-kind="paint"]');
  // every racer has a wallet of their own
  const wallets = () => host.evaluate(() => Party.list().map((p) => Save.wallet(p).coins));
  const walletsBefore = await wallets();
  check('every racer starts with a wallet of their own', walletsBefore.length === 2 && walletsBefore.every((c) => c === 60), JSON.stringify(walletsBefore));
  await bo.click('#parts .part:has-text("Tangerine")');
  await host.waitForFunction(() => Save.owns(Save.wallet(Party.players[1]), 'paint', 'tangerine'), null, { timeout: 5000 });
  await bo.click('#parts .part:has-text("Tangerine")');
  await host.waitForFunction(() => Party.players[1].config.paint === 'tangerine', null, { timeout: 5000 });
  const cfg = await host.evaluate(() => Party.players[1].config);
  check('phone changes the racer', cfg.character === 'dumpling', JSON.stringify(cfg));
  const walletsAfter = await wallets();
  check('a phone buys a paint from its own wallet, not the others\'', walletsAfter[1] === walletsBefore[1] - 20 && walletsAfter[0] === walletsBefore[0], `${JSON.stringify(walletsBefore)} -> ${JSON.stringify(walletsAfter)}`);
  check('what one racer buys is theirs alone', await host.evaluate(() => !Save.owns(Save.wallet(Party.players[0]), 'paint', 'tangerine')));
  await bo.waitForFunction((c) => document.getElementById('bank').textContent === String(c), walletsAfter[1], { timeout: 5000 }).catch(() => {});
  check('each phone shows its own coins', (await ana.textContent('#bank')) === String(walletsAfter[0]) && (await bo.textContent('#bank')) === String(walletsAfter[1]), `${await ana.textContent('#bank')} / ${await bo.textContent('#bank')}`);
  await bo.click('#parts .part:has-text("Gold Leaf")');
  await wait(400);
  check('cannot buy what the wallet cannot afford', !(await host.evaluate(() => Save.owns(Save.wallet(Party.players[1]), 'paint', 'gold'))));
  // controller settings before the race: steering, haptics and full screen from the lobby
  await ana.click('#lobbyCfg');
  await ana.click('#optSteer button[data-v="buttons"]');
  await ana.click('#optBuzz button[data-v="light"]');
  const lobbySheet = await ana.evaluate(() => ({ open: !document.getElementById('sheet').hidden, pause: !document.getElementById('pauseBtn').hidden, done: document.getElementById('sheetClose').textContent, steer: P.opts.steer, haptics: P.opts.haptics, saved: JSON.parse(localStorage.getItem('claykart.pad.opts')).steer }));
  check('the controller settings open from the lobby (steering, haptics, full screen)', lobbySheet.open && !lobbySheet.pause && lobbySheet.done === 'Done' && lobbySheet.steer === 'buttons' && lobbySheet.haptics === 'light' && lobbySheet.saved === 'buttons', JSON.stringify(lobbySheet));
  // the steering feel: not for arrow buttons, chosen and remembered for the wheel
  const feelOff = await ana.evaluate(() => [...document.querySelectorAll('#optFeel button')].every((b) => b.disabled));
  await ana.click('#optSteer button[data-v="drag"]');
  await ana.click('#optFeel button[data-v="soft"]');
  const feel = await ana.evaluate(() => ({ feel: P.opts.feel, saved: JSON.parse(localStorage.getItem('claykart.pad.opts')).feel, note: document.getElementById('feelNote').textContent, on: [...document.querySelectorAll('#optFeel button')].every((b) => !b.disabled) }));
  check('the steering feel is chosen in the controller settings (and is not for arrow buttons)', feelOff && feel.on && feel.feel === 'soft' && feel.saved === 'soft' && /^Soft/.test(feel.note), JSON.stringify(feel));
  await ana.click('#optFeel button[data-v="normal"]');
  await ana.click('#optBuzz button[data-v="full"]');
  await ana.click('#sheetClose');

  // ---- leader settings & ready ----
  await ana.click('#tracks button:has-text("Sherbet Slopes")');
  await ana.click('#sLaps button[data-v="1"]');
  await host.waitForFunction(() => Party.settings.track === 'sherbet' && Party.settings.laps === 1, null, { timeout: 5000 });
  check('leader phone picks the course and laps', true);
  // nobody can start until every phone has tapped Ready
  const gate = async () => ({
    host: await host.evaluate(() => ({
      off: document.getElementById('startRace').disabled,
      hint: document.getElementById('startHint').textContent,
      // the lobby list: the count strip and each seat's badge
      list: document.getElementById('readyCount').textContent + ' | ' + document.getElementById('readyWho').textContent,
      seats: [...document.querySelectorAll('#slots .slot.filled .slot-state')].map((e) => e.textContent).join(','),
    })),
    lead: await ana.evaluate(() => ({ off: document.getElementById('leadStart').disabled, note: document.getElementById('leadWait').textContent })),
  });
  let g = await gate();
  check('no one is ready: both start buttons are off and say who to wait for', g.host.off && g.lead.off && g.host.hint.includes('Ana and Bo') && g.lead.note.includes('you and Bo'), JSON.stringify(g));
  check('the lobby list shows nobody ready yet', g.host.list === '0 of 2 ready | Waiting for Ana and Bo' && g.host.seats === 'Not ready,Not ready', g.host.list + ' / ' + g.host.seats);
  await host.evaluate(() => App.leaderAction('start'));
  await ana.evaluate(() => send({ t: 'lead', act: 'start' }));
  await wait(400);
  check('the big screen refuses to start a race before everyone is ready', (await host.evaluate(() => App.screen)) === 'lobby' && /Waiting for/.test(await ana.textContent('#meStatus')));
  await ana.click('#readyBtn');
  await host.waitForFunction(() => Party.players[0].ready, null, { timeout: 5000 });
  await ana.waitForFunction(() => /Bo/.test(document.getElementById('leadWait').textContent) && !/you/.test(document.getElementById('leadWait').textContent), null, { timeout: 5000 }).catch(() => {});
  g = await gate();
  check('one phone ready: still waiting for the other', g.host.off && g.lead.off && g.host.hint === 'Waiting for Bo to tap Ready' && g.lead.note === 'Waiting for Bo to tap Ready', JSON.stringify(g));
  check('the lobby list marks who is ready', g.host.list === '1 of 2 ready | Waiting for Bo' && g.host.seats === '✓ Ready,Not ready', g.host.list + ' / ' + g.host.seats);
  await bo.click('#readyBtn');
  await host.waitForFunction(() => Party.list().every((p) => p.ready), null, { timeout: 5000 });
  check('ready states reach the big screen', true);
  await ana.waitForFunction(() => !document.getElementById('leadStart').disabled, null, { timeout: 5000 }).catch(() => {});
  g = await gate();
  check('everyone ready: both start buttons come on', !g.host.off && !g.lead.off && g.lead.note === '', JSON.stringify(g));
  check('the lobby list says everyone is ready', g.host.list === "2 of 2 ready | Everyone's ready: start the race!" && g.host.seats === '✓ Ready,✓ Ready', g.host.list + ' / ' + g.host.seats);
  await wait(600);
  await shot(host, 'lobby');
  await shot(ana, 'phone-lobby');

  await ana.click('#leadStart');
  await host.waitForFunction(() => App.screen === 'race' && App.race, null, { timeout: 15000 });
  await ana.waitForSelector('#v-race:not([hidden])', { timeout: 10000 });
  check('leader phone starts the race', true);
  check('two-player split screen', await host.evaluate(() => App.view.views.length === 2 && App.race.karts.length === 8));
  check('race is on Sherbet Slopes, 1 lap', await host.evaluate(() => App.race.track.id === 'sherbet' && App.race.laps === 1));
  // every shader is compiled before the race is shown (checked again once it has been driven)
  const programsAtStart = await host.evaluate(() => (window.__programs = new Set(App.renderer.info.programs.map((p) => p.id))).size);
  // hidden samples of what is otherwise first built mid-race (a shell, a bomb, its blast...)
  check('the effects built mid-race have samples ready from the start', await host.evaluate(() => App.view.fx.samples.children.length >= 6 && !App.view.fx.samples.visible));
  // run the intro and countdown with the phones' real (auto-gas) controls
  const stalls = await host.evaluate(() => {
    const r = App.race;
    let stalls = 0;
    while (r.state !== 'race') {
      Party.readControls();
      App.applyControls();
      r.update(1 / 60);
      for (const e of r.drainEvents()) if (e.type === 'stall' && !e.kart.bot) stalls++;
    }
    return stalls;
  });
  check('auto-gas phones do not flood the engine on the grid', stalls === 0, `${stalls} stalls`);

  // ---- drawing between two simulation steps ----
  // a frame shows the karts where they are a fraction of the way through the last step, and the
  // real state is back before the next step
  const smooth = await host.evaluate(
    () =>
      new Promise((done) => {
        const k = App.race.karts[0], view = App.view, upd = view.update;
        const rows = [];
        let n = 0;
        view.update = function (dt, ev) {
          const now = k._now && k._now.on ? k._now : null;
          rows.push({ a: App.alpha, drawn: k.x, was: k._was ? k._was.x : null, now: now ? now.x : k.x, on: !!now });
          return upd.call(view, dt, ev);
        };
        const draw = App.draw;
        App.draw = function (dt) {
          draw.call(App, dt);
          if (++n < 6) return;
          App.draw = draw;
          view.update = upd;
          setTimeout(() => done({ rows, applied: !!Smooth.race, x: k.x, real: rows.length ? rows[rows.length - 1].now : null }), 0);
        };
      }),
  );
  const lerped = smooth.rows.filter((r) => r.was !== null && Math.abs(r.was + (r.now - r.was) * Math.max(0, Math.min(1, r.a)) - r.drawn) < 1e-6).length;
  check('frames are drawn between two simulation steps', smooth.rows.length >= 6 && lerped === smooth.rows.length && smooth.rows.some((r) => r.on && r.a > 0 && r.a < 1 && r.now !== r.was), JSON.stringify(smooth.rows.slice(-2)));
  check('...and the real state is back once the frame is drawn', !smooth.applied && smooth.x === smooth.real, JSON.stringify({ applied: smooth.applied, x: smooth.x, real: smooth.real }));

  // ---- the frame-rate governor (fed frame times by hand) ----
  const gov = await host.evaluate(() => {
    const keep = { frame: Perf.frame, save: Perf.save, autoRes: CFG.autoRes, shadows: CFG.shadows };
    const real = Perf.frame.bind(Perf);
    Perf.frame = () => {}; // (the real loop stays out of it)
    Perf.save = () => {};
    Object.assign(CFG, { autoRes: true, shadows: true });
    const reset = () => Object.assign(Perf, { scale: 1, t: 0, slowT: 0, n: 0, calm: 0, hold: 0, from: null, capped: 0, triedShadows: false }) && (Quality.noShadows = false);
    const secs = (n, dt) => {
      for (let i = 0; i < n; i++) {
        Perf.hold = 0;
        for (let t = 0; t < 1.0001; t += dt) real(dt);
      }
      return { scale: Math.round(Perf.scale * 100) / 100, shadows: Quality.shadows(), capped: Perf.capped > 0 };
    };
    reset();
    const out = { px0: App.pxW };
    out.down2 = secs(2, 1 / 30); // two slow seconds: two steps of resolution
    out.px2 = App.pxW;
    out.down3 = secs(1, 1 / 30); // then the shadows
    out.racing = secs(8, 1 / 60); // smooth again, but somebody is steering: nothing comes back
    reset();
    out.hz50 = secs(3, 1 / 50); // a 50 Hz screen is not a slow one
    out.hz30 = secs(8, 1 / 30); // a screen that only shows 30 a second: everything is given back
    Object.assign(Perf, { frame: keep.frame, save: keep.save });
    Object.assign(CFG, { autoRes: keep.autoRes, shadows: keep.shadows });
    reset();
    App.resize(true);
    return out;
  });
  check('a stuttering screen loses resolution first, then the real-time shadows', gov.down2.scale === 0.72 && gov.down2.shadows && gov.px2 < gov.px0 && gov.down3.scale === 0.72 && !gov.down3.shadows, JSON.stringify(gov));
  check('...and gets nothing back while somebody is steering', gov.racing.scale === 0.72 && !gov.racing.shadows, JSON.stringify(gov.racing));
  check('a 50 Hz screen keeps everything; one that is no quicker with everything off gets it all back', gov.hz50.scale === 1 && gov.hz50.shadows && gov.hz30.scale === 1 && gov.hz30.shadows && gov.hz30.capped, JSON.stringify(gov));

  // ---- phone input ----
  const steerBox = await ana.locator('#steer').boundingBox();
  const cx = steerBox.x + steerBox.width / 2, cy = steerBox.y + steerBox.height / 2;
  // a small movement of the wheel is a small correction (the normal steering feel)...
  const feel0 = await ana.evaluate(() => ({ feel: P.opts.feel, on: document.querySelector('#optFeel .on') && document.querySelector('#optFeel .on').textContent }));
  check('the steering feel starts at Normal', feel0.feel === 'normal' && feel0.on === 'Normal', JSON.stringify(feel0));
  await ana.mouse.move(cx, cy);
  await ana.mouse.down();
  await ana.mouse.move(cx + 24, cy, { steps: 3 });
  await host.waitForFunction(() => Party.players[0].ctl.steer > 0.05, null, { timeout: 5000 }).catch(() => {});
  const small = { host: await host.evaluate(() => Party.players[0].ctl.steer), wheel: await ana.evaluate(() => P.dragSteer) };
  check('a small drag of the wheel steers gently', small.wheel === 0.2 && Math.abs(small.host - 0.125) < 0.006, JSON.stringify(small));
  // ...and with Direct the same drag steers a good deal more (a shorter wheel, straight through)
  await ana.evaluate(() => {
    P.opts.feel = 'direct';
    applyOpts();
  });
  await ana.mouse.move(cx + 25, cy);
  await ana.mouse.move(cx + 24, cy);
  await host.waitForFunction(() => Party.players[0].ctl.steer > 0.2, null, { timeout: 5000 }).catch(() => {});
  const direct = await host.evaluate(() => Party.players[0].ctl.steer);
  check('...and more with the Direct feel', Math.abs(direct - 24 / 90) < 0.006, `steer ${direct}`);
  await ana.evaluate(() => {
    P.opts.feel = 'normal';
    applyOpts();
  });
  // steering goes out as the finger moves, not on a timer: a slow drag arrives in many small steps
  await host.evaluate(() => {
    const p = Party.players[0], seen = (window.__steers = []);
    const pm = Party.phoneMessage;
    Party.phoneMessage = function (pid, m) {
      if (m && m.t === 'in' && this.byPid.get(pid) === p && seen[seen.length - 1] !== m.s) seen.push(m.s);
      return pm.call(this, pid, m);
    };
    window.__unwatch = () => (Party.phoneMessage = pm);
  });
  for (let x = 26; x <= 60; x += 2) {
    await ana.mouse.move(cx + x, cy);
    await wait(12);
  }
  await wait(300);
  const steps = await host.evaluate(() => (window.__unwatch(), window.__steers));
  check('a slow drag reaches the big screen in small steps, as the finger moves', steps.length >= 12 && steps.every((s, i) => i === 0 || Math.abs(s - steps[i - 1]) < 0.06), `${steps.length} steps: ${steps.join(' ')}`);
  await ana.mouse.move(cx + 140, cy, { steps: 4 });
  await host.waitForFunction(() => Party.players[0].ctl.steer > 0.6, null, { timeout: 5000 }).catch(() => {});
  check('drag steering reaches the kart', (await host.evaluate(() => Party.players[0].ctl.steer)) > 0.6, `steer ${await host.evaluate(() => Party.players[0].ctl.steer)}`);
  await ana.mouse.up();
  await host.waitForFunction(() => Math.abs(Party.players[0].ctl.steer) < 0.05, null, { timeout: 5000 }).catch(() => {});
  check('letting go centres the wheel', Math.abs(await host.evaluate(() => Party.players[0].ctl.steer)) < 0.05);
  check('auto-gas is on for phones', await host.evaluate(() => Party.players[0].ctl.gas === true));
  const drift = ana.locator('.b-drift');
  const db = await drift.boundingBox();
  await ana.mouse.move(db.x + db.width / 2, db.y + db.height / 2);
  await ana.mouse.down();
  await host.waitForFunction(() => Party.players[0].ctl.drift, null, { timeout: 5000 }).catch(() => {});
  check('holding Drift reaches the kart', await host.evaluate(() => Party.players[0].ctl.drift));
  await ana.mouse.up();
  await host.evaluate(() => {
    const k = App.race.karts[Party.players[0].kartIdx];
    k.item = 'mushroom';
    k.itemN = 1;
  });
  await ana.click('.b-item');
  await host.waitForFunction(() => App.race.karts[Party.players[0].kartIdx].item === null, null, { timeout: 5000 }).catch(() => {});
  check('Item button fires the item', await host.evaluate(() => App.race.karts[Party.players[0].kartIdx].item === null));
  // Y throws the item backwards
  await host.evaluate(() => {
    const k = App.race.karts[Party.players[0].kartIdx];
    k.item = 'green';
    k.itemN = 1;
    k.itemCooldown = 0;
  });
  await ana.click('.b-back');
  await host.waitForFunction(() => App.race.karts[Party.players[0].kartIdx].item === null, null, { timeout: 5000 }).catch(() => {});
  const thrown = await host.evaluate(() => {
    const k = App.race.karts[Party.players[0].kartIdx];
    const o = App.race.items.objects.filter((q) => q.kind === 'shell' && q.owner === k).pop();
    return o ? o.vx * Math.cos(k.head) + o.vz * Math.sin(k.head) : null;
  });
  check('Y throws the item backwards', thrown !== null && thrown < 0, `shell speed along the kart ${thrown}`);

  // ---- haptics ----
  const vibs = () => ana.evaluate(() => window.__vib.splice(0));
  await vibs();
  // (a click never cuts a jolt from the race short, so press between jolts)
  let clicked = false;
  for (let i = 0; i < 5 && !clicked; i++) {
    await ana.waitForFunction(() => performance.now() >= Buzz.until, null, { timeout: 5000 }).catch(() => {});
    await ana.click('.b-brake');
    clicked = (await vibs()).some((p) => Array.isArray(p) && p.length === 1 && p[0] <= 10);
  }
  check('a key press clicks the vibration motor', clicked);
  await host.evaluate(() => App.race.emit('wall', App.race.karts[Party.players[0].kartIdx], 20));
  await ana.waitForFunction(() => window.__vib.some((p) => Array.isArray(p) && p[0] === 68), null, { timeout: 4000 }).catch(() => {});
  const wallBuzz = await vibs();
  check('a hard wall hit jolts the phone (68 ms, then a rebound)', wallBuzz.some((p) => Array.isArray(p) && p[0] === 68 && p.length === 3), JSON.stringify(wallBuzz.slice(-3)));
  // hold Brake at speed: the phone judders with a pulse train until the kart has slowed down
  const bb = await ana.locator('.b-brake').boundingBox();
  await ana.mouse.move(bb.x + bb.width / 2, bb.y + bb.height / 2);
  await ana.mouse.down();
  await host.evaluate(() => {
    const k = App.race.karts[Party.players[0].kartIdx];
    k.vx = Math.cos(k.head) * 26;
    k.vz = Math.sin(k.head) * 26;
  });
  await ana.waitForFunction(() => window.__vib.some((p) => Array.isArray(p) && p.length >= 6), null, { timeout: 4000 }).catch(() => {});
  await ana.mouse.up();
  const judder = (await vibs()).find((p) => Array.isArray(p) && p.length >= 6);
  check('braking at speed judders the phone with a pulse train', !!judder, JSON.stringify(judder || []).slice(0, 80));
  // haptics off: the motor stays still
  await ana.evaluate(() => Buzz.setLevel('off'));
  await vibs();
  await host.evaluate(() => App.race.emit('wall', App.race.karts[Party.players[0].kartIdx], 20));
  await ana.waitForTimeout(500);
  const silent = (await vibs()).filter((p) => p !== 0 && !(Array.isArray(p) && p.length === 1 && p[0] === 0));
  check('with haptics off the phone stays still', silent.length === 0, JSON.stringify(silent));
  await ana.evaluate(() => Buzz.setLevel('full'));
  await host.waitForFunction(() => {
    const t = document.getElementById('hLap');
    return true;
  });
  await ana.waitForFunction(() => document.getElementById('hPlace').textContent !== '–', null, { timeout: 5000 });
  check('phone shows live position', /^\d(st|nd|rd|th)$/.test(await ana.textContent('#hPlace')), await ana.textContent('#hPlace'));
  await shot(host, 'split-screen');
  await shot(ana, 'phone-controller');

  // ---- drop out and come back ----
  await bo.reload();
  await host.waitForFunction(() => App.race.karts[Party.players[1].kartIdx].auto === true || Party.players[1].connected === false, null, { timeout: 8000 }).catch(() => {});
  await host.waitForFunction(() => Party.players[1] && Party.players[1].connected && !App.race.karts[Party.players[1].kartIdx].auto, null, { timeout: 15000 }).catch(() => {});
  check('a phone that reloads gets its kart back', await host.evaluate(() => Party.list().length === 2 && Party.players[1].name === 'Bo' && Party.players[1].connected && !App.race.karts[Party.players[1].kartIdx].auto));
  await bo.waitForSelector('#v-race:not([hidden])', { timeout: 10000 }).catch(() => {});
  check('rejoined phone goes straight back to the controller', await bo.isVisible('#v-race'));

  // ---- pause from a phone: anyone pauses and carries on, the race leader also gets Restart and Quit ----
  await bo.click('#plusBtn');
  await host.waitForFunction(() => App.paused, null, { timeout: 5000 }).catch(() => {});
  await ana.waitForSelector('#pauseSheet:not([hidden])', { timeout: 5000 }).catch(() => {});
  await bo.waitForSelector('#pauseSheet:not([hidden])', { timeout: 5000 }).catch(() => {});
  const menu = (ph) => ph.evaluate(() => ({ open: !$('pauseSheet').hidden, by: $('pauseBy').textContent, restart: !$('psRestart').hidden, quit: !$('psQuit').hidden, note: !$('pauseNote').hidden }));
  const pz = {
    host: await host.evaluate(() => ({ paused: App.paused, menu: !document.getElementById('scr-pause').hidden, by: document.getElementById('pauseBy').textContent })),
    ana: await menu(ana),
    bo: await menu(bo),
  };
  check('a phone that isn\'t the leader pauses the race, and every phone shows the pause menu', pz.host.paused && pz.host.menu && pz.host.by === 'Paused by Bo. Ana can restart or quit from their phone.' && pz.ana.open && pz.bo.open && pz.bo.by === 'Paused by Bo', JSON.stringify(pz));
  check('only the race leader\'s phone gets Restart and Quit', pz.ana.restart && pz.ana.quit && !pz.ana.note && !pz.bo.restart && !pz.bo.quit && pz.bo.note, JSON.stringify(pz));
  await shot(ana, 'phone-pause');
  await bo.click('#psResume');
  await host.waitForFunction(() => !App.paused, null, { timeout: 10000 }).catch(() => {});
  const closed = (ph) => ph.waitForSelector('#pauseSheet', { state: 'hidden', timeout: 10000 }).catch(() => {});
  await Promise.all([closed(ana), closed(bo)]);
  const resumed = { host: await host.evaluate(() => App.paused), ana: await ana.isVisible('#pauseSheet'), bo: await bo.isVisible('#pauseSheet') };
  check('Keep racing on a phone carries on, and the menu closes on every phone', !resumed.host && !resumed.ana && !resumed.bo, 'still paused / menu open: ' + JSON.stringify(resumed));

  // ---- a phone link that stalls without a word ----
  // Bo's link goes half-open: nothing Bo's phone sends arrives any more, and neither side is told.
  // (Bo's own watchdog is held back at first, to see the big screen's side.)
  await bo.evaluate(() => {
    P.link.send = () => {};
    P.lastPong = Infinity;
  });
  // (1.5 s of race time: on this software-rendered screen that is fifteen-odd slow frames)
  await host.waitForFunction(() => App.race.karts[Party.players[1].kartIdx].auto && Monitor.entries.some((e) => e.kind === 'input-stall'), null, { timeout: 90000, polling: 250 }).catch(() => {});
  const stall = await host.evaluate(() => {
    const e = Monitor.entries.filter((q) => q.kind === 'input-stall').pop();
    const badge = document.getElementById('healthBtn');
    return {
      auto: App.race.karts[Party.players[1].kartIdx].auto, age: Party.players[1].inputAge, ana: App.race.karts[Party.players[0].kartIdx].auto,
      msg: e && e.msg, phone: e && e.data && e.data.phone, toast: App.toastMsg && App.toastMsg.text,
      problems: Monitor.problems, badge: !badge.hidden, log: !!document.getElementById('epHealth').offsetParent,
    };
  });
  check('the big screen hands a silent phone\'s kart to the autopilot after 1.5 s', stall.auto && stall.age > 1.5 && !stall.ana, JSON.stringify(stall));
  check('...tells the room and logs it, with what the phone last said it was doing', /^P2 Bo: no signal from the phone/.test(stall.msg) && stall.toast === stall.msg && !!stall.phone && !!stall.phone.pad && stall.phone.pad.steer === 'drag', JSON.stringify(stall));
  check('...but the health log stays out of sight (no ⚠ badge, no log in the Edit Panel) unless developer mode is on', stall.problems > 0 && !stall.badge && !stall.log, JSON.stringify(stall));
  // now Bo's phone notices its pings go unanswered: it rebuilds the link and takes the kart back
  await bo.evaluate(() => (P.lastPong = performance.now()));
  await host.waitForFunction(() => Party.players[1].connected && !App.race.karts[Party.players[1].kartIdx].auto && Monitor.entries.some((e) => e.kind === 'phone-relink'), null, { timeout: 30000 }).catch(() => {});
  const relink = await host.evaluate(() => ({ auto: App.race.karts[Party.players[1].kartIdx].auto, connected: Party.players[1].connected, log: Monitor.entries.filter((e) => /relink|back|connect/.test(e.kind)).map((e) => `${e.kind}: ${e.msg}`) }));
  check('the phone rebuilds its link by itself and Bo drives again', !relink.auto && relink.connected && relink.log.some((l) => /^phone-relink: P2 Bo's phone: No answer from the big screen for \d+\.\d s: reconnected$/.test(l)), JSON.stringify(relink));
  await bo.waitForSelector('#overlay', { state: 'hidden', timeout: 10000 }).catch(() => {});
  check('...with its controller back on screen', (await bo.isVisible('#v-race')) && !(await bo.isVisible('#overlay')));

  // by now the race has been driven, paused, restarted on and thrown things in: nothing had to be
  // compiled along the way
  const compiled = await host.evaluate(() => {
    // (what a late shader is used by says what the warm-up missed)
    const late = App.renderer.info.programs.filter((p) => !window.__programs.has(p.id));
    return late.map((p) => {
      const users = new Set();
      App.view.world.scene.traverse((o) => {
        for (const m of [].concat(o.material || [])) {
          const mp = App.renderer.properties.get(m);
          if (mp && mp.currentProgram === p) users.add(`${o.name || o.type}/${m.type}${m.transparent ? '/transparent' : ''}`);
        }
      });
      return `${p.name} (${[...users].slice(0, 3).join(', ') || 'no material in the race scene'})`;
    });
  });
  check('no shader was compiled after the race started', compiled.length === 0, `${programsAtStart} at the start, then: ${compiled.join('; ')}`);

  // ---- finish ----
  // (the autopilot drives everyone home in slices, with a breather after each, so the big screen
  // keeps answering the phones)
  for (let i = 0; i < 300; i++) {
    const done = await host.evaluate(() => {
      const r = App.race;
      if (!r || r.state === 'done') return true;
      for (const k of r.karts) if (!k.finished) r.setAutopilot(k, true);
      const t0 = performance.now();
      while (r.state !== 'done' && performance.now() - t0 < 600) r.update(1 / 60);
      return r.state === 'done';
    });
    if (done) break;
    await wait(1000); // (a frame here takes about a second)
  }
  // (only the race counts: on a slow machine the lobby can stall the big screen for ten seconds before it,
  // and a phone that hears nothing for that long rightly rebuilds its link)
  check('the phones kept their links while the race was driven home', await host.evaluate(() => {
    const kinds = Monitor.entries.map((e) => e.kind);
    return Monitor.entries.slice(kinds.lastIndexOf('race-start') + 1).filter((e) => e.kind === 'phone-relink').length === 1;
  }));
  await host.waitForFunction(() => App.screen === 'results', null, { timeout: 40000 });
  const res = await host.evaluate(() => ({ rows: App.lastResults.length, races: Save.data.races, paid: App.lastResults.filter((r) => r.slot >= 0).map((r) => [r.slot, r.earned, Save.wallet(Party.players[r.slot]).coins]) }));
  check('results with every racer', res.rows === 8, JSON.stringify(res));
  check('race coins go into each racer\'s own wallet', res.races === 1 && res.paid.length === 2 && res.paid.every(([slot, earned, coins]) => coins >= walletsAfter[slot] + earned), JSON.stringify(res.paid));
  await ana.waitForSelector('#v-results:not([hidden])', { timeout: 10000 });
  check('phones show their result', /\d(st|nd|rd|th)/.test(await ana.textContent('#rPlace')));
  check('leader phone gets the next-race buttons', await ana.isVisible('#rLead'));
  await wait(800);
  await shot(host, 'results');
  // a phone that reconnects while the results are up keeps its seat and gets its result again
  await bo.reload();
  await bo.waitForSelector('#v-results:not([hidden])', { timeout: 15000 }).catch(() => {});
  const seat = await host.evaluate(() => ({ name: Party.players[1] && Party.players[1].name, connected: Party.players[1] && Party.players[1].connected, racers: Party.list().length }));
  check('a phone that reconnects during the results keeps its seat and gets its result back', seat.name === 'Bo' && seat.connected && seat.racers === 2 && (await bo.isVisible('#v-results')) && /\d(st|nd|rd|th)/.test(await bo.textContent('#rPlace')), JSON.stringify(seat));

  // ---- audio: every effect, song and engine voice plays without errors ----
  const audioErr = await host.evaluate(() => {
    try {
      Sound.init();
      for (const k in SFX) Sound.play(k);
      for (const k in SONGS) {
        Sound.playSong(k);
        Sound.schedule();
      }
      for (let i = 0; i < 4; i++) {
        Engines.set(i, true, 0.5, i % 2 === 0);
        Engines.wind(i, 1, 0.5);
      }
      Engines.plane(0.8, 1.1);
      Engines.silence();
      Sound.playSong('results');
      return Sound.ctx ? '' : 'no audio context';
    } catch (e) {
      return e.message;
    }
  });
  check('synthesized audio plays', audioErr === '', audioErr);

  // ---- Edit Panel ----
  await host.keyboard.press('Tab');
  check('Tab opens the Edit Panel', await host.isVisible('#editPanel'));
  await host.fill('#cfg-topSpeed-n', '33');
  await host.dispatchEvent('#cfg-topSpeed-n', 'change');
  check('sliders change parameters live', await host.evaluate(() => CFG.topSpeed === 33));
  await host.click('#epPresets button:has-text("Ice Rink")');
  check('presets apply', await host.evaluate(() => CFG.grip === PRESETS['Ice Rink'].grip && CFG.topSpeed === CFG_DEFAULTS.topSpeed));
  check('tweaks persist in the browser', await host.evaluate(() => JSON.parse(localStorage.getItem('claykart.params.v1')).grip === PRESETS['Ice Rink'].grip));
  await host.click('#epClose');

  // ---- the next race also waits for everyone (Bo steps away to change karts) ----
  await host.evaluate(() => {
    Party.players[1].ready = false;
    Party.changed();
  });
  await ana.waitForFunction(() => document.querySelector('[data-lead="again"]').disabled, null, { timeout: 5000 }).catch(() => {});
  const resGate = await host.evaluate(() => ({ next: document.getElementById('resNext').disabled, again: document.getElementById('resAgain').disabled, hint: document.getElementById('resultsWait').textContent }));
  check('results: Next course and Race again wait for everyone', resGate.next && resGate.again && resGate.hint === 'Waiting for Bo to tap Ready' && (await ana.evaluate(() => document.querySelector('[data-lead="next"]').disabled && document.getElementById('rReady').textContent === 'Waiting for Bo to tap Ready')), JSON.stringify(resGate));
  await host.evaluate(() => {
    Party.players[1].ready = true;
    Party.changed();
  });
  await ana.waitForFunction(() => !document.querySelector('[data-lead="again"]').disabled, null, { timeout: 5000 }).catch(() => {});

  // ---- race again from the leader phone; restart it and quit to the lobby from the phone ----
  await ana.click('[data-lead="again"]');
  await host.waitForFunction(() => App.screen === 'race', null, { timeout: 10000 });
  check('leader phone restarts from the results', true);
  // straight on from the results: everyone lines up in the order they finished, against the same bots
  const regrid = await host.evaluate(() => {
    const lined = App.race.karts.filter((k) => !k.ghost).sort((a, b) => a.gridSlot - b.gridSlot).map((k) => k.name);
    window.__grid = lined.join();
    return { finished: App.lastResults.map((r) => r.name), lined };
  });
  check('race again: everyone lines up in the order they finished, against the same bots', regrid.lined.join() === regrid.finished.join(), JSON.stringify(regrid));
  await host.keyboard.press('Escape');
  await host.waitForSelector('#scr-pause:not([hidden])', { timeout: 5000 });
  check('Esc pauses the race', await host.evaluate(() => App.paused));
  await ana.waitForSelector('#pauseSheet:not([hidden])', { timeout: 5000 }).catch(() => {});
  check('a pause on the big screen opens the pause menu on the phones too', (await ana.isVisible('#pauseSheet')) && (await ana.textContent('#pauseBy')) === 'The race is paused');
  await host.evaluate(() => (window.__lastRace = App.race));
  await ana.click('#psRestart');
  await host.waitForFunction(() => App.screen === 'race' && App.race && App.race !== window.__lastRace && !App.paused, null, { timeout: 20000 }).catch(() => {});
  await Promise.all([closed(ana), closed(bo)]);
  const restarted = { host: await host.evaluate(() => App.race !== window.__lastRace && !App.paused && App.race.raceTime < 5), ana: await ana.isVisible('#pauseSheet'), bo: await bo.isVisible('#pauseSheet'), anaRacing: await ana.isVisible('#v-race') };
  check('the leader restarts the race from the phone\'s pause menu', restarted.host && !restarted.ana && !restarted.bo && restarted.anaRacing, JSON.stringify(restarted));
  const regrid2 = await host.evaluate(() => App.race.karts.filter((k) => !k.ghost).sort((a, b) => a.gridSlot - b.gridSlot).map((k) => k.name).join());
  check('a restart lines up just as the race did', regrid2 === (await host.evaluate(() => window.__grid)), regrid2);
  await ana.click('#plusBtn');
  await ana.waitForSelector('#pauseSheet:not([hidden])', { timeout: 10000 }).catch(() => {});
  await ana.click('#psQuit');
  await host.waitForFunction(() => App.screen === 'lobby', null, { timeout: 10000 }).catch(() => {});
  await Promise.all([ana, bo].map((ph) => ph.waitForSelector('#v-lobby:not([hidden])', { timeout: 10000 }).catch(() => {})));
  const quit = { host: await host.evaluate(() => App.screen === 'lobby' && Party.list().length === 2), ana: await ana.isVisible('#v-lobby'), bo: await bo.isVisible('#v-lobby'), menu: await ana.isVisible('#pauseSheet') };
  check('quit from the leader\'s phone takes everyone back to the lobby, still seated', quit.host && quit.ana && quit.bo && !quit.menu, JSON.stringify(quit));

  // ---- the point-to-point mountain run ----
  const cards = await host.evaluate(() => [...document.querySelectorAll('#trackPick .track-b')].map((b) => ({ id: b.dataset.track, pips: b.querySelectorAll('.pips b.on').length, text: b.textContent })));
  check('lobby lists all six courses', cards.map((c) => c.id).join() === 'meadow,sherbet,magma,mount,fablefair,bluedive', cards.map((c) => c.id).join());
  check('course cards show difficulty, and laps or sections', cards.map((c) => c.pips).join() === '1,2,3,4,3,4' && /\d laps?/.test(cards[0].text) && /Point-to-point/.test(cards[3].text) && /3 sections/.test(cards[3].text) && /Point-to-point/.test(cards[4].text) && /3 laps/.test(cards[4].text) && /Point-to-point/.test(cards[5].text) && /4 sections/.test(cards[5].text), cards.map((c) => c.text).join(' | '));
  check('leader phone lists all six courses', (await ana.locator('#tracks button').count()) === 6);
  const phoneKinds = await ana.evaluate(() => [...document.querySelectorAll('#tracks button')].map((b) => b.textContent));
  check('the phone list calls the runs point-to-point: 3 sections on the mountain, 3 laps on Fable Fair, 4 sections on the dive', /Point-to-point · 3 sections/.test(phoneKinds[3]) && /Point-to-point · 3 laps/.test(phoneKinds[4]) && /Point-to-point · 4 sections/.test(phoneKinds[5]), phoneKinds.join(' | '));
  await ana.click('#tracks button:has-text("Mount Wobble")');
  await host.waitForFunction(() => Party.settings.track === 'mount', null, { timeout: 5000 });
  await ana.waitForFunction(() => [...document.querySelectorAll('#sLaps button')].every((b) => b.disabled), null, { timeout: 5000 }).catch(() => {});
  const lapsOff = (sel) => [...document.querySelectorAll(sel)].every((b) => b.disabled);
  check('laps are disabled for a point-to-point run (phone and big screen)', (await ana.evaluate(lapsOff, '#sLaps button')) && (await host.evaluate(lapsOff, '#optLaps button')));
  await ana.click('#leadStart');
  await host.waitForFunction(() => App.screen === 'race' && App.race && App.race.track.id === 'mount', null, { timeout: 30000 });
  check('one run in three sections, after the cargo-plane drop', await host.evaluate(() => App.race.p2p && App.race.laps === 1 && App.race.sections.length === 3 && App.race.opts.intro === 4.6));
  await host.evaluate(() => {
    const r = App.race;
    while (r.state !== 'race') {
      Party.readControls();
      App.applyControls();
      r.update(1 / 60);
    }
  });
  await ana.waitForFunction(() => document.getElementById('hLap').textContent === 'Section 1/3', null, { timeout: 30000 }).catch(() => {});
  check('phone HUD shows the section', (await ana.textContent('#hLap')) === 'Section 1/3', await ana.textContent('#hLap'));
  await host.evaluate(() => EditPanel.skip()); // on to the next checkpoint
  await ana.waitForFunction(() => document.getElementById('hLap').textContent === 'Section 2/3', null, { timeout: 30000 }).catch(() => {});
  check('phone HUD follows the sections', (await ana.textContent('#hLap')) === 'Section 2/3', await ana.textContent('#hLap'));
  check('the music follows the section', await host.evaluate(() => App.music === 'mount2'));
  await shot(ana, 'phone-sections');
  await host.keyboard.press('Escape');
  await host.waitForSelector('#scr-pause:not([hidden])', { timeout: 10000 });
  await host.click('#pauseQuit');
  await host.waitForFunction(() => App.screen === 'lobby', null, { timeout: 10000 });

  // ---- Fable Fair: one road in three laps, each with its own song and title card ----
  await ana.click('#tracks button:has-text("Fable Fair")');
  await host.waitForFunction(() => Party.settings.track === 'fablefair', null, { timeout: 5000 });
  check('laps are fixed for Fable Fair too (three laps along one road)', (await ana.evaluate(lapsOff, '#sLaps button')) && (await host.evaluate(lapsOff, '#optLaps button')));
  await ana.click('#leadStart');
  await host.waitForFunction(() => App.screen === 'race' && App.race && App.race.track.id === 'fablefair', null, { timeout: 30000 });
  await host.evaluate(() => {
    const r = App.race;
    while (r.state !== 'race') {
      Party.readControls();
      App.applyControls();
      r.update(1 / 60);
    }
  });
  await ana.waitForFunction(() => document.getElementById('hLap').textContent === 'Lap 1/3', null, { timeout: 30000 }).catch(() => {});
  check('Fable Fair: the phone counts laps, lap 1 plays the music box', (await ana.textContent('#hLap')) === 'Lap 1/3' && (await host.evaluate(() => App.music === 'fable1')), await ana.textContent('#hLap'));
  await host.evaluate(() => EditPanel.skip());
  await ana.waitForFunction(() => document.getElementById('hLap').textContent === 'Lap 2/3', null, { timeout: 30000 }).catch(() => {});
  await wait(400);
  const lap2 = await host.evaluate(() => ({ music: App.music, cards: [...App.view.banners.values()].map((b) => `${b.text}/${b.sub}`) }));
  check('Fable Fair: lap 2 has its own song and a title card with the lap name', (await ana.textContent('#hLap')) === 'Lap 2/3' && lap2.music === 'fable2' && lap2.cards.includes('LAP 2/DESERT MIRAGE'), JSON.stringify(lap2));
  await shot(host, 'fablefair-lap2');
  await host.evaluate(() => EditPanel.skip());
  await ana.waitForFunction(() => document.getElementById('hLap').textContent === 'Lap 3/3', null, { timeout: 30000 }).catch(() => {});
  await wait(400);
  const lap3 = await host.evaluate(() => ({ music: App.music, cards: [...App.view.banners.values()].map((b) => `${b.text}/${b.sub}`) }));
  check('Fable Fair: the last lap has its own song and a FINAL LAP card', (await ana.textContent('#hLap')) === 'Lap 3/3' && lap3.music === 'fable3' && lap3.cards.includes('FINAL LAP!/DREAM SKYWAY'), JSON.stringify(lap3));
  await shot(host, 'fablefair-lap3');
  await host.keyboard.press('Escape');
  await host.waitForSelector('#scr-pause:not([hidden])', { timeout: 10000 });
  await host.click('#pauseQuit');
  await host.waitForFunction(() => App.screen === 'lobby', null, { timeout: 10000 });

  // ---- Big Blue Dive: four sections, each with its own song and title card, a loop, the chase ----
  await ana.click('#tracks button:has-text("Big Blue Dive")');
  await host.waitForFunction(() => Party.settings.track === 'bluedive', null, { timeout: 5000 });
  await ana.click('#leadStart');
  await host.waitForFunction(() => App.screen === 'race' && App.race && App.race.track.id === 'bluedive', null, { timeout: 30000 });
  await host.evaluate(() => {
    const r = App.race;
    while (r.state !== 'race') {
      Party.readControls();
      App.applyControls();
      r.update(1 / 60);
    }
  });
  await ana.waitForFunction(() => document.getElementById('hLap').textContent === 'Section 1/4', null, { timeout: 30000 }).catch(() => {});
  check('Big Blue Dive: one run in four sections, the beach plays the steel pan', (await ana.textContent('#hLap')) === 'Section 1/4' && (await host.evaluate(() => App.race.p2p && App.race.sections.length === 4 && App.music === 'dive1')), await ana.textContent('#hLap'));
  const diveSecs = [
    ['Section 2/4', 'dive2', 'SECTION 2/OCEAN SURFACE'],
    ['Section 3/4', 'dive3', 'SECTION 3/CORAL REEF'],
    ['Section 4/4', 'dive4', 'FINAL SECTION!/DEEP SEA'],
  ];
  for (const [hud, song, card] of diveSecs) {
    await host.evaluate(() => EditPanel.skip());
    await ana.waitForFunction((t) => document.getElementById('hLap').textContent === t, hud, { timeout: 30000 }).catch(() => {});
    await wait(400);
    const got = await host.evaluate(() => ({ music: App.music, cards: [...App.view.banners.values()].map((b) => `${b.text}/${b.sub}`) }));
    check(`Big Blue Dive: ${hud.toLowerCase()} has its own song and title card`, (await ana.textContent('#hLap')) === hud && got.music === song && got.cards.includes(card), JSON.stringify(got));
  }
  await shot(host, 'bluedive-deep');
  // the double loop through the whale's ribs: onto the rail, upside down (camera and all), out again
  await host.evaluate(() => {
    const r = App.race, k = r.humans[0], lp = r.track.loops[1], p = r.track.main.point(lp.s0 - 8, 0);
    const was = k.lastMainS;
    k.setPos(p.x, p.y + 0.05, p.z, p.head);
    k.lastMainS = was;
    k.teleported = true;
    k.vx = Math.cos(p.head) * 24;
    k.vz = Math.sin(p.head) * 24;
    window.__loop = { on: false, flipped: false };
    const tick = () => {
      if (App.race !== r) return;
      if (k.loop) window.__loop.on = true;
      if (k.loop && App.view.views[0].cam.up.y < -0.5) window.__loop.flipped = true;
      requestAnimationFrame(tick);
    };
    tick();
  });
  // (nobody holds the gas, so it crawls round at half speed, and a slow headless renderer slows
  // the race clock down too: give it time)
  await host.waitForFunction(() => window.__loop.on && !App.race.humans[0].loop, null, { timeout: 60000 }).catch(() => {});
  const loopRun = await host.evaluate(() => {
    const k = App.race.humans[0];
    return { ...window.__loop, past: k.lastMainS > App.race.track.loops[1].s1 - 1, onLoop: !!k.loop, lu: k.loop ? Math.round(k.lu) : null, raceTime: +App.race.raceTime.toFixed(1) };
  });
  check('Big Blue Dive: the double loop is driven upside down, the camera turning over with the kart, and left again', loopRun.on && loopRun.flipped && loopRun.past && !loopRun.onLoop, JSON.stringify(loopRun));
  // the chase: the Leviathan wakes behind the player, with a warning and the chase song
  await host.evaluate(() => {
    const r = App.race, k = r.humans[0], sv = r.items.hazards.find((h) => h.kind === 'serpent'), p = r.track.main.point(sv.s + 3, 0);
    const was = k.lastMainS;
    k.setPos(p.x, p.y + 0.05, p.z, p.head);
    k.lastMainS = was;
    k.teleported = true;
    k.vx = Math.cos(p.head) * 20;
    k.vz = Math.sin(p.head) * 20;
  });
  await host.waitForFunction(() => App.race.items.hazards.some((h) => h.kind === 'serpent' && h.mode === 'chase'), null, { timeout: 10000 }).catch(() => {});
  await wait(600);
  const chase = await host.evaluate(() => ({ mode: App.race.items.hazards.find((h) => h.kind === 'serpent').mode, music: App.music, cards: [...App.view.banners.values()].map((b) => b.text) }));
  check('Big Blue Dive: the Leviathan wakes behind the player, with a warning, and the chase song cuts in', chase.mode === 'chase' && chase.music === 'dive5' && chase.cards.includes("IT'S AWAKE!"), JSON.stringify(chase));
  await shot(host, 'bluedive-chase');
  await host.keyboard.press('Escape');
  await host.waitForSelector('#scr-pause:not([hidden])', { timeout: 10000 });
  await host.click('#pauseQuit');
  await host.waitForFunction(() => App.screen === 'lobby', null, { timeout: 10000 });

  // ---- a solo garage purchase on the big screen ----
  const boCoins = await host.evaluate(() => Save.wallet(Party.players[1]).coins);
  await host.evaluate(() => {
    Save.wallet(Party.players[0]).coins = 500;
    Save.persist();
  });
  await host.click('#slots .slot:nth-child(1) .slot-acts button:has-text("Garage")');
  await host.waitForFunction(() => App.screen === 'garage', null, { timeout: 5000 });
  await host.click('#garageTabs .tab:has-text("Kart")');
  await host.click('#garageParts .part:has-text("Comet Sled")');
  check('big-screen garage buys and fits a kart body from that racer\'s wallet', await host.evaluate((bc) => Save.owns(Save.wallet(Party.players[0]), 'body', 'rocket') && Party.players[0].config.body === 'rocket' && Save.wallet(Party.players[0]).coins === 320 && Save.wallet(Party.players[1]).coins === bc && !Save.owns(Save.wallet(Party.players[1]), 'body', 'rocket'), boCoins));
  await wait(500);
  await shot(host, 'garage');
  await ana.waitForFunction(() => document.querySelector('#bank').textContent === '320', null, { timeout: 5000 }).catch(() => {});
  check('the phone sees its new balance, the other phone keeps its own', (await ana.textContent('#bank')) === '320' && (await bo.textContent('#bank')) === String(boCoins), `${await ana.textContent('#bank')} / ${await bo.textContent('#bank')}`);

  // ---- the health log ----
  // script errors on a phone and on the big screen go into it too
  await bo.evaluate((tag) => phoneError(tag + ' on a phone', 'Error: ' + tag), PLANTED);
  await host.evaluate((tag) => window.dispatchEvent(new ErrorEvent('error', { message: tag + ' on the big screen', filename: 'e2e', lineno: 1 })), PLANTED);
  await host.waitForFunction(() => Monitor.entries.some((e) => e.kind === 'phone-error'), null, { timeout: 5000 }).catch(() => {});
  const kinds = await host.evaluate(() => Monitor.entries.map((e) => e.kind));
  check('script errors on a phone and on the big screen go into the health log', kinds.includes('phone-error') && kinds.includes('exception'), kinds.join());
  check('every race is summed up in the log, the abandoned ones too', kinds.includes('race-start') && kinds.includes('race-end') && kinds.includes('race-restart') && kinds.includes('race-quit'), kinds.join());
  // developer mode (off by default) is what shows the log: its switch is in the Edit Panel
  await host.click('#editToggle');
  const dev0 = await host.evaluate(() => ({ dev: Monitor.dev, stored: localStorage.getItem('claykart.dev.v1'), log: !!document.getElementById('epHealth').offsetParent, badge: !document.getElementById('healthBtn').hidden, on: document.getElementById('epDev').checked, switch: !!document.getElementById('epDev').offsetParent }));
  check('developer mode is off by default: the switch is in the Edit Panel, the health log and the ⚠ badge are not shown', !dev0.dev && !dev0.stored && !dev0.log && !dev0.badge && !dev0.on && dev0.switch, JSON.stringify(dev0));
  await host.click('#epDev');
  await host.waitForSelector('#epHealthList li', { timeout: 5000 }).catch(() => {});
  const dev1 = await host.evaluate(() => ({ dev: Monitor.dev, stored: localStorage.getItem('claykart.dev.v1'), log: !!document.getElementById('epHealth').offsetParent, badge: document.getElementById('healthBtn').hidden ? '' : document.getElementById('healthBtn').textContent }));
  check('switching developer mode on shows the health log and the ⚠ badge, and the browser remembers it', dev1.dev && dev1.log && /^⚠ \d+$/.test(dev1.badge) && dev1.stored === 'true', JSON.stringify(dev1));
  await host.click('#epClose');
  await host.click('#healthBtn');
  await host.waitForSelector('#epHealthList li', { timeout: 5000 }).catch(() => {});
  const listed = await host.evaluate(() => ({ open: EditPanel.open, items: [...document.querySelectorAll('#epHealthList li')].map((li) => li.textContent) }));
  check('the ⚠ badge opens the health log in the Edit Panel', listed.open && listed.items.some((t) => /P2 Bo: no signal from the phone/.test(t)), JSON.stringify(listed.items.slice(0, 3)));
  await shot(host, 'health-log');
  await host.click('#epClose');
  await wait(3500); // (saved to the browser at most every 3 s, sent to the server after 1.5 s)
  check('the health log is kept in the browser', await host.evaluate(() => JSON.parse(localStorage.getItem('claykart.health.v1')).entries.some((e) => e.kind === 'phone-error')));
  const file = healthLog();
  const filed = file.map((e) => e.kind);
  check('the party server appends the problems to logs/health.jsonl', ['input-stall', 'phone-relink', 'phone-error', 'exception', 'race-restart', 'race-quit'].every((k) => filed.includes(k)) && file.every((e) => e.at && e.level && e.msg && e.from) && !filed.includes('race-start'), filed.join());
  // switched off again, the log is hidden (but goes on being kept), and so is the note on the results
  await host.click('#editToggle');
  await host.click('#epDev');
  const dev2 = await host.evaluate(() => ({ dev: Monitor.dev, stored: localStorage.getItem('claykart.dev.v1'), log: !!document.getElementById('epHealth').offsetParent, badge: !document.getElementById('healthBtn').hidden, entries: Monitor.entries.length }));
  check('switching developer mode off hides the health log and the ⚠ badge again, but the entries are kept', !dev2.dev && dev2.stored === 'false' && !dev2.log && !dev2.badge && dev2.entries > 5, JSON.stringify(dev2));
  const note = await host.evaluate(() => {
    const end = () => {
      Monitor.race = { track: 'meadow', start: performance.now() - 3000, problems: ['stuck'], hitches: 0, frames: 30, worstFrame: 0.02, silent: new Set(), worstGap: {} };
      return Monitor.raceEnd({ track: { def: { name: 'Test course' } }, raceTime: 1, timedOut: false, humans: [] });
    };
    const off = end();
    Monitor.setDev(true);
    const on = end();
    Monitor.setDev(false);
    return { off, on };
  });
  check('the results mention the health log only in developer mode', note.off === '' && /^⚠ 1 problem this race went into the health log/.test(note.on), JSON.stringify(note));
} catch (e) {
  check('test run completed without exceptions', false, e.message);
} finally {
  check('no page errors', errors.length === 0, errors.slice(0, 5).join(' | '));
  await browser.close();
  server.kill();
  fs.rmSync(logDir, { recursive: true, force: true });
  if (serverErr) console.log('server stderr:', serverErr);
}

const failed = results.filter((r) => !r).length;
console.log(`\n${results.length - failed}/${results.length} checks passed`);
process.exit(failed ? 1 : 0);
