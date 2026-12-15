import { makePlan, phaseAt, cueFor, exerciseClip, speechCueFor } from './workout.js';
import { drawExercise, exerciseFrame, celebrate } from './movement.js';

const $ = id => document.getElementById(id);
const view = document.querySelector('.readout');
const main = document.querySelector('main');
const header = document.querySelector('header');
const contextRow = document.querySelector('.context');
const details = document.querySelector('.details');
const intervalBar = document.querySelector('#interval-progress div');
const demo = $('demo').getContext('2d');
const themeColor = document.querySelector('meta[name="theme-color"]');
const reducedMotion = matchMedia('(prefers-reduced-motion: reduce)');
const portrait = matchMedia('(max-aspect-ratio: 1/1)');
const pad = number => String(number).padStart(2, '0');
const time = seconds => pad(Math.floor(seconds / 60)) + ':' + pad(seconds % 60);
const displayName = exercise => exercise.name.replace('AC-DC/Scrissor', 'AC-DC / Scissor');
const sounds = { start: 'long_beep', end: 'short_beep', count: 'almostSound', switch: 'intermediateSound' };
const samples = new Map();
let audio, audioReady, playing, playbackId = 0;
let wakeLock, locking = false;
let exercises, plan, item;
let mode = 'ready';
let selected = 0;
let elapsed = 0, startedAt = 0, previewAt = 0, remaining = 0;
let sessionSeconds = 0;
const completedSets = new Set();
let frame = 0, lastDraw = -Infinity;
let accent, framing;
let cancelCelebration;
const running = () => mode === 'running' && !$('plan').open;
const paused = () => mode === 'paused' || (mode === 'running' && $('plan').open);

function preference(key, value) {
  try {
    if (value === undefined) return localStorage.getItem('jv-' + key);
    localStorage.setItem('jv-' + key, value);
  } catch { /* Storage is optional on shared tablets. */ }
}

// The original "on" preference, like a new installation, enables just beeps.
const savedSound = preference('sound');
const soundSettings = {
  beeps: savedSound !== 'off' && savedSound !== 'speech',
  speech: savedSound === 'speech' || savedSound === 'both'
};
function soundMode() {
  if (soundSettings.speech) return soundSettings.beeps ? 'both' : 'speech';
  return soundSettings.beeps ? 'beeps' : 'off';
}
let voice = preference('voice') === 'michael' ? 'michael' : 'heart';
const speechFile = cue => 'speech/' + voice + '/' + cue;
function icon(button, name, label) {
  button.querySelector('use').setAttribute('href', '#' + name);
  button.title = label;
  button.setAttribute('aria-label', label);
}
function displaySound() {
  const { speech } = soundSettings;
  const mode = soundMode();
  const off = mode === 'off';
  $('sound').classList.toggle('off', off);
  $('sound').classList.toggle('speech', speech);
  icon($('sound'), off ? 'muted' : speech ? 'speech' : 'volume',
    'Sound cues · ' + (mode === 'both' ? 'speech and beeps' : mode));
  for (const button of document.querySelectorAll('[data-sound]')) {
    button.setAttribute('aria-checked', soundSettings[button.dataset.sound]);
  }
  $('voice').value = voice;
  $('voice-options').hidden = !speech;
  $('preview-voice').hidden = running();
  $('sound-info').textContent = {
    both: 'Speech announces each exercise. Beeps signal countdowns, starts, stops, and side changes.',
    speech: 'Hear upcoming exercises, countdowns, and when to switch sides.',
    beeps: 'Beeps signal countdowns, interval changes, and side switches.',
    off: 'Workout sounds are muted.'
  }[mode];
}

function sample(file) {
  if (!samples.has(file)) {
    const data = fetch(file + '.mp3')
      .then(response => {
        if (!response.ok) throw new Error('Missing audio ' + file);
        return response.arrayBuffer();
      })
      .then(bytes => audio.decodeAudioData(bytes))
      .catch(() => {
        samples.delete(file);
        return null;
      });
    samples.set(file, data);
  }
  return samples.get(file);
}

