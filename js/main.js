import { createShot, planKeeper, resolveShot, scoreGoal } from './physics.js';
import { LEVELS, LIVES, SHOTS, endlessDifficulty, setupShot, stars } from './levels.js';
import { audio } from './audio.js';
import { bindSwipe } from './input.js';

const $ = (s) => document.querySelector(s);
const KEY = 'rigori-e-punizioni';
const save = { stars: [], best: { penalty: 0, freekick: 0 }, muted: false, seen: false };
try { const s = JSON.parse(localStorage.getItem(KEY)); if (s) Object.assign(save, s, { best: { ...save.best, ...s.best } }); } catch { /* salvataggio assente o illeggibile */ }
const store = () => { try { localStorage.setItem(KEY, JSON.stringify(save)); } catch { /* navigazione privata */ } };
const vibrate = (p) => navigator.vibrate?.(p);

let world, run = null, shotTimer = 0, canShoot = false, paused = false;

const TEXT = {
  goal: ['GOL!', ''], save: ['PARATA', 'Il portiere ci arriva.'], post: ['PALO!', 'Questione di centimetri.'], bar: ['TRAVERSA!', 'Questione di centimetri.'],
  over: ['ALTA', 'Troppo sopra: chiudi lo swipe più in basso.'], wide: ['FUORI', 'Chiudi lo swipe dentro la porta.'], wall: ['BARRIERA', 'Aggirala con uno swipe curvo o scavalcala piano.'],
};

function show(id) {
  for (const s of document.querySelectorAll('.screen')) s.hidden = s.id !== id;
  $('#hud').hidden = !(id === null || id === 'pause'); $('#shade').hidden = id === null;
}

function home() {
  run = null; canShoot = false; paused = false; $('#call').className = ''; $('#hint').hidden = true;
  $('#best-penalty').textContent = save.best.penalty; $('#best-freekick').textContent = save.best.freekick;
  const next = nextLevel(); $('#career-sub').textContent = next < LEVELS.length ? `Livello ${next + 1}: ${LEVELS[next].name}` : 'Completata: rigioca per le stelle';
  world.place(setupShot('penalty', 0.4), LEVELS[Math.min(next, LEVELS.length - 1)].theme); show('home');
}
const nextLevel = () => { const i = LEVELS.findIndex((_, k) => !save.stars[k]); return i < 0 ? LEVELS.length : i; };

function levels() {
  const open = nextLevel();
  $('#level-list').replaceChildren(...LEVELS.map((l, i) => {
    const li = document.createElement('li'), b = document.createElement('button'), locked = i > open, st = save.stars[i] || 0;
    const kinds = l.kinds.length > 1 ? 'Rigori e punizioni' : l.kinds[0] === 'penalty' ? 'Rigori' : 'Punizioni';
    b.disabled = locked; b.innerHTML = `<b class="n">${i + 1}</b><span><strong>${l.name}</strong><small>${kinds}, ${l.need} gol su ${SHOTS}</small></span><i aria-label="${locked ? 'Bloccato' : `${st} stelle su 3`}">${locked ? 'Bloccato' : '★'.repeat(st) + '<u>' + '★'.repeat(3 - st) + '</u>'}</i>`;
    b.onclick = () => start({ mode: 'career', level: i }); li.append(b); return li;
  }));
  show('levels'); $('#level-list').children[Math.min(open, LEVELS.length - 1)].scrollIntoView({ block: 'center' });
}

function start(o) {
  audio.unlock(); run = { goals: 0, streak: 0, points: 0, results: [], misses: 0, n: 0, ...o };
  show(null); next();
}

