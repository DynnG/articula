const topics = [
  { title: 'Everyday conversation', detail: 'Talk about routines and interests', icon: '☀', opening: 'What is something you usually look forward to during your week?', prompts: ['What makes that part of your week enjoyable?', 'Could you describe a specific moment that stands out?', 'How would you explain it to someone who has never tried it?'], phrase: 'I look forward to…', practice: 'Describe a routine using “first,” “then,” and “after that.”' },
  { title: 'Campus life', detail: 'Share your experiences as a student', icon: '▤', opening: 'What is one thing you enjoy about life on campus?', prompts: ['Can you give an example from a recent day on campus?', 'What advice would you give a new student about that?', 'What would you change about the experience?'], phrase: 'One thing that helped me was…', practice: 'Tell a new student about a campus experience and give one piece of advice.' },
  { title: 'Express an opinion', detail: 'Explain your viewpoint with examples', icon: '◇', opening: 'Do you prefer studying alone or with a group? What is your main reason?', prompts: ['Can you give a specific example to support that point?', 'What might someone with a different view say?', 'Under what circumstances would you change your mind?'], phrase: 'From my perspective…', practice: 'State an opinion, give one reason, and support it with a specific example.' },
];
const openActivity = {
  title: 'Open conversation',
  opening: 'Hi!',
  prompts: ['Can you give me a specific example?', 'What stood out to you about that?', 'How would you explain that to someone hearing about it for the first time?'],
  phrase: 'One thing that stands out to me is…',
  practice: 'Pick a topic and describe why it matters to you. Include one specific example.',
};
const voices = [
  { name: 'Ava', personality: 'Warm and encouraging' },
  { name: 'Emma', personality: 'Bold and nonchalant' },
  { name: 'Guy', personality: 'Calm and thoughtful' },
  { name: 'Milo', personality: 'Witty and laid-back', previewOnly: true },
];
const $ = (selector) => document.querySelector(selector);
const read = (key, fallback) => {
  try { return JSON.parse(localStorage.getItem(key)) ?? fallback; } catch { return fallback; }
};
function store(key, value) {
  try { localStorage.setItem(key, JSON.stringify(value)); return true; } catch { return false; }
}
let voice = voices.find(({name}) => name === read('articula.voice')) ?? voices[0];
let favorites = read('articula.favorites', ['Ava']);
let sessions = read('articula.sessions', []);
let pinnedSessions = read('articula.pinnedSessions', []);
let active;
let reflection;
let timer;
let recognition;
let playback;
let playbackRequest;
let saved = true;

const emmaPortrait = new Image();
emmaPortrait.src = '/assets/Emma-neutral.png';
const reducedMotion = window.matchMedia('(prefers-reduced-motion: reduce)');
const avaPortrait = new Image();
avaPortrait.src = '/assets/partner-ava.webp';
const talkingPortraits = {
  Emma: { image: emmaPortrait, x: .5, y: .439 },
  Ava: { image: avaPortrait, x: .514, y: .437, patch: [82, 34], scale: [.78, .51], softness: .65, fullLips: true },
};
let mouthFrame = 0;

const mouths = {
  rest: [30, 0, 0], closed: [25, 0, 0], ah: [31, 20, 2], eh: [33, 10, 3],
  ee: [37, 6, 4], oh: [26, 28, 0, 0, 1], oo: [15, 15, 0, 0, 1], fv: [27, 5, 6], tongue: [28, 10, 2, 1],
};

const avaMouths = {
  rest: [34, 0, 0], closed: [31, 0, 0],
  ah: [27, 29, 2, .85],
  eh: [32, 19, 4, .40],
  ee: [34, 9, 7],
  oh: [18, 26, 0, .55, 1],
  oo: [20, 7, 0, 0, 1],
  fv: [28, 5, 6], tongue: [28, 10, 2, 1],
};

function mouthAt(cues, time, shapes) {
  let i = cues.findIndex(([offset]) => offset > time);
  if (i === -1) i = cues.length;
  if (i === 0) return shapes.rest;
  const [offset, shape] = cues[i - 1];
  const previous = shapes[cues[i - 2]?.[1]] ?? shapes.rest;
  const target = shapes[shape] ?? shapes.rest;
  const blend = Math.min(1, (time - offset) / Math.min(45, (cues[i]?.[0] ?? offset + 45) - offset));
  return Array.from({ length: 5 }, (_, index) => {
    const from = previous[index] ?? 0;
    return from + ((target[index] ?? 0) - from) * blend;
  });
}