// Unlock playback on a tap, then cache the selected voice before its countdown.
function enableAudio() {
  if (soundMode() === 'off') return;
  try {
    audio ??= new AudioContext();
    audioReady = audio.resume().catch(() => {});
  } catch {
    $('sound-info').textContent = 'Audio is unavailable on this device.';
    return;
  }
  for (const file of Object.values(sounds)) sample(file);
  if (soundSettings.speech) {
    if (!soundSettings.beeps) {
      for (const cue of ['ready', '3', '2', '1', 'go', 'rest', 'switch', 'done']) sample(speechFile(cue));
    }
    sample(speechFile(exerciseClip(exercises[selected])));
    for (const exercise of exercises) sample(speechFile(exerciseClip(exercise)));
  }
}

function stopSound() {
  playbackId++;
  playing?.stop();
  playing = null;
}

async function play(file, fallback) {
  if (!file || !audio || soundMode() === 'off') return;
  stopSound();
  const id = playbackId;
  const requested = performance.now();
  await audioReady;
  const buffer = (await sample(file)) ?? (fallback && await sample(fallback));
  // An old decode must never speak over a pause, a jump, or a more recent cue.
  if (id !== playbackId || audio.state !== 'running' || performance.now() - requested > 800) return;
  if (!buffer) {
    $('sound-info').textContent = 'The sound clip could not be loaded.';
    return;
  }
  const source = audio.createBufferSource();
  source.buffer = buffer;
  source.connect(audio.destination);
  source.onended = () => { if (playing === source) playing = null; };
  playing = source;
  source.start();
}

function announce() {
  const exercise = exercises[selected];
  const beep = sounds[cueFor(item, remaining, exercise)];
  const { beeps, speech } = soundSettings;
  const cue = speech && speechCueFor(item, remaining, exercise, beeps);
  if (cue) play(speechFile(cue), beep);
  else if (beeps) play(beep);
}

function setupSound() {
  const options = $('sound-options');
  displaySound();
  $('sound').onclick = () => {
    displaySound();
    options.showModal();
    options.querySelector('[data-sound]').focus();
  };
  $('close-sound').onclick = () => options.close();
  options.onclose = () => { if (!running()) stopSound(); };
  for (const button of options.querySelectorAll('[data-sound]')) {
    button.onclick = () => {
      stopSound();
      const key = button.dataset.sound;
      soundSettings[key] = !soundSettings[key];
      preference('sound', soundMode());
      displaySound();
      enableAudio();
      if (!running() && key === 'beeps' && soundSettings.beeps) play(sounds.count);
    };
  }
  $('voice').onchange = () => {
    stopSound();
    voice = $('voice').value;
    preference('voice', voice);
    enableAudio();
  };
  $('preview-voice').onclick = () => {
    enableAudio();
    play(speechFile(exerciseClip(exercises[selected])));
  };
}

async function updateWakeLock() {
  const wanted = () => !document.hidden && (mode === 'running' || mode === 'paused');
  if (!wanted()) {
    await wakeLock?.release().catch(() => {});
    return;
  }
  if (locking || !navigator.wakeLock || (wakeLock && !wakeLock.released)) return;
  locking = true;
  try {
    wakeLock = await navigator.wakeLock.request('screen');
    if (!wanted()) await wakeLock.release();
  } catch { /* The browser or battery saver may disallow a wake lock. */ }
  finally { locking = false; }
}

// Give the name just over half the available height. Short names leave more
// space for the seconds. Keep both sizes stable as the digits change.
function fit() {
  const title = $('exercise-name');
  if (!title.textContent || !main.clientWidth || !main.clientHeight) return;
  // When the floor pose benefits from the full width, put name and seconds
  // in one row above it. Keep the two columns on very wide screens.
  const across = framing && !portrait.matches &&
    framing.width / framing.height > .94 * main.clientWidth / main.clientHeight;
  main.classList.toggle('across', !!across);
  const width = title.clientWidth;
  const height = view.clientHeight;
  const style = getComputedStyle(view);
  const gap = parseFloat(style.rowGap);
  const available = height - gap - (framing ? 0 : 2 * gap + contextRow.offsetHeight + details.offsetHeight);
  const space = across ? height * .97 : available * .53;
  let min = 10, max = Math.min(width * .36, space);
  // Fit actual glyphs instead of guessing widths from the character count.
  while (max - min > .5) {
    const size = (min + max) / 2;
    title.style.fontSize = size + 'px';
    if (title.offsetHeight <= space + 1 && title.scrollWidth <= width + 1) min = size;
    else max = size;
  }
  title.style.fontSize = min + 'px';
  const timerWidth = across ? view.clientWidth - width - parseFloat(style.columnGap) : width;
  const timerHeight = across ? height : available - title.offsetHeight;
  const units = mode === 'done' ? 2.85 : remaining >= 100 ? 1.96 : 1.56;
  $('timer').style.fontSize = Math.min(timerWidth / units, timerHeight / .9) + 'px';
}