function next() {
  const L = LEVELS[run.level], career = run.mode === 'career';
  const kind = career ? L.kinds[run.n % L.kinds.length] : run.mode;
  const d = career ? L.d : endlessDifficulty(run.goals);
  run.setup = setupShot(kind, d);
  world.place(run.setup, career ? L.theme : d < 0.3 ? 'day' : d < 0.6 ? 'sunset' : 'night');
  hud(); $('#call').className = ''; canShoot = true; shotTimer = 0; audio.whistle();
  const h = $('#hint');
  if (!save.seen && run.n === 0) { h.hidden = false; $('#hint p').textContent = 'Fai uno swipe dalla palla verso la porta'; placeHint(); }
  else if (career && run.n === 0) flash(L.tip); else if (kind === 'freekick' && !save.seenFk) { save.seenFk = true; store(); flash('Swipe curvo per aggirare la barriera'); }
}
function placeHint() { const a = world.toScreen({ ...run.setup.ball, y: 0.1 }), b = world.toScreen({ x: 2.2, y: 1.5, z: 0 }), s = $('#finger').style; s.setProperty('--x0', `${a.x}px`); s.setProperty('--y0', `${a.y}px`); s.setProperty('--x1', `${b.x}px`); s.setProperty('--y1', `${b.y}px`); }
let flashId; function flash(t) { const f = $('#flash'); f.textContent = t; f.classList.add('on'); clearTimeout(flashId); flashId = setTimeout(() => f.classList.remove('on'), 2600); }

function hud() {
  const s = run.setup, career = run.mode === 'career';
  $('#title').textContent = career ? LEVELS[run.level].name : run.mode === 'penalty' ? 'Serie di rigori' : 'Serie di punizioni';
  $('#points').textContent = run.points;
  const total = career ? SHOTS : LIVES, list = career ? run.results : Array(run.misses).fill(false);
  $('#pips').innerHTML = Array.from({ length: total }, (_, i) => `<i class="${i in list ? (list[i] ? 'ok' : 'ko') : ''}"></i>`).join('');
  $('#pips').setAttribute('aria-label', career ? `${run.goals} gol, ${run.n} tiri su ${SHOTS}` : `${run.misses} errori su ${LIVES}`);
  $('#target').textContent = career ? `${run.goals}/${LEVELS[run.level].need} gol` : `${run.goals} gol`;
  $('#dist').textContent = `${Math.round(s.dist)} m`;
  const w = $('#wind'); w.hidden = Math.abs(s.wind) < 0.05;
  if (!w.hidden) { w.querySelector('b').style.transform = `scaleX(${Math.sign(s.wind)})`; w.querySelector('span').textContent = `${Math.round(Math.abs(s.wind) * 12)} km/h`; w.setAttribute('aria-label', `Vento verso ${s.wind > 0 ? 'destra' : 'sinistra'}`); }
}

function shoot(sw) {
  canShoot = false; $('#hint').hidden = true; $('#flash').classList.remove('on'); audio.unlock();
  if (!save.seen) { save.seen = true; store(); }
  const s = run.setup, shot = createShot({ ball: s.ball, target: world.goalPoint(sw.end.x, sw.end.y), power: sw.power, bend: sw.bend, kind: s.kind, wind: s.wind });
  const plan = planKeeper(shot, world.swayX(), s.skill), out = resolveShot(shot, s.wall, plan);
  world.kick(shot, out, plan, (ev) => {
    if (ev === 'kick') { audio.kick(sw.power); vibrate(12); audio.swell(0.12, 0.3); }
    if (ev === 'net') audio.net();
    if (ev === 'impact') result(shot, out);
  });
}

function result(shot, out) {
  const goal = out.result === 'goal'; run.n++; run.results.push(goal);
  let [title, sub] = TEXT[out.result];
  if (goal) {
    run.goals++; run.streak++; const sc = scoreGoal(shot, out, run.streak); run.points += sc.points;
    if (out.topCorner) title = 'ALL’INCROCIO!';
    sub = `+${sc.points}${sc.bonus.length ? ', ' + sc.bonus.join(', ') : ''}${sc.mult > 1 ? ` (serie x${sc.mult})` : ''}`;
    audio.swell(0.6, 1.5); vibrate([30, 40, 60]);
  } else { run.streak = 0; run.misses++; if (out.result === 'post' || out.result === 'bar') audio.post(); else if (out.result === 'save' || out.result === 'wall') audio.thud(); audio.swell(0.2, 0.6); }
  $('#call strong').textContent = title; $('#call span').textContent = sub; $('#call small').textContent = `${Math.round(shot.speed * 3.6)} km/h`; $('#call').className = `on ${goal ? 'goal' : 'miss'}`;
  hud(); shotTimer = goal ? 2.7 : 2.1;
}