function drawMouth(ctx, x, y, [width, opening, teeth, tongue = 0, round = 0], smile, lipColors, { scale = [.8, .8], fullLips = false }) {
  ctx.save();
  ctx.translate(x, y);
  ctx.scale(...scale);
  const height = opening * (.52 + round * .14);
  const corner = fullLips ? -4 * (1 - round) : -2;
  const leftCorner = corner - smile * (fullLips ? 3 : 7) * (1 - round);
  const upperLip = fullLips ? 12 + height * (.38 + round * .44) : height + 8;
  const lowerLip = fullLips ? 27 + height * .9 : height + 11;
  const lipPaint = ctx.createLinearGradient(0, -upperLip, 0, lowerLip);
  lipPaint.addColorStop(0, lipColors.upper);
  lipPaint.addColorStop(.48, lipColors.upper);
  lipPaint.addColorStop(1, lipColors.lower);
  ctx.fillStyle = lipPaint;

  const outer = new Path2D();
  outer.moveTo(-width, leftCorner);
  if (fullLips) {
    const bow = -upperLip + 3 * (1 - round);
    outer.bezierCurveTo(-width * .62, -upperLip * .54, -width * .32, -upperLip - 2, 0, bow);
    outer.bezierCurveTo(width * .32, -upperLip - 2, width * .62, -upperLip * .54, width, corner);
  } else {
    outer.bezierCurveTo(-width * .75, -upperLip, width * .75, -upperLip, width, corner);
  }
  const lowerCurveWidth = width * (fullLips ? .84 : .72);
  outer.bezierCurveTo(lowerCurveWidth, lowerLip, -lowerCurveWidth, lowerLip, -width, fullLips ? leftCorner : corner);
  ctx.fill(outer);

  if (fullLips) {
    const gloss = new Path2D();
    gloss.moveTo(-width * .29, lowerLip * .59);
    gloss.quadraticCurveTo(0, lowerLip * .72, width * .26, lowerLip * .59);
    ctx.strokeStyle = 'rgba(255, 221, 203, .34)';
    ctx.lineWidth = 1.8;
    ctx.lineCap = 'round';
    ctx.stroke(gloss);
  }

  const horizontal = width * ((fullLips ? .78 : .88) - .16 * round);
  const tipY = corner * (1 - round) + round;
  const leftTipY = leftCorner * (1 - round) + round;
  const controlX = horizontal * (.33 + (fullLips ? .46 : .22) * round);
  const innerTop = -height * (fullLips ? .63 + round * .55 : 1.28);
  const inside = new Path2D();
  inside.moveTo(-horizontal, leftTipY);
  inside.bezierCurveTo(-controlX, innerTop, controlX, innerTop, horizontal, tipY);
  inside.bezierCurveTo(controlX, height * (1.65 - .30 * round), -controlX, height * (1.65 - .30 * round), -horizontal, fullLips ? leftTipY : tipY);
  ctx.clip(inside);
  const innerPaint = ctx.createLinearGradient(0, -height, 0, height + 1);
  innerPaint.addColorStop(0, '#6d352b');
  innerPaint.addColorStop(1, '#a84e40');
  ctx.fillStyle = innerPaint;
  ctx.fillRect(-width, -height - 8, width * 2, height * 2 + 16);
  if (tongue > 0) {
    ctx.fillStyle = '#df8273';
    ctx.beginPath();
    ctx.ellipse(0, height * .65, width * .30 * tongue, height * .36 * tongue, 0, 0, Math.PI * 2);
    ctx.fill();
  }
  if (teeth > 1) {
    ctx.fillStyle = fullLips ? '#fff1e5' : '#ffecda';
    ctx.beginPath();
    if (fullLips) {
      const toothWidth = horizontal * .88;
      const top = innerTop - 3;
      const edge = Math.min(leftTipY, tipY) + teeth * .18;
      ctx.moveTo(-toothWidth, top);
      ctx.lineTo(toothWidth, top);
      ctx.lineTo(toothWidth, edge);
      ctx.quadraticCurveTo(0, edge + teeth * 1.55, -toothWidth, edge);
      ctx.closePath();
    } else {
      ctx.moveTo(-width * .64, -height);
      ctx.quadraticCurveTo(0, -height * 1.4, width * .64, -height);
      ctx.quadraticCurveTo(0, teeth, -width * .64, -height);
    }
    ctx.fill();
  }
  ctx.restore();
}

function callState(state, track) {
  const stage = $(active ? '#call-stage' : '#partner-preview');
  stage.dataset.state = state;
  cancelAnimationFrame(mouthFrame);
  stage.classList.remove('mouth-active');
  const rig = talkingPortraits[stage.dataset.voice];
  if (state === 'speaking' && rig && track?.cues.length && !reducedMotion.matches) {
    animatePortraitMouth(stage, track, rig);
  }
}

const emmaExpressions = {
  greeting: { brows: [0, 8], smile: .4 },
  encouraging: { brows: [0, 0], smile: .2 },
  thoughtful: { brows: [0, 4], smile: 0 },
  smirk: { brows: [0, 10], smile: 1 },
  eyeRoll: { brows: [0, 8], smile: .65 },
};