function arrangeDisplay() {
  const active = mode === 'running' || mode === 'paused';
  framing = active ? exerciseFrame(exercises[selected].name) : undefined;
  document.body.classList.toggle('training', active);
  document.body.classList.toggle('horizontal-pose', !!framing && framing.width > framing.height * 1.25);
  if (active && contextRow.parentElement === view) {
    header.insertBefore(contextRow, header.lastElementChild);
    header.insertBefore(details, header.lastElementChild);
  } else if (!active && contextRow.parentElement === header) {
    view.prepend(contextRow);
    view.append(details);
  }
}

const labels = { ready: 'Ready', prepare: 'Get ready', rest: 'Rest', work: 'Work', done: 'Workout complete' };
const phaseIcons = { ready: 'ready', prepare: 'clock', rest: 'rest', work: 'work', done: 'done' };

function showPhase(phase) {
  const onHold = paused();
  document.body.dataset.phase = phase;
  document.body.dataset.paused = onHold;
  const palette = getComputedStyle(document.body);
  themeColor.content = palette.getPropertyValue('--surface').trim();
  accent = palette.getPropertyValue('--accent').trim();
  $('phase').querySelector('use').setAttribute('href', '#' + (onHold ? 'pause' : phaseIcons[phase]));
  $('phase').querySelector('span').textContent = onHold ? 'Paused' : labels[phase];
  const context = onHold ? labels[phase] + ' ·' : phase === 'rest' ? 'Up next ·' : 'Exercise';
  $('position').hidden = phase === 'done';
  $('position').textContent = context + ' ' + (selected + 1) + ' / ' + exercises.length;
}

function updateClock() {
  const done = mode === 'done';
  const value = done ? time(Math.round(sessionSeconds)) : remaining + 's';
  const timer = $('timer');
  timer.classList.toggle('hundreds', !done && remaining >= 100);
  const resized = timer.childElementCount !== value.length;
  if (resized) {
    timer.replaceChildren(...Array.from(value, ch => {
      const digit = document.createElement('span');
      if (ch === ':') digit.className = 'colon';
      if (ch === 's') digit.className = 'unit';
      return digit;
    }));
  }
  [...value].forEach((ch, index) => {
    if (timer.children[index].textContent !== ch) timer.children[index].textContent = ch;
  });
  if (!done) $('duration').textContent = time(Math.ceil(plan.duration - elapsed));
  const switching = running() && item.phase === 'work' &&
    exercises[selected].intermediateBeeps?.some(at => remaining <= at && remaining > at - 3);
  $('switch').hidden = !switching;
  $('sets').parentElement.hidden = !!switching;
  $('interval').parentElement.hidden = !!switching || done ||
    (selected === exercises.length - 1 && item.phase === 'work' && item.set === exercises[selected].setCount);
  if (resized) fit();
}

function render() {
  const ready = mode === 'ready', done = mode === 'done';
  const phase = ready || done ? mode : item.phase;
  const exercise = exercises[selected];
  const next = exercises[selected + 1];
  const preview = phase === 'rest' || phase === 'prepare';
  arrangeDisplay();
  showPhase(phase);
  $('exercise-name').textContent = done ? 'Well done!' : displayName(exercise);
  $('sets').parentElement.querySelector('use').setAttribute('href', done ? '#clock' : '#layers');
  if (done) {
    $('sets').textContent = 'Workout time';
    $('duration-label').textContent = 'Exercises';
    $('duration').textContent = new Set([...completedSets].map(set => set.exercise)).size;
    $('next-label').textContent = 'Sets';
    $('next-name').textContent = completedSets.size;
  } else {
    $('sets').textContent = 'Set ' + item.set + ' of ' + exercise.setCount;
    const seconds = preview ? exercise.workoutTime : exercise.pauseTime;
    const length = seconds % 60 === 0 ? seconds / 60 + ' min' : seconds + 's';
    $('interval').textContent = length + (preview ? ' work' : ' rest');
    $('duration-label').textContent = ready && !selected ? 'Total time' : 'Time left';
    $('next-label').textContent = preview ? 'After that' : 'Up next';
    $('next-name').textContent = next ? displayName(next) : 'Finish';
  }
  $('demo').setAttribute('aria-label', done ? 'Victory pose' : displayName(exercise) + ' demonstration');
  $('previous').disabled = done || !selected;
  $('next').disabled = done || !next;
  $('action').disabled = false;
  $('action').querySelector('span').textContent = done ? 'Start again' : ready
    ? 'Start workout' : paused() ? 'Resume' : 'Pause';
  $('action').querySelector('use').setAttribute('href', done ? '#repeat' : running() ? '#pause' : '#play');
  $('reset').hidden = ready && !selected;
  for (const [i, segment] of [...$('progress').children].entries()) {
    segment.className = done || i < selected ? 'past' : i === selected ? 'current' : '';
    $('exercises').children[i].setAttribute('aria-current', !done && i === selected);
  }
  updateClock();
  fit();
  updateWakeLock();
}