function advance() {
  shotTimer = 0;
  if (run.mode === 'career' ? run.n >= SHOTS : run.misses >= LIVES) finish(); else next();
}

function finish() {
  $('#call').className = ''; const career = run.mode === 'career', b = $('#end-next'), again = $('#end-again');
  if (career) {
    const L = LEVELS[run.level], st = stars(run.goals, L.need), last = run.level === LEVELS.length - 1;
    save.stars[run.level] = Math.max(save.stars[run.level] || 0, st); store();
    $('#end h2').textContent = st ? (last ? 'Sei leggenda!' : 'Livello superato') : 'Non basta';
    $('#end-stars').innerHTML = '★'.repeat(st) + `<u>${'★'.repeat(3 - st)}</u>`; $('#end-stars').hidden = false;
    $('#end-text').textContent = `${run.goals} gol su ${SHOTS}${st ? '' : `, ne servivano ${L.need}`}. ${run.points} punti.`;
    b.hidden = !st || last; const lv = run.level; b.onclick = () => start({ mode: 'career', level: lv + 1 }); again.onclick = () => start({ mode: 'career', level: lv });
  } else {
    const rec = run.points > save.best[run.mode]; if (rec) { save.best[run.mode] = run.points; store(); }
    $('#end h2').textContent = rec ? 'Nuovo record!' : 'Serie finita'; $('#end-stars').hidden = true;
    $('#end-text').textContent = `${run.goals} gol, ${run.points} punti. Record: ${save.best[run.mode]}.`;
    b.hidden = true; const m = run.mode; again.onclick = () => start({ mode: m });
  }
  show('end'); (b.hidden ? again : b).focus({ preventScroll: true });
}

function mute(m) { save.muted = m; audio.mute(m); store(); for (const b of document.querySelectorAll('.mute')) { b.textContent = m ? 'Audio: no' : 'Audio: sì'; b.setAttribute('aria-pressed', String(!m)); } }
function pause(p) { if (!run || !$('#end').hidden) return; paused = p; show(p ? 'pause' : null); }

async function boot() {
  await Promise.allSettled(['400 20px "Bowlby One"', '700 20px "Archivo Narrow"', '500 20px "Archivo Narrow"'].map((f) => document.fonts.load(f)));
  try { const { World } = await import('./world.js'); world = new World($('#scene')); } catch (e) {
    console.error(e); $('#loading').innerHTML = '<p>Il gioco richiede WebGL 2. Aggiorna il browser o attiva l’accelerazione grafica.</p>'; return;
  }
  const draw = bindSwipe($('#touch'), { enabled: () => canShoot && !paused, onShot: shoot, onWeak: () => flash('Swipe più lungo, dalla palla verso la porta') });
  $('#touch').addEventListener('click', () => { if (shotTimer > 0 && shotTimer < 1.5) advance(); });
  $('#go-career').onclick = levels; $('#go-penalty').onclick = () => start({ mode: 'penalty' }); $('#go-freekick').onclick = () => start({ mode: 'freekick' });
  for (const b of document.querySelectorAll('.to-home')) b.onclick = home;
  for (const b of document.querySelectorAll('.mute')) b.onclick = () => mute(!save.muted);
  $('#pause-btn').onclick = () => pause(true); $('#resume').onclick = () => pause(false);
  addEventListener('keydown', (e) => { if (e.key === 'Escape') pause(!paused); });
  addEventListener('resize', () => { if (!$('#hint').hidden) placeHint(); });
  document.addEventListener('visibilitychange', () => { if (document.hidden && run) pause(true); });
  mute(save.muted); home(); $('#loading').remove();
  let last = performance.now();
  const tick = (now) => {
    const dt = Math.min(0.05, (now - last) / 1000); last = now;
    if (!paused) { world.update(dt); draw(dt); if (shotTimer > 0 && run && (shotTimer -= dt) <= 0) advance(); }
    requestAnimationFrame(tick);
  };
  requestAnimationFrame(tick);
  if (new URLSearchParams(location.search).has('debug')) window.game = { world, get run() { return run; }, start, shoot };
}
boot();