function expressionStrength(elapsed, duration) {
  const reactionLength = Math.min(duration, 1.18);
  const hold = reactionLength * .14;
  const rise = reactionLength * .44;
  const fall = reactionLength * .28;
  const progress = Math.max(0, Math.min(1, (elapsed - hold) / rise, (reactionLength - elapsed) / fall));
  return progress * progress * (3 - 2 * progress);
}

function captureBrow(context, x, y, width, height) {
  return { x, y, original: context.getImageData(x, y, width, height), frame: context.createImageData(width, height) };
}

function liftBrow(context, { x, y, original, frame }, lift) {
  const { width, height } = original;
  for (let row = 0; row < height; row++) {
    for (let col = 0; col < width; col++) {
      const feather = Math.sin(Math.PI * col / (width - 1)) * Math.sin(Math.PI * row / (height - 1));
      const sourceRow = Math.min(height - 1, Math.max(0, row + lift * feather));
      const lower = Math.floor(sourceRow);
      const upper = Math.min(height - 1, lower + 1);
      const fraction = sourceRow - lower;
      for (let channel = 0; channel < 4; channel++) {
        const pixel = col * 4 + channel;
        const first = original.data[lower * width * 4 + pixel];
        const last = original.data[upper * width * 4 + pixel];
        frame.data[row * width * 4 + pixel] = first + (last - first) * fraction;
      }
    }
  }
  context.putImageData(frame, x, y);
}

// Eye openings traced on Emma’s neutral portrait at the animation canvas size.
function captureEmmaEyes(context) {
  const left = new Path2D('M 209 224 C 225 217 243 216 255 238 C 238 248 220 244 209 224 Z');
  const right = new Path2D('M 303 238 C 313 219 330 214 348 221 C 344 241 322 248 303 238 Z');
  return {
    original: context.getImageData(205, 214, 149, 33),
    openings: [{ path: left, x: 236, y: 228 }, { path: right, x: 322, y: 226 }],
  };
}

function moveEmmaGaze(context, eyes, progress) {
  const amount = Math.sin(Math.PI * progress);
  const sideways = Math.sin(2 * Math.PI * progress) * 1.8;
  context.putImageData(eyes.original, 205, 214);
  for (const { path, x, y } of eyes.openings) {
    context.save();
    context.clip(path);
    context.globalAlpha = Math.min(1, amount * 3);
    const sclera = context.createLinearGradient(0, 216, 0, 245);
    sclera.addColorStop(0, '#d9c5ad');
    sclera.addColorStop(.5, '#f4e6d4');
    sclera.addColorStop(1, '#fff5e7');
    context.fillStyle = sclera;
    context.fill(path);
    const irisX = x + sideways;
    const irisY = y - amount * 4.5;
    const iris = context.createRadialGradient(irisX, irisY - 1, 1, irisX, irisY, 13);
    iris.addColorStop(0, '#262415');
    iris.addColorStop(.42, '#292719');
    iris.addColorStop(.47, '#666638');
    iris.addColorStop(.83, '#84824a');
    iris.addColorStop(1, '#4b4c29');
    context.fillStyle = iris;
    context.beginPath();
    context.arc(irisX, irisY, 13, 0, Math.PI * 2);
    context.fill();
    context.fillStyle = '#fff2d8';
    context.beginPath();
    context.arc(irisX - 3, irisY - 4, 1.1, 0, Math.PI * 2);
    context.fill();
    context.restore();
  }
}