function draw(now) {
  const done = mode === 'done';
  const preview = mode === 'ready';
  const progress = done || preview ? 0 : (elapsed - item.start) / item.seconds;
  if (framing) intervalBar.style.transform = 'scaleX(' + (1 - progress) + ')';
  const seconds = preview ? (now - previewAt) / 1000 : elapsed - (item?.start ?? 0);
  const switches = item?.phase === 'work' && exercises[selected].intermediateBeeps;
  let side = (item?.set ?? 1) - 1;
  let cueDistance = Infinity;
  if (switches && !preview) {
    for (const at of switches) {
      if (remaining <= at) side++;
      cueDistance = Math.min(cueDistance, Math.abs(item.seconds - seconds - at));
    }
  }
  const still = reducedMotion.matches;
  drawExercise(demo, done ? 'Victory' : exercises[selected].name,
    still ? 0 : seconds, side % 2, preview || still, still ? Infinity : cueDistance, accent, framing);
  lastDraw = now;
}

function advance(now) {
  const previous = elapsed;
  const nextElapsed = Math.min(plan.duration, Math.max(elapsed, (now - startedAt) / 1000));
  sessionSeconds += nextElapsed - elapsed;
  elapsed = nextElapsed;
  const current = item?.phase === 'prepare' && elapsed < item.start + item.seconds
    ? item : phaseAt(plan, elapsed);
  const seconds = current ? Math.ceil(current.start + current.seconds - elapsed) : 0;
  if (current === item && remaining === seconds) return;
  const changed = current !== item;
  if (changed) {
    // Count work boundaries crossed by the clock, excluding manual jumps.
    // A delayed frame can cover more than one interval.
    for (const part of plan.intervals) {
      const end = part.start + part.seconds;
      if (part.phase === 'work' && previous < end && end <= elapsed) completedSets.add(part);
    }
  }
  item = current;
  remaining = seconds;
  selected = current?.exercise ?? exercises.length - 1;
  announce();
  if (!current) {
    mode = 'done';
    if (!reducedMotion.matches) cancelCelebration = celebrate($('fireworks'));
  }
  if (changed) render();
  else updateClock();
}

function tick(now) {
  if (running()) advance(now);
  if (now - lastDraw >= 1000 / 40 || mode === 'done') draw(now);
  if (running() || (mode === 'ready' && !reducedMotion.matches && !$('plan').open)) {
    frame = requestAnimationFrame(tick);
  }
}
function refresh() {
  cancelAnimationFrame(frame);
  render();
  lastDraw = -Infinity;
  tick(performance.now());
}

function select(index, start = false) {
  cancelCelebration?.();
  stopSound();
  const now = performance.now();
  const offset = plan.starts[index] - plan.intervals[0].seconds;
  selected = index;
  if (start || mode === 'running' || mode === 'paused') {
    if (start) {
      mode = 'running';
      sessionSeconds = 0;
      completedSets.clear();
    }
    // Give everyone the same lead-in even after a manual jump.
    item = { ...plan.intervals[0], start: offset, exercise: index };
    elapsed = offset;
    remaining = item.seconds;
    startedAt = now - elapsed * 1000;
    if (running()) announce();
  } else {
    mode = 'ready';
    elapsed = offset;
    previewAt = now;
    item = plan.intervals.find(part => part.exercise === index && part.phase === 'work');
    remaining = item.seconds;
  }
  refresh();
}

