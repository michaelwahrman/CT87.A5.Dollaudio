/* CT87.A5.Dollaudio — the dolls' controls, as CT68.B1.Doll's page has them (pose, perform, candles, Perlin noise, hair,
 * textures, record, MIDI, export), driving CT68's embedded dolls through their API (lib/ct68_carolers.js).
 * Ported from CT68.B1 src/viewer.html. Differences: MIDI is asked for only when you press Enable MIDI (Harness 10.1);
 * recording is real time with sound (the song is live audio); CT68's orbit camera and Start view do not apply to the ride.
 * © 2026 Michael Wahrman. All rights reserved. */
(function () {
'use strict';
const $ = (id) => document.getElementById(id);
const K = window.CT68Carolers, { CONTROLS, TRIGGERS, LEVELS, OFFSETS, MIDI_DEFAULTS } = K;
let car = null;                                   // the carolers, once made
const ready = () => (car = car || window.CT87.carolers);
const fmt = (c, v) => (c.unit === '°' ? Math.round(v) + '°' : (+v).toFixed(2));
const store = (k, v) => { try { localStorage.setItem('ct87.a2.' + k, JSON.stringify(v)); } catch (e) { /* private mode */ } };
const load = (k) => { try { return JSON.parse(localStorage.getItem('ct87.a2.' + k) || 'null'); } catch (e) { return null; } };

// ---------------- pose sliders, reset, demo
for (const c of CONTROLS) {
  const row = document.createElement('div'); row.className = 'row';
  row.innerHTML = `<span title="${c.note}">${c.label}</span><input type="range" id="s_${c.key}" min="${c.min}" max="${c.max}" step="${(c.max - c.min) / 254}" value="${c.def}"><output id="o_${c.key}">${fmt(c, c.def)}</output>`;
  $('sliders').appendChild(row);
  $(`s_${c.key}`).addEventListener('input', (e) => { if (!ready()) return; setDemo(false); car.setPose({ [c.key]: +e.target.value }); $(`o_${c.key}`).textContent = fmt(c, +e.target.value); });
}
function showPose() { if (!car) return; for (const c of CONTROLS) { $(`s_${c.key}`).value = car.target[c.key]; $(`o_${c.key}`).textContent = fmt(c, car.target[c.key]); } }
let demo = false;
function setDemo(on) { demo = on; $('demo').classList.toggle('on', on); }
$('reset').onclick = () => { if (!ready()) return; setDemo(false); car.resetPose(); showPose(); };
$('demo').onclick = () => setDemo(!demo);

// ---------------- perform
function perfUI() {
  if (!car) return;
  const p = car.performer;
  $('sing').classList.toggle('on', p.singing); $('sing').textContent = p.singing ? 'Stop singing' : 'Sing';
  $('talk').classList.toggle('on', p.talking); $('talk').textContent = p.talking ? 'Stop talking' : 'Talk';
  $('spin360').classList.toggle('on', !!p.spinning);
  $('autoBlink').classList.toggle('on', p.autoBlink); $('autoBlink').textContent = `Auto blink: ${p.autoBlink ? 'on' : 'off'}`;
  $('perfState').textContent = [p.singing ? 'Singing.' : '', p.talking ? 'Talking.' : '', p.spinning ? 'Spinning.' : ''].join(' ').trim() ||
    'Sing, Talk, Spin and blinks add to the pose, so the sliders and MIDI still work while they run.';
}
$('sing').onclick = () => { if (ready()) { car.sing(); showPose(); perfUI(); } };
$('talk').onclick = () => { if (ready()) { car.talk(); showPose(); perfUI(); } };
$('spin360').onclick = () => { if (ready()) { car.spin360(); perfUI(); } };
$('blinkOnce').onclick = () => { if (ready()) car.blink(); };
$('autoBlink').onclick = () => { if (ready()) { car.setAutoBlink(!car.performer.autoBlink); perfUI(); } };

// ---------------- candles
function setFlameLevel(v) { if (!ready()) return; const l = car.setFlameLevel(v); $('flameLevel').value = l; $('flameLevelO').textContent = l.toFixed(2); }
$('flameLevel').addEventListener('input', (e) => setFlameLevel(+e.target.value));
$('blowOut').onclick = () => { if (!ready()) return; let d = parseFloat($('darkSecs').value); if (!isFinite(d)) d = 4; d = Math.max(0, Math.min(60, d)); $('darkSecs').value = d; car.blowOut({ dark: d }); };
$('relight').onclick = () => { if (ready()) car.relight(); };
const PHASE_TEXT = { lit: 'The candles are lit.', flicker: 'The flames are flickering…', dying: 'Going out…', dark: 'In the dark.', relight: 'Lighting again…' };

// ---------------- Perlin noise channels
const PART = Object.fromEntries(OFFSETS.map((p) => [p.part, p]));
let nzSeed = 1, noiseOn = false;
const newChannel = (q = {}) => ({ on: true, part: 'head', axis: 'yaw', amp: 9, oct: 3, mult: 0.35, seed: nzSeed++, ...q });
let channels = [newChannel({ on: false })];
{ const q = load('noise'); if (q && Array.isArray(q.channels)) { channels = q.channels.filter((c) => PART[c.part]).map((c) => newChannel(c)); noiseOn = !!q.noiseOn; } }
nzSeed = Math.max(nzSeed, ...channels.map((c) => c.seed + 1));
const applyNoise = () => { if (car) car.setNoise(channels, noiseOn); store('noise', { noiseOn, channels }); };
function drawNoise() {
  const list = $('nzList'); list.innerHTML = '';
  channels.forEach((c, i) => {
    const d = document.createElement('div'); d.className = 'nz' + (c.on && noiseOn ? ' on' : '');
    const axes = PART[c.part].axes; if (!axes.some(([k]) => k === c.axis)) c.axis = axes[0][0];
    d.innerHTML = `<select title="Body part">${OFFSETS.map((p) => `<option value="${p.part}"${p.part === c.part ? ' selected' : ''}>${p.label}</option>`).join('')}</select>` +
      `<select title="Axis">${axes.map(([k, l]) => `<option value="${k}"${k === c.axis ? ' selected' : ''}>${l}</option>`).join('')}</select>` +
      `<button class="${c.on ? 'on' : ''}">${c.on ? 'On' : 'Off'}</button><button title="Remove this channel">×</button><br>` +
      `<label title="Amplitude in degrees">Amp° <input type="number" step="0.5" min="0" max="90" value="${c.amp}"></label> ` +
      `<label title="Octaves">Oct <input type="number" step="1" min="1" max="8" value="${c.oct}"></label> ` +
      `<label title="Coordinate multiplier">Coord × <input type="number" step="0.05" min="0" max="20" value="${c.mult}"></label>`;
    const [selP, selA] = d.querySelectorAll('select'), [bOn, bDel] = d.querySelectorAll('button'), [iA, iO, iS] = d.querySelectorAll('input');
    selP.onchange = () => { c.part = selP.value; c.axis = PART[c.part].axes[0][0]; applyNoise(); drawNoise(); };
    selA.onchange = () => { c.axis = selA.value; applyNoise(); };
    bOn.onclick = () => { c.on = !c.on; if (c.on && !noiseOn) setNoise(true); else { applyNoise(); drawNoise(); } };
    bDel.onclick = () => { channels.splice(i, 1); applyNoise(); drawNoise(); };
    const num = (inp, k, lo, hi, int) => { inp.onchange = () => { let v = parseFloat(inp.value); if (!isFinite(v)) v = c[k]; v = Math.max(lo, Math.min(hi, int ? Math.round(v) : v)); c[k] = v; inp.value = v; applyNoise(); }; };
    num(iA, 'amp', 0, 90); num(iO, 'oct', 1, 8, true); num(iS, 'mult', 0, 20);
    list.appendChild(d);
  });
}
function setNoise(on) { noiseOn = on; $('noise').classList.toggle('on', on); $('noise').textContent = `Noise: ${on ? 'on' : 'off'}`; applyNoise(); drawNoise(); }
$('noise').onclick = () => setNoise(!noiseOn);
$('nzAdd').onclick = () => { channels.push(newChannel()); if (!noiseOn) setNoise(true); else { applyNoise(); drawNoise(); } };
$('nzAll').onchange = (e) => { let v = parseFloat(e.target.value); if (!isFinite(v)) v = 1; v = Math.max(0, Math.min(20, v)); e.target.value = v; if (car) car.noise.all = v; };

// ---------------- hair
const HAIR = { a6: { line: 'back', thick: 0.55, opacity: 0.6 }, thin: { line: 'back', thick: 0.6, opacity: 1 }, full: { line: 'back', thick: 1, opacity: 1 }, sheer: { line: 'back', thick: 0.8, opacity: 0.55 }, a3: { line: 'a3', thick: 1, opacity: 1 } };
let hairNow = { ...HAIR.a6 }, hairStyle = 'a6';
function setHair(style, h) {
  hairStyle = style; hairNow = { ...hairNow, ...(HAIR[style] || {}), ...(h || {}) };
  if (car) car.setHair(hairNow);
  $('hairStyle').value = style; $('hairThick').value = hairNow.thick; $('hairThickO').textContent = (+hairNow.thick).toFixed(2);
  $('hairOp').value = hairNow.opacity; $('hairOpO').textContent = (+hairNow.opacity).toFixed(2);
  store('hair', { style, hair: hairNow });
}
$('hairStyle').onchange = (e) => setHair(e.target.value);
$('hairThick').oninput = (e) => setHair('custom', { thick: +e.target.value, line: hairNow.line });
$('hairOp').oninput = (e) => setHair('custom', { opacity: +e.target.value });

// ---------------- textures: doll textures or the UV test texture
let uvMode = false, uvTex = null;
function setUV(on) {
  if (!ready()) return;
  uvMode = on;
  if (!uvTex) { uvTex = new THREE.CanvasTexture(K.makeUVCanvas()); uvTex.colorSpace = THREE.SRGBColorSpace; uvTex.wrapS = uvTex.wrapT = THREE.RepeatWrapping; }
  for (const r of car.rigs) for (const m of r.materials) {
    if (!m.userData.ct87) m.userData.ct87 = { map: m.map, color: m.color.clone() };
    m.map = on ? uvTex : m.userData.ct87.map; if (on) m.color.set('#ffffff'); else m.color.copy(m.userData.ct87.color); m.needsUpdate = true;
  }
  $('texBtn').textContent = on ? 'Show doll textures' : 'Show UV test texture'; $('texBtn').classList.toggle('on', on);
}
$('texBtn').onclick = () => setUV(!uvMode);

// ---------------- record video, with the sound (real time)
let rec = null;
function startRec() {
  const C = window.CT87, song = C.song, sp = C.speaker;
  if (!window.MediaRecorder) { $('recState').textContent = 'This browser cannot record. Use a current Chrome or Edge.'; return; }
  const stream = C.renderer.domElement.captureStream(30);
  let dest = null;
  if (sp && sp.ctx) { dest = sp.ctx.createMediaStreamDestination(); if (sp.node) sp.node.connect(dest); if (song) song.out.connect(dest); for (const t of dest.stream.getAudioTracks()) stream.addTrack(t); }
  const types = ['video/mp4;codecs=avc1.640028,mp4a.40.2', 'video/mp4', 'video/webm;codecs=vp9,opus', 'video/webm'];
  const type = types.find((t) => MediaRecorder.isTypeSupported(t)) || '';
  const mr = new MediaRecorder(stream, { mimeType: type, videoBitsPerSecond: 16e6 });
  const chunks = []; mr.ondataavailable = (e) => { if (e.data.size) chunks.push(e.data); };
  mr.onstop = () => {
    if (dest) { try { if (sp.node) sp.node.disconnect(dest); if (song) song.out.disconnect(dest); } catch (e) { /* already gone */ } }
    const ext = type.startsWith('video/mp4') ? 'mp4' : 'webm', blob = new Blob(chunks, { type: type || 'video/webm' });
    const d = new Date(), p2 = (x) => String(x).padStart(2, '0'), name = `CT87.A5.Dollaudio_${d.getFullYear()}${p2(d.getMonth() + 1)}${p2(d.getDate())}-${p2(d.getHours())}${p2(d.getMinutes())}${p2(d.getSeconds())}.${ext}`;
    download(name, blob, blob.type); $('recState').textContent = `Saved ${name} (${(blob.size / 1e6).toFixed(1)} MB${dest ? ', with sound' : ', no sound: the sound was not started'}).`;
  };
  mr.start(1000); rec = { mr, t0: performance.now(), dest };
  $('rec').classList.add('on'); $('rec').textContent = 'Stop recording';
}
function stopRec() { if (!rec) return; rec.mr.stop(); rec = null; $('rec').classList.remove('on'); $('rec').textContent = 'Record'; }
$('rec').onclick = () => (rec ? stopRec() : startRec());

// ---------------- MIDI (asked for only when Enable MIDI is pressed)
const ALL = [...CONTROLS, ...LEVELS, ...TRIGGERS];
let channel = 'omni', learning = null;
const mapNow = () => (car ? car.midiMap : null);
const savedMap = load('midimap');
function applySavedMap() { const m = mapNow(); if (m && savedMap) { Object.assign(m, savedMap.map || {}); channel = savedMap.channel || 'omni'; $('chan').value = channel; } }
const saveMap = () => { const m = mapNow(); if (m) store('midimap', { map: m, channel }); };
$('chan').innerHTML = '<option value="omni">All</option>' + Array.from({ length: 16 }, (_, i) => `<option value="${i + 1}">${i + 1}</option>`).join('');
$('chan').onchange = () => { channel = $('chan').value; saveMap(); };
function drawMap() {
  const m = mapNow(); $('map').innerHTML = ''; if (!m) return;
  for (const c of ALL) {
    const tr = document.createElement('tr');
    tr.innerHTML = `<td title="${c.note}">${c.label}${c.min !== undefined ? ` (${c.min}${c.unit} → ${c.max}${c.unit})` : ''}</td><td><input type="number" min="0" max="127" value="${m[c.key]}" id="cc_${c.key}"></td><td><button id="learn_${c.key}">Learn</button></td>`;
    $('map').appendChild(tr);
    $(`cc_${c.key}`).onchange = (e) => { m[c.key] = Math.max(0, Math.min(127, parseInt(e.target.value, 10) || 0)); saveMap(); };
    $(`learn_${c.key}`).onclick = () => { learning = learning === c.key ? null : c.key; drawLearn(); };
  }
  drawLearn();
}
function drawLearn() { for (const c of ALL) { const b = $(`learn_${c.key}`); if (!b) continue; b.classList.toggle('on', learning === c.key); b.textContent = learning === c.key ? 'Move…' : 'Learn'; } }
$('mapReset').onclick = () => { const m = mapNow(); if (!m) return; Object.assign(m, MIDI_DEFAULTS); learning = null; saveMap(); drawMap(); };
const ccHigh = {};
function onMIDI(ev) {
  const [st, d1, d2] = ev.data, type = st & 0xf0, ch = (st & 0x0f) + 1;
  if (type !== 0xb0 || !ready()) return;
  if (channel !== 'omni' && +channel !== ch) return;
  $('last').textContent = `last: channel ${ch}  CC ${d1} = ${d2}`;
  const m = car.midiMap;
  if (learning) { m[learning] = d1; learning = null; saveMap(); drawMap(); return; }
  if (m.rec === d1) { if (d2 >= 64 && !ccHigh[d1]) $('rec').click(); ccHigh[d1] = d2 >= 64; return; }   // CT68: CC 31 records (the page's own)
  for (const c of CONTROLS) if (m[c.key] === d1) setDemo(false);
  car.handleCC(d1, d2);
  showPose(); perfUI(); $('flameLevel').value = car.flameLevel; $('flameLevelO').textContent = car.flameLevel.toFixed(2);
}
window.dollMIDI = onMIDI;   // for a test without a device: dollMIDI({ data: [0xb0, 20, 127] })
let midiAccess = null;
function attachInputs() {
  const names = []; for (const input of midiAccess.inputs.values()) { input.onmidimessage = onMIDI; names.push(input.name); }
  $('midiState').textContent = names.length ? `Listening to ${names.join(', ')}` : 'MIDI on, but no input device found';
}
$('midiBtn').onclick = async () => {
  if (!navigator.requestMIDIAccess) { $('midiState').textContent = 'This browser has no Web MIDI. Use Chrome or Edge; the sliders still work.'; return; }
  try { midiAccess = await navigator.requestMIDIAccess(); attachInputs(); midiAccess.onstatechange = attachInputs; $('midiBtn').textContent = 'Rescan MIDI'; }
  catch (e) { $('midiState').textContent = 'MIDI was refused: ' + String(e.message).replace(/\.+$/, '') + '. The sliders still work.'; }
};

// ---------------- export (.ass and pose), as CT68: the dolls alone, at CT68's own camera and size
function download(name, data, type) { const a = document.createElement('a'); a.href = URL.createObjectURL(data instanceof Blob ? data : new Blob([data], { type })); a.download = name; a.click(); setTimeout(() => URL.revokeObjectURL(a.href), 4000); }
const stamp = () => new Date().toISOString().slice(0, 19).replace(/[-:T]/g, '');
$('assBtn').onclick = () => {
  if (!ready()) return;
  const g = car.group, pos = g.position.clone(), sc = g.scale.clone();
  g.position.set(0, 0, 0); g.scale.setScalar(1); g.updateMatrixWorld(true);   // CT68's own place and size, for its camera
  try {
    const name = `dolls_${stamp()}`;
    const { text } = window.CT68AssExport.toASS(THREE, car.rigs, { name, texRoot: '../CT68.B1.Doll/', uvTest: uvMode, version: 'CT87.A5.Dollaudio (' + K.VERSION + ' dolls)', flameLevel: car.candles.exportLevel,
      header: `CT87.A5.Dollaudio from the page, pose ${JSON.stringify(car.shown)} hair ${JSON.stringify(hairNow)} flame level ${car.candles.exportLevel.toFixed(2)}` });
    download(name + (uvMode ? '_uv' : '') + '.ass', text, 'text/plain');
  } finally { g.position.copy(pos); g.scale.copy(sc); g.updateMatrixWorld(true); }
};
$('poseBtn').onclick = () => { if (ready()) download(`pose_${stamp()}.json`, JSON.stringify({ name: `pose_${stamp()}`, pose: car.shown, hair: hairNow, flameLevel: +car.candles.exportLevel.toFixed(3) }, null, 2), 'application/json'); };

// ---------------- keys (CT68's), as CT68 ignores them while typing in a field or menu
addEventListener('keydown', (e) => {
  const el = e.target;
  if (el.closest && (el.closest('select, textarea') || (el.matches('input') && !/^(range|checkbox|button)$/.test(el.type)))) return;
  if (e.ctrlKey || e.metaKey || e.altKey || e.repeat) return;
  const k = e.key.toLowerCase();
  if (k === 's') $('sing').click(); else if (k === 't') $('talk').click(); else if (k === 'p') $('spin360').click();
  else if (k === 'b') $('blinkOnce').click(); else if (k === 'n') $('noise').click(); else if (k === 'o') $('blowOut').click();
  else if (k === 'r') $('rec').click(); else if (e.key === '[') setFlameLevel((car ? car.flameLevel : 1) - 0.25); else if (e.key === ']') setFlameLevel((car ? car.flameLevel : 1) + 0.25);
});

// ---------------- once the dolls exist, and every frame
let started = false, phaseShown = '', lastSpin = false;
function start() {
  started = true;
  applySavedMap(); drawMap(); applyNoise(); drawNoise(); setNoise(noiseOn);
  const h = load('hair'); if (h && h.hair) setHair(h.style, h.hair); else setHair('a6');
  showPose(); perfUI(); setFlameLevel(car.flameLevel);
}
window.CT87Dolls = {
  frame(t) {
    if (!ready()) return;
    if (!started) start();
    if (demo) car.setPose({ headTurn: 14 * Math.sin(t * 0.35), headNod: 4 * Math.sin(t * 0.5 + 1), armRaise: 0.12 - 0.12 * Math.cos(t * 0.3), eyeX: 0.3 * Math.sin(t * 0.45 + 0.5), eyeY: 0.12 * Math.sin(t * 0.6 + 2) });
    const sp = !!car.performer.spinning; if (sp !== lastSpin) { lastSpin = sp; perfUI(); }
    if (demo) showPose();
    const ph = car.flamePhase; if (ph !== phaseShown) { phaseShown = ph; $('candleState').textContent = PHASE_TEXT[ph]; $('blowOut').classList.toggle('on', ph !== 'lit'); }
    if (rec) $('recState').textContent = `Recording: ${((performance.now() - rec.t0) / 1000).toFixed(1)} s${rec.dest ? ', with sound' : ', no sound'}`;
  },
  get demo() { return demo; }, setNoise, setHair, setUV, get channels() { return channels; }, onMIDI, startRec, stopRec,
};
})();