async function animatePortraitMouth(stage, track, rig) {
  try { await rig.image.decode(); } catch { return; }
  if (track.signal.aborted || stage.dataset.state !== 'speaking' || talkingPortraits[stage.dataset.voice] !== rig) return;

  const canvas = stage.querySelector('.avatar-motion');
  const context = canvas.getContext('2d', { willReadFrequently: true });
  if (!context) return;

  canvas.width = 561;
  canvas.height = 701;
  context.drawImage(rig.image, 0, 0, canvas.width, canvas.height);

  const isEmma = stage.dataset.voice === 'Emma';
  const expression = isEmma ? emmaExpressions[stage.dataset.expression] ?? emmaExpressions.thoughtful
    : { brows: [5, 5], smile: .36 };
  const browRegions = isEmma ? [[202, 174, 66, 38], [290, 168, 77, 44]]
    : [[229, 178, 55, 35], [302, 174, 65, 40]];
  const brows = browRegions.map((region) => captureBrow(context, ...region));
  const eyeRoll = isEmma && stage.dataset.expression === 'eyeRoll';
  const eyes = eyeRoll ? captureEmmaEyes(context) : null;
  let eyesNeedReset = false;
  let lastStrength = -1;
  const mouthX = Math.round(canvas.width * rig.x);
  const mouthY = Math.round(canvas.height * rig.y);
  const [width, height] = rig.patch ?? [94, 44];
  const left = mouthX - width / 2;
  const top = mouthY - height / 2;
  const originalLips = context.getImageData(left, top, width, height);
  const skin = context.getImageData(left, top, width, height);
  const restPatch = rig.fullLips ? document.createElement('canvas') : null;
  if (restPatch) {
    restPatch.width = width;
    restPatch.height = height;
    restPatch.getContext('2d').putImageData(originalLips, 0, 0);
  }
  const sampleLip = (offsetY) => {
    const index = ((height / 2 + offsetY) * width + width / 2) * 4;
    return 'rgb(' + Array.from(originalLips.data.subarray(index, index + 3)).join(',') + ')';
  };
  const lipColors = { upper: sampleLip(-4), lower: sampleLip(5) };
  // Sample the same face above and below the lips. Fade out before every patch edge.
  for (let y = 1; y < height - 1; y++) {
    for (let x = 1; x < width - 1; x++) {
      const distance = Math.min(x, width - 1 - x, y, height - 1 - y);
      const fade = Math.min(1, distance / 9);
      const mix = fade * fade * (3 - 2 * fade);
      for (let channel = 0; channel < 3; channel++) {
        const offset = x * 4 + channel;
        const pixel = y * width * 4 + offset;
        const upper = skin.data[offset];
        const lower = skin.data[(height - 1) * width * 4 + offset];
        const shade = upper + (lower - upper) * y / (height - 1);
        skin.data[pixel] += (shade - skin.data[pixel]) * mix;
      }
    }
  }
  stage.classList.add('mouth-active');

  function paint() {
    if (track.signal.aborted || stage.dataset.state !== 'speaking' || reducedMotion.matches) {
      stage.classList.remove('mouth-active');
      return;
    }
    const elapsed = track.audio.currentTime;
    const duration = Number.isFinite(track.audio.duration) ? track.audio.duration : Infinity;
    const strength = expressionStrength(elapsed, duration);
    if (strength !== lastStrength) {
      brows.forEach((brow, index) => liftBrow(context, brow, expression.brows[index] * strength));
      lastStrength = strength;
    }
    if (eyes) {
      const progress = (elapsed - .12) / .70;
      if (progress > 0 && progress < 1) {
        moveEmmaGaze(context, eyes, progress);
        eyesNeedReset = true;
      } else if (eyesNeedReset) {
        context.putImageData(eyes.original, 205, 214);
        eyesNeedReset = false;
      }
    }
    const mouth = mouthAt(track.cues, elapsed * 1000, isEmma ? mouths : avaMouths);
    context.putImageData(mouth[1] < 1 ? originalLips : skin, left, top);
    if (mouth[1] >= 1) {
      drawMouth(context, mouthX, mouthY, mouth, expression.smile * strength * (rig.softness ?? 1), lipColors, rig);
      if (restPatch && mouth[1] < 5) {
        context.save();
        context.globalAlpha = (5 - mouth[1]) / 4;
        context.drawImage(restPatch, left, top);
        context.restore();
      }
    }
    mouthFrame = requestAnimationFrame(paint);
  }

  cancelAnimationFrame(mouthFrame);
  mouthFrame = requestAnimationFrame(paint);
}

function showPreview(item) {
  const preview = $('#partner-preview');
  preview.dataset.voice = item.name;
  $(`[data-partner="${item.name}"]`).append(preview);
}

function micState(listening) {
  $('#mic').setAttribute('aria-label', listening ? 'Finish speaking' : 'Use microphone');
  $('#mic').setAttribute('aria-pressed', String(listening));
  $('#mic-label').textContent = listening ? 'Listening' : 'Microphone';
  callState(listening ? 'listening' : 'idle');
}

function element(tag, content, className) {
  const node = document.createElement(tag);
  node.textContent = content;
  if (className) node.className = className;
  return node;
}