function toggle() {
  enableAudio();
  if (mode === 'done' || mode === 'ready') {
    select(mode === 'done' ? 0 : selected, true);
    return;
  }
  const now = performance.now();
  if (mode === 'running') {
    advance(now);
    if (mode !== 'done') {
      mode = 'paused';
      stopSound();
    }
  } else {
    mode = 'running';
    startedAt = now - elapsed * 1000;
  }
  refresh();
}

function openPlan() {
  if (running()) advance(performance.now());
  stopSound();
  $('plan').showModal();
  $('exercises').children[selected].scrollIntoView({ block: 'center' });
  refresh();
}
function closePlan(index) {
  $('plan').close();
  if (index !== undefined) select(index);
  else {
    startedAt = performance.now() - elapsed * 1000;
    refresh();
  }
}

function setup() {
  plan = makePlan(exercises);
  $('plan-info').textContent = exercises.length + ' exercises · ' + time(plan.duration) + ' including 10s countdown';
  for (const [index, exercise] of exercises.entries()) {
    $('progress').append(document.createElement('span'));
    const button = document.createElement('button');
    const number = document.createElement('span');
    const sets = document.createElement('span');
    number.textContent = pad(index + 1);
    sets.textContent = exercise.setCount + ' × ' + time(exercise.workoutTime);
    button.append(number, displayName(exercise), sets);
    button.onclick = () => closePlan(index);
    $('exercises').append(button);
  }
  for (let i = 0; i < 60; i++) {
    const major = i % 5 === 0;
    const mark = document.createElementNS('http://www.w3.org/2000/svg', 'path');
    mark.setAttribute('d', 'M200 23v' + (major ? 11 : 6));
    mark.setAttribute('transform', 'rotate(' + i * 6 + ' 200 200)');
    if (major) mark.classList.add('major');
    $('ticks').append(mark);
  }
  setupSound();
  $('fullscreen').hidden = !document.fullscreenEnabled;
  $('fullscreen').onclick = async () => {
    try {
      if (document.fullscreenElement) await document.exitFullscreen();
      else await document.documentElement.requestFullscreen();
    } catch { $('fullscreen').hidden = true; }
  };
  document.addEventListener('fullscreenchange', () => {
    const full = !!document.fullscreenElement;
    icon($('fullscreen'), full ? 'collapse' : 'expand', full ? 'Exit fullscreen' : 'Enter fullscreen');
  });
  $('action').onclick = toggle;
  $('next').onclick = () => select(selected + 1);
  $('previous').onclick = () => select(selected - 1);
  $('show-plan').onclick = openPlan;
  $('dismiss').onclick = () => closePlan();
  $('plan').oncancel = event => { event.preventDefault(); closePlan(); };
  for (const dialog of [$('plan'), $('sound-options')]) {
    dialog.onclick = event => {
      if (event.target !== dialog) return;
      const box = dialog.getBoundingClientRect();
      if (event.clientX < box.left || event.clientX > box.right ||
          event.clientY < box.top || event.clientY > box.bottom) {
        if (dialog === $('plan')) closePlan();
        else dialog.close();
      }
    };
  }
  $('reset').onclick = () => { mode = 'ready'; closePlan(0); };
  document.addEventListener('keydown', event => {
    if ($('plan').open || $('sound-options').open || event.altKey || event.ctrlKey || event.metaKey || event.repeat) return;
    if (event.key === 'ArrowRight') $('next').click();
    if (event.key === 'ArrowLeft') $('previous').click();
    if (event.key === ' ' && event.target.tagName !== 'BUTTON') {
      event.preventDefault();
      toggle();
    }
  });
  document.addEventListener('visibilitychange', updateWakeLock);
  reducedMotion.addEventListener('change', refresh);
  new ResizeObserver(fit).observe(main);
  new ResizeObserver(([entry]) => {
    const { width, height } = entry.contentRect;
    const scale = Math.min(Math.max(1.5, devicePixelRatio), 1440 / Math.max(width, height));
    demo.canvas.width = Math.round(width * scale);
    demo.canvas.height = Math.round(height * scale);
    draw(performance.now());
  }).observe(demo.canvas);
  document.fonts.ready.then(fit);
  select(0);
}

$('retry').onclick = () => location.reload();
fetch('Workouts/jokkeri_ventti.json')
  .then(response => response.json())
  .then(workout => { exercises = workout.exercises; setup(); })
  .catch(error => {
    console.error(error);
    $('error').hidden = false;
  });