for (const slot of document.querySelectorAll('.avatar-slot')) {
  slot.append($('#avatar-template').content.cloneNode(true));
  const motion = element('canvas', '', 'avatar-motion');
  motion.setAttribute('aria-hidden', 'true');
  const avaBlink = element('img', '', 'ava-blink');
  avaBlink.alt = '';
  avaBlink.src = '/assets/Ava-blink.svg';
  slot.querySelector('.avatar').append(motion, element('i', '', 'emma-blink'), avaBlink, element('i', '', 'guy-blink'));
}
for (const item of voices) {
  const card = element('article', '', 'partner-card');
  const select = element('button', '', 'partner-select');
  select.type = 'button';
  select.setAttribute('aria-pressed', 'false');
  const portrait = element('img', '', 'partner-portrait');
  portrait.src = item.name === 'Emma' ? emmaPortrait.src : '/assets/partner-' + item.name.toLowerCase() + '.webp';
  portrait.alt = '';
  const count = element('span', '', 'partner-count');
  count.dataset.count = item.name;
  const label = element('span', '', 'partner-label');
  label.append(element('strong', item.name), element('span', item.personality));
  const blink = element('span', '', 'partner-blink');
  blink.setAttribute('aria-hidden', 'true');
  select.append(portrait, blink, count, label);
  select.onclick = () => {
    stopSpeaking();
    voice = item;
    showPreview(item);
    store('articula.voice', item.name);
    updateDashboard();
  };

  const favorite = element('button', '', 'partner-favorite');
  favorite.type = 'button';
  favorite.setAttribute('aria-label', 'Favorite ' + item.name);
  function updateFavorite() {
    const selected = favorites.includes(item.name);
    favorite.textContent = selected ? '♥' : '♡';
    favorite.setAttribute('aria-pressed', String(selected));
  }
  favorite.onclick = () => {
    favorites = favorites.includes(item.name) ? favorites.filter((name) => name !== item.name) : [...favorites, item.name];
    store('articula.favorites', favorites);
    updateFavorite();
  };
  updateFavorite();

  const preview = element('button', '▶', 'partner-play');
  preview.type = 'button';
  preview.setAttribute('aria-label', 'Preview ' + item.name);
  preview.disabled = Boolean(item.previewOnly);
  if (item.previewOnly) preview.title = 'Milo’s voice is coming later';
  preview.onclick = () => {
    showPreview(item);
    const sample = item.name === 'Emma' ? 'Hi! Maybe we could go for coffee.'
      : item.name === 'Ava' ? avaOpening : 'Hi, I’m ' + item.name + '. Glad to meet you.';
    speak(sample, item.name, $('#preview-status'), { preview: true });
  };
  card.dataset.partner = item.name;
  card.append(select, favorite, preview);
  $('#voices').append(card);
}

showPreview(voice);

function updateDashboard() {
  for (const card of document.querySelectorAll('.partner-card')) {
    const name = card.dataset.partner;
    card.querySelector('.partner-select').setAttribute('aria-pressed', String(name === voice.name));
    const count = sessions.filter((session) => session.voice === name).length;
    const badge = card.querySelector('.partner-count');
    badge.hidden = count === 0;
    badge.textContent = count ? count + (count === 1 ? ' conversation' : ' conversations') : '';
  }
  $('#start').disabled = Boolean(voice.previewOnly);
  $('#dashboard-hint').textContent = voice.previewOnly
    ? 'Milo’s voice is coming later.' : 'Your partner says hi. You start the conversation.';
  const recent = sessions[0];
  $('#recent-topic').textContent = recent?.topic ?? 'No sessions yet';
  const link = $('#recent-link');
  link.hidden = !recent;
  if (recent) link.href = '#reflection/' + recent.id;
}

function stopSpeaking() {
  callState('idle');
  playbackRequest?.abort();
  playbackRequest = undefined;
  if (playback) {
    playback.pause();
    playback.remove();
    URL.revokeObjectURL(playback.src);
    playback = undefined;
  }
  window.speechSynthesis?.cancel();
  $('#preview-status').textContent = '';
}

const avaOpening = "Hi, I'm Ava. Glad to meet you!";
const avaGreeting = fetch('/assets/Ava-greeting.json')
  .then((response) => response.ok ? response.json() : null)
  .catch(() => null);

async function speak(text, name, status, { preview = false, smirk = false } = {}) {
  const rhubarbPreview = preview && name === 'Emma';
  const bundledClip = rhubarbPreview ? '/assets/Emma-rhubarb-demo.json' : null;
  stopRecognition();
  stopSpeaking();
  const request = new AbortController();
  playbackRequest = request;
  const stage = $(active ? '#call-stage' : '#partner-preview');
  stage.dataset.emote = /^Hi[!,]/i.test(text) ? 'wave'
    : text.startsWith('Take your time.') ? 'shrug' : 'talk';
  stage.dataset.expression = text === sentencePrompt ? 'eyeRoll'
    : smirk || rhubarbPreview ? 'smirk'
    : stage.dataset.emote === 'wave' ? 'greeting'
    : stage.dataset.emote === 'shrug' ? 'thoughtful' : 'encouraging';
  const isAvaGreeting = name === 'Ava' && text === avaOpening;
  if (!isAvaGreeting && !bundledClip) status.textContent = 'Loading ' + name + '’s voice…';
  try {
    const cached = isAvaGreeting ? await avaGreeting : null;
    if (request.signal.aborted) return;
    const response = cached ? null : bundledClip ? await fetch(bundledClip, { signal: request.signal }) : await fetch('/api/speech', {
      method: 'POST', headers: { 'Content-Type': 'application/json', Accept: 'application/json' },
      body: JSON.stringify({ text, voice: name, ...(name === 'Ava' && { lipSync: 'word' }) }), signal: request.signal,
    });
    if (response && !response.ok) throw new Error('Speech unavailable');
    const data = cached ?? (response.headers.get('Content-Type')?.includes('application/json') ? await response.json() : null);
    const audio = data
      ? new Blob([Uint8Array.from(atob(data.audio), (byte) => byte.charCodeAt(0))], { type: 'audio/mpeg' })
      : await response.blob();
    if (request.signal.aborted) return;
    playback = new Audio(URL.createObjectURL(audio));
    const track = { audio: playback, cues: data?.cues ?? [], signal: request.signal };
    playback.onplaying = () => { if (!request.signal.aborted) callState('speaking', track); };
    playback.onpause = () => { if (!request.signal.aborted) callState('idle'); };
    playback.onended = () => { status.textContent = ''; stopSpeaking(); };
    try {
      await playback.play();
    } catch (error) {
      if (request.signal.aborted) return;
      if (error.name !== "NotAllowedError") throw error;
      status.textContent = "Press play to hear " + name + ".";
      playback.controls = true;
      playback.setAttribute("aria-label", name + " voice playback");
      status.append(playback);
      return;
    }
    if (!request.signal.aborted) status.textContent = rhubarbPreview ? 'Emma · Rhubarb lip-sync preview' : 'Playing ' + name + '’s voice.';
  } catch {
    if (request.signal.aborted) return;
    if (rhubarbPreview) {
      status.textContent = 'Rhubarb preview could not play.';
      return;
    }
    const matching = window.speechSynthesis?.getVoices().find((item) =>
      item.lang.toLowerCase() === 'en-us' && item.name.toLowerCase().includes('microsoft ' + name.toLowerCase()));
    if (!matching) {
      status.textContent = name + '’s voice is unavailable. You can still read the conversation.';
      return;
    }
    const speech = new SpeechSynthesisUtterance(text);
    speech.voice = matching;
    speech.lang = 'en-US';
    speech.onstart = () => { if (!request.signal.aborted) callState('speaking'); };
    speech.onend = () => { if (!request.signal.aborted) { status.textContent = ''; callState('idle'); } };
    speech.onerror = () => { if (!request.signal.aborted) { status.textContent = 'Playback unavailable. You can still read the conversation.'; callState('idle'); } };
    window.speechSynthesis.speak(speech);
    status.textContent = 'Playing ' + name + ' using your browser voice.';
  }
}

function route() {
  const hash = location.hash.slice(1);
  const requested = hash.startsWith('reflection/') ? 'reflection' : hash;
  if (requested === 'reflection') reflection = sessions.find((session) => session.id === hash.split('/')[1]);
  const page = active ? 'conversation'
    : requested === 'pinned' || requested === 'history' ? 'history'
    : requested === 'reflection' && reflection ? 'reflection' : 'practice';
  const pinnedOnly = page === 'history' && requested === 'pinned';
  for (const section of document.querySelectorAll('.view')) section.hidden = section.id !== page;
  for (const link of document.querySelectorAll('nav a')) {
    const selected = link.dataset.page === (pinnedOnly ? 'pinned' : page === 'history' || page === 'reflection' ? 'history' : 'practice');
    if (selected) link.setAttribute('aria-current', 'page'); else link.removeAttribute('aria-current');
  }
  $('#breadcrumb').textContent = {practice: 'Practice studio', history: 'Session history', conversation: 'Conversation', reflection: 'Session reflection'}[page];
  if (page === 'practice') updateDashboard();
  if (page === 'history') renderHistory(pinnedOnly);
  if (page === 'reflection') renderReflection();
}

function addMessage(container, message, name, allowReplay) {
  const row = element('div', '', 'message ' + message.role);
  row.append(element('span', message.role === 'user' ? 'You' : name), element('p', message.text));
  if (allowReplay && message.role === 'partner') {
    const replay = element('button', '▶ Play reply', 'replay');
    replay.onclick = () => speak(message.text, name, $('#speech-status'));
    row.append(replay);
  }
  container.append(row);
  container.scrollTop = container.scrollHeight;
}

function appendTurn(role, text) {
  const message = { role, text };
  active.messages.push(message);
  if (role === 'partner') $('#call-caption').textContent = text;
  addMessage($('#transcript'), message, active.voice, true);
}

function tick() {
  const remaining = Math.max(0, Math.ceil((active.ends - Date.now()) / 1000));
  $('#timer').textContent = String(Math.floor(remaining / 60)).padStart(2, '0') + ':' + String(remaining % 60).padStart(2, '0');
  if (!remaining) finish(true);
}

$('#start').onclick = () => {
  if (voice.previewOnly) return;
  stopSpeaking();
  showPreview(voice);
  active = { id: Date.now().toString(36), date: Date.now(), ends: Date.now() + 480000, topic: openActivity.title, voice: voice.name, messages: [] };
  $('#session-title').textContent = voice.name;
  $('#composer').hidden = true;
  $('#type-reply').setAttribute('aria-expanded', 'false');
  $('#call-stage').dataset.voice = voice.name;
  $('#transcript').replaceChildren();
  $('#reply').value = '';
  $('#send').disabled = false;
  location.hash = 'conversation';
  route();
  const opening = voice.name === 'Ava' ? avaOpening : openActivity.opening;
  appendTurn('partner', opening);
  tick();
  timer = setInterval(tick, 250);
  speak(opening, voice.name, $('#speech-status'));
  $('#session-title').tabIndex = -1;
  $('#session-title').focus();
};

function stopRecognition() {
  if (!recognition) return;
  const running = recognition;
  recognition = undefined;
  running.abort();
  micState(false);
}

$('#mic').onclick = () => {
  if (recognition) { recognition.stop(); return; }
  const Recognition = window.SpeechRecognition || window.webkitSpeechRecognition;
  const status = $('#speech-status');
  if (!Recognition) {
    status.textContent = 'Microphone transcription is unavailable in this browser. You can type your reply.';
    return;
  }
  stopSpeaking();
  const capture = new Recognition();
  recognition = capture;
  capture.lang = 'en-US';
  capture.onresult = (event) => {
    if (recognition !== capture) return;
    const transcript = event.results[0][0].transcript.trim();
    if (!transcript) return;
    const draft = $('#reply');
    if (draft.value.trim()) {
      draft.value = (draft.value.trim() + ' ' + transcript).slice(0, 1200);
      status.textContent = 'Added your speech to the draft. Send it when you are ready.';
      return;
    }
    draft.value = transcript.slice(0, 1200);
    $('#composer').requestSubmit();
  };
  capture.onerror = (event) => {
    if (recognition !== capture) return;
    status.textContent = event.error === 'not-allowed' ? 'Allow microphone access or type your reply.' : 'Speech could not be transcribed. Try again or type your reply.';
  };
  capture.onend = () => {
    if (recognition !== capture) return;
    recognition = undefined;
    micState(false);
    if (status.textContent.startsWith('Listening')) status.textContent = 'You can try the microphone again or type your reply.';
  };
  try {
    capture.start();
    micState(true);
    status.textContent = 'Listening… Your browser may send audio to its speech recognition service.';
  } catch {
    stopRecognition();
    status.textContent = 'Microphone could not start. You can type your reply.';
  }
};

const sentencePrompt = 'Could you turn that into a full sentence and add a reason?';

function soundsLikeFragment(text) {
  const words = text.toLowerCase().match(/[a-z]+(?:['’][a-z]+)?/g) ?? [];
  if (!words.length || words.length > 5 || /[?]$/.test(text)) return false;
  if (/^(hi|hey|hello|yes|no|okay|ok|sure|thanks|please|stop|wait|listen|go|look|help|tell|take|give)\b/.test(words.join(' '))) return false;
  if (/^(i|you|he|she|it|we|they|this|that)\b/.test(words[0]) && words.length > 1) return false;
  if (words.some((word) => /^(am|is|are|was|were|be|has|have|had|will|can|could|did|does|went|said|goes|works|likes|loves)$/.test(word))) return false;
  return words.length < 4 || /^(a|an|the|my|your|our|some|in|at|on|with)\b/.test(words[0]);
}

function localPrompt(text, activity, turn, partner) {
  if (/\b(I don't know|not sure|no idea)\b/i.test(text)) return 'Take your time. Could you start with one simple example?';
  if (partner === 'Emma' && soundsLikeFragment(text)) return sentencePrompt;
  if (turn === 1) return 'What would you like to share about that? You can start with why it interests you.';
  if (partner !== 'Emma' && text.trim().split(/\s+/).length < 4) return sentencePrompt;
  return activity.prompts[(turn - 2) % activity.prompts.length];
}

$('#composer').onsubmit = (event) => {
  event.preventDefault();
  const input = $('#reply');
  const text = input.value.trim();
  if (!text || !active) { input.focus(); return; }
  if (Date.now() >= active.ends) { finish(true); return; }
  stopRecognition();
  appendTurn('user', text);
  input.value = '';
  const activity = openActivity;
  const count = active.messages.filter((message) => message.role === 'user').length;
  const reply = localPrompt(text, activity, count, active.voice);
  appendTurn('partner', reply);
  speak(reply, active.voice, $('#speech-status'), { smirk: count % 3 === 0 });
};

function finish(expired = false) {
  if (!active) return;
  clearInterval(timer);
  stopRecognition();
  stopSpeaking();
  active.duration = Math.min(480, Math.round((Date.now() - active.date) / 1000));
  active.expired = expired;
  reflection = active;
  sessions = [active, ...sessions];
  saved = store('articula.sessions', sessions);
  active = undefined;
  location.hash = 'reflection/' + reflection.id;
  route();
}
$('#end').onclick = () => finish();
$('#type-reply').onclick = () => {
  const composer = $('#composer');
  composer.hidden = !composer.hidden;
  $('#type-reply').setAttribute('aria-expanded', String(!composer.hidden));
  if (!composer.hidden) $('#reply').focus();
};

function dateLabel(date) { return new Date(date).toLocaleString([], { dateStyle: 'medium', timeStyle: 'short' }); }

function renderHistory(pinnedOnly) {
  const list = $('#history-list');
  const visibleSessions = pinnedOnly ? sessions.filter(({id}) => pinnedSessions.includes(id)) : sessions;
  $('#history-heading').textContent = pinnedOnly ? 'Pinned conversations' : 'Session history';
  $('#history-description').textContent = pinnedOnly ? '' : 'Revisit conversations and reflection notes saved in this browser.';
  list.replaceChildren();
  if (!visibleSessions.length) {
    const empty = element('div', '', 'panel');
    empty.append(element('h2', pinnedOnly ? 'No pinned conversations yet' : 'No sessions yet'),
      element('p', pinnedOnly ? 'Pin a conversation from its feedback page.' : 'Your completed conversations will appear here.'));
    list.append(empty);
  }
  for (const session of visibleSessions) {
    const row = element('article', '', 'panel history-entry');
    const info = element('div', '');
    info.append(element('h2', session.topic), element('p', session.voice + ' · ' + dateLabel(session.date)));
    const link = element('a', 'View reflection ↗');
    link.href = '#reflection/' + session.id;
    row.append(info, link);
    list.append(row);
  }
}

function reformulate(text) {
  const variants = [
    [/^I really like\b/i, 'I really enjoy'],
    [/^I like to\b/i, 'I enjoy making time to'],
    [/^I want to\b/i, 'I would like to'],
    [/^I think that\b/i, 'In my opinion,'],
    [/^In my opinion,?\s+/i, 'From my perspective, '],
  ];
  const rule = variants.find(([pattern]) => pattern.test(text));
  return rule ? text.replace(...rule) : undefined;
}

function renderReflection() {
  const session = reflection;
  const pin = $('#pin-conversation');
  const pinStatus = $('#pin-status');
  const updatePin = () => {
    pin.textContent = pinnedSessions.includes(session.id) ? 'Unpin conversation' : 'Pin conversation';
  };
  updatePin();
  pinStatus.textContent = '';
  pin.onclick = () => {
    const pinned = pinnedSessions.includes(session.id);
    const next = pinned ? pinnedSessions.filter((id) => id !== session.id) : [...pinnedSessions, session.id];
    if (!store('articula.pinnedSessions', next)) {
      pinStatus.textContent = 'Could not save the pin in this browser.';
      return;
    }
    pinnedSessions = next;
    updatePin();
    pinStatus.textContent = pinned ? 'Conversation unpinned.' : 'Conversation pinned.';
  };
  const activity = topics.find((item) => item.title === session.topic) ?? openActivity;
  const replies = session.messages.filter(({role}) => role === 'user').map(({text}) => text);
  const original = replies.find(reformulate);
  const duration = Math.floor(session.duration / 60) + 'm ' + (session.duration % 60) + 's';
  const portrait = $('#reflection-portrait');
  portrait.hidden = !voices.some(({name}) => name === session.voice);
  if (!portrait.hidden) portrait.src = '/assets/partner-' + session.voice.toLowerCase() + '.webp';
  $('#reflection-meta').textContent = session.topic + ' · ' + session.voice + ' · ' + duration
    + (session.expired ? ' · Time limit reached' : '') + (saved ? '' : ' · Browser storage unavailable');
  const parts = [
    ['Conversation summary', replies.length ? 'You shared ' + replies.length + (replies.length === 1 ? ' reply.' : ' replies.') + '\n\nYour opening reply: “' + replies[0] + '”' : 'This session ended before you sent a reply.'],
    ['Vocabulary assistance', replies.length ? 'For this topic, try “' + activity.phrase + '” to start a response.' : 'Available after you send a reply in a practice session.'],
    ['Sentence reformulation', original ? 'You said: “' + original + '”\nTry: “' + reformulate(original) + '”' : 'No alternative wording was available for this transcript.'],
    ['Next practice', activity.practice],
  ];
  $('#reflection-parts').replaceChildren(...parts.map(([title, copy]) => {
    const panel = element('article', '', 'reflection-panel');
    panel.append(element('h2', title), element('p', copy));
    return panel;
  }));
  $('#saved-transcript').replaceChildren();
  $('#saved-transcript').parentElement.open = false;
  for (const message of session.messages) addMessage($('#saved-transcript'), message, session.voice, false);
}

window.addEventListener('hashchange', () => {
  if (!active) stopSpeaking();
  route();
});
document.addEventListener('visibilitychange', () => { if (active) tick(); });
route();
