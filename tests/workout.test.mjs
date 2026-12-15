import { test } from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { makePlan, phaseAt, cueFor, exerciseClip, speechCueFor } from '../workout.js';
import { exerciseFrame, moves } from '../movement.js';

const file = new URL('../Workouts/jokkeri_ventti.json', import.meta.url);
const { exercises } = JSON.parse(readFileSync(file, 'utf8'));
const plan = makePlan(exercises);

test('Jokkeri Ventti runs for 41:30 including lead-in and ends after Burpees', () => {
  assert.equal(plan.duration, 41 * 60 + 30);
  assert.equal(plan.intervals.filter(i => i.phase === 'work').length, 35);
  assert.equal(plan.intervals.filter(i => i.phase === 'rest').length, 34);
  assert.equal(phaseAt(plan, 9.99).phase, 'prepare');
  assert.equal(phaseAt(plan, 10).phase, 'work');
  assert.equal(phaseAt(plan, plan.duration - .01).phase, 'work');
  assert.equal(exercises[plan.intervals.at(-1).exercise].name, 'Burpees');
  assert.equal(phaseAt(plan, plan.duration), undefined);
});

test('rests preview the next set, including when the exercise changes', () => {
  for (const [i, rest] of plan.intervals.entries()) {
    if (rest.phase !== 'rest') continue;
    const next = plan.intervals[i + 1];
    assert.equal(next.phase, 'work');
    assert.equal(rest.exercise, next.exercise);
    assert.equal(rest.set, next.set);
    assert.equal(rest.seconds, exercises[plan.intervals[i - 1].exercise].pauseTime);
  }
});

test('countdown sounds and the original intermediate cues use remaining seconds', () => {
  const switches = [];
  for (const interval of plan.intervals) {
    const exercise = exercises[interval.exercise];
    for (let left = interval.seconds; left > 0; left--) {
      const sound = cueFor(interval, left, exercise);
      if (sound === 'switch') switches.push([exercise.name, left]);
      if (left === interval.seconds) assert.equal(sound, interval.phase === 'work' ? 'start' : 'end');
      assert.equal(sound === 'count', left <= 3);
    }
  }
  assert.deepEqual(switches, [
    ['Side muscle', 63], ['One Leg Squats', 91], ['One Leg Squats', 61], ['One Leg Squats', 31]
  ]);
  assert.equal(cueFor(undefined, 0), 'end');
});

test('speech introduces each upcoming set, counts on the last three seconds and follows switch cues', () => {
  const introductions = [];
  const starts = [];
  for (const interval of plan.intervals) {
    const exercise = exercises[interval.exercise];
    for (let left = interval.seconds; left > 0; left--) {
      const clip = speechCueFor(interval, left, exercise);
      if (left === interval.seconds) {
        assert.equal(clip, { prepare: 'ready', work: 'go', rest: 'rest' }[interval.phase]);
        if (clip === 'go') starts.push(interval.exercise);
      } else if (left <= 3) {
        assert.equal(clip, String(left));
      } else if ((interval.phase === 'prepare' && left === 8) || (interval.phase === 'rest' && left === 12)) {
        assert.equal(clip, exerciseClip(exercise));
        introductions.push(interval.exercise);
      } else {
        assert.equal(clip, cueFor(interval, left, exercise) === 'switch' ? 'switch' : undefined);
      }
    }
  }
  assert.deepEqual(introductions, starts);
  assert.equal(speechCueFor(undefined, 0), 'done');
});

test('with beeps on, speech only names the 35 upcoming sets and leaves every timer cue free', () => {
  const announcements = [];
  for (const interval of plan.intervals) {
    const exercise = exercises[interval.exercise];
    for (let left = interval.seconds; left > 0; left--) {
      const clip = speechCueFor(interval, left, exercise, true);
      if (!clip) continue;
      assert.equal(cueFor(interval, left, exercise), undefined);
      assert.ok(interval.phase === 'prepare' || interval.phase === 'rest');
      assert.equal(left, interval.phase === 'prepare' ? 8 : 12);
      announcements.push(clip);
    }
  }
  assert.deepEqual(announcements, exercises.flatMap(ex => Array(ex.setCount).fill(exerciseClip(ex))));
  assert.equal(speechCueFor(undefined, 0, undefined, true), undefined);
});

test('both local voices have distinct clips for all exercises and timer cues', () => {
  const clips = [...exercises.map(exerciseClip), 'ready', '3', '2', '1', 'go', 'switch', 'rest', 'done'];
  assert.equal(new Set(clips).size, clips.length);
  for (const clip of clips) {
    const voices = ['heart', 'michael'].map(voice =>
      readFileSync(new URL('../speech/' + voice + '/' + clip + '.mp3', import.meta.url)));
    assert.ok(voices.every(bytes => bytes.length > 1000), clip);
    assert.ok(!voices[0].equals(voices[1]), clip);
  }
});

test('every exercise has a moving demonstration that stays within the dial', () => {
  for (const { name } of exercises) {
    const pose = moves[name];
    assert.equal(typeof pose, 'function', name);
    assert.notDeepEqual(pose(0, 0), pose(.37, 0), name);
    for (let i = 0; i < 250; i++) {
      const { hip, shoulder, head, legs, arms, scale = 1 } = pose(i / 50, i % 2);
      const points = [hip, shoulder, head, ...legs.flatMap(leg => leg.slice(0, 2)),
        ...arms.flatMap(arm => arm.slice(0, 2))];
      for (const [x, y] of points) {
        assert.ok(Math.hypot(x - 200, y - 200) * scale < 183, name);
      }
    }
  }
});

test('the enlarged workout view fits both sides through every full movement', () => {
  for (const { name } of exercises) {
    const frame = exerciseFrame(name);
    for (const side of [0, 1]) {
      for (let i = 0; i < 250; i++) {
        const pose = moves[name](i / 40, side, false);
        const { scale = 1, flip, head, legs, arms } = pose;
        const fits = ([x, y], radius) => {
          const dx = 200 + (x - 200) * scale * (flip ? -1 : 1) - frame.x;
          const dy = 200 + (y - 200) * scale - frame.y;
          assert.ok(Math.abs(dx) + radius * scale <= frame.width / 2, name + ' width');
          assert.ok(Math.abs(dy) + radius * scale <= frame.height / 2, name + ' height');
        };
        fits(head, 24);
        for (const [elbow, fist] of arms) {
          fits(elbow, 10);
          fits(fist, 10);
        }
        for (const [knee, ankle, angle = 0] of legs) {
          const radians = angle * Math.PI / 180;
          const length = pose.front ? 13 : 19;
          fits(knee, 11);
          fits(ankle, 14);
          fits([ankle[0] + length * Math.cos(radians), ankle[1] + length * Math.sin(radians)], 13);
        }
      }
    }
  }
});

test('jumping jacks sweep from separate shoulders, past the hips and overhead', () => {
  const jack = moves['Jumping Jacks'];
  const period = 1.45;
  const down = jack(period / 2), wide = jack(period / 4), up = jack(0);
  for (const [i, side] of [-1, 1].entries()) {
    const [elbow, hand] = down.arms[i];
    assert.ok(side * (elbow[0] - down.shoulder[0]) > 30);
    assert.ok(side * (hand[0] - down.hip[0]) > 30 && hand[1] > down.hip[1]);
    assert.ok(side * (wide.arms[i][1][0] - wide.shoulder[0]) > 115);
    assert.ok(up.arms[i][1][1] < up.head[1] - 30);
    assert.ok(up.arms[i][1][0] * side < up.arms[i][0][0] * side);
  }
  for (let frame = 0; frame <= 60; frame++) {
    const { shoulders, arms } = jack(period * frame / 60);
    assert.ok(shoulders[1][0] - shoulders[0][0] > 48);
    for (const [i, [elbow]] of arms.entries()) {
      const [x, y] = shoulders[i];
      assert.ok(Math.abs(Math.hypot(elbow[0] - x, elbow[1] - y) - 51) < 1e-6);
    }
  }
});

test('squat jumps sink below both knees with planted feet before springing up', () => {
  const squat = moves['Squat Jumps'];
  const bottom = squat(0);
  for (const [i, [knee, ankle]] of bottom.legs.entries()) {
    assert.ok(bottom.hip[1] > knee[1] + 25);
    assert.ok(ankle[1] - bottom.hip[1] < 35);
    assert.deepEqual(squat(.48).legs[i][1], ankle);
    assert.ok(squat(.9).legs[i][1][1] < ankle[1] - 40);
    assert.deepEqual(squat(1.32).legs[i][1], ankle);
  }
});

test('cross-body sit-ups alternate elbow-to-opposite-knee contact with both feet planted', () => {
  const sitUp = moves['Cross-Body Sit-Ups'];
  const start = sitUp(0);
  assert.deepEqual(sitUp(2.9), start);
  for (const side of [0, 1]) {
    const top = sitUp(1.45 + side * 2.9);
    const [x, y] = top.arms[1 - side][0];
    const distance = ([kx, ky]) => Math.hypot(kx - x, ky - y);
    assert.ok(distance(top.legs[side][0]) < 18);
    assert.ok(distance(top.legs[1 - side][0]) > 25);
    assert.deepEqual(top.legs, start.legs);
    assert.ok(top.shoulders[1 - side][0] > top.shoulders[side][0]);
    assert.deepEqual(sitUp(0, side, true), top);
  }
});

test('side lifts keep the bottom arm flat beyond the head as the top limbs rise', () => {
  const lift = moves['Side muscle'];
  for (const side of [0, 1]) {
    const high = lift(0, side);
    const low = lift(1.2, side);
    assert.equal(high.flip, side);
    assert.deepEqual(high.shoulder, low.shoulder);
    assert.deepEqual(high.arms[0], low.arms[0]);
    const [elbow, hand] = high.arms[0];
    assert.equal(hand[1], elbow[1]);
    assert.equal(elbow[1], high.shoulders[0][1]);
    assert.ok(hand[1] >= high.ground - 11 && hand[0] < high.head[0] - 24);
    assert.ok(high.arms[1][1][1] < low.arms[1][1][1] - 60);
    assert.ok(high.legs[1][1][1] < low.legs[1][1][1] - 60);
  }
});

test('parachute jumps bring hands forward, then open to a wide, right-angled elbow bend', () => {
  const jump = moves['Parachute Jump'];
  const takeoff = jump(1.55 * .76);
  const peak = jump(0);
  for (const [elbow, hand] of takeoff.arms) {
    assert.ok(hand[0] > takeoff.shoulder[0] && hand[1] < elbow[1]);
  }
  for (const [i, [elbow, hand]] of peak.arms.entries()) {
    const root = peak.shoulders[i];
    assert.ok((elbow[0] - root[0]) * (i ? -1 : 1) > 30);
    assert.ok(Math.abs(elbow[1] - root[1]) < 2);
    assert.ok(Math.abs(hand[0] - elbow[0]) < 2 && elbow[1] - hand[1] > 40);
  }
});

test('parachute jumps lift both heels above the knees while forward jumps stay straight', () => {
  const angle = ([x, y], [u, v]) => Math.round(Math.atan2(u - x, v - y) * 180 / Math.PI);
  const parachute = moves['Parachute Jump'](0);
  const jump = moves['Feet Forward Jump'];
  const forward = jump(0);
  for (const [knee, heel] of parachute.legs) {
    assert.ok(Math.abs(angle(parachute.hip, knee)) < 10);
    assert.ok(heel[1] < knee[1] - 20);
    assert.equal(angle(parachute.hip, knee) - angle(knee, heel), 110);
  }
  const landed = jump(.4);
  for (const [i, [knee, foot]] of forward.legs.entries()) {
    assert.equal(angle(forward.hip, knee), angle(knee, foot));
    // Both feet should visibly travel forward even as the hips shift back.
    const reach = foot[0] - landed.legs[i][1][0];
    assert.ok(reach > 25 && reach < 40);
  }
  assert.equal(angle(forward.hip, forward.legs[1][0]), 18);
});

test('scissor jumps alternate leading feet, land together and keep hands on hips', () => {
  const scissors = moves['AC-DC/Scrissor Jump'];
  const feet = t => scissors(t).legs.map(leg => leg[1][0]);
  const hands = t => scissors(t).arms.map(([, [x, y]]) => [x, y - scissors(t).hip[1]]);
  assert.deepEqual(feet(.43), [200, 200]);
  assert.deepEqual(feet(0), feet(.86).reverse());
  assert.ok(feet(0)[0] < feet(0)[1]);
  assert.deepEqual(hands(0), hands(.43));
});

test('lunges return to the same stance and change the leading foot and opposite arm', () => {
  for (const name of ['Lunges', 'Backwards Lunge']) {
    const pose = moves[name];
    const stance = pose(0);
    const x = (p, side) => p.legs[side][1][0];
    assert.deepEqual(pose(2.5), stance);
    assert.deepEqual(pose(5), stance);
    for (const lead of [0, 1]) {
      const bottom = pose(1.25 + lead * 2.5);
      assert.deepEqual(pose(lead * 2.5, 0, true), bottom);
      assert.ok(x(bottom, lead) > x(bottom, 1 - lead) + 100);
      assert.ok(bottom.arms[1 - lead][1][0] > bottom.arms[lead][1][0]);
      if (name === 'Lunges') {
        assert.ok(x(bottom, lead) - x(stance, lead) > 140);
        assert.ok(Math.abs(x(bottom, 1 - lead) - x(stance, 1 - lead)) < 20);
      } else {
        assert.ok(x(stance, 1 - lead) - x(bottom, 1 - lead) > 120);
        assert.equal(x(bottom, lead), x(stance, lead));
      }
    }
  }
});

test('back extensions and toe touches lift opposite arm and leg on alternating reps', () => {
  for (const [name, first, period] of [['Back Extension', 1.2, 2.4], ['Hand-leg Touch Jump', 0, 1.8]]) {
    for (const side of [0, 1]) {
      const { arms, legs } = moves[name](first + period * side);
      assert.ok(legs[side][1][1] < legs[1 - side][1][1] - 45, name);
      const [x, y] = arms[1 - side][1];
      if (name === 'Back Extension') assert.ok(y < arms[side][1][1] - 60);
      else {
        const [ankleX, ankleY] = legs[side][1];
        assert.ok(Math.hypot(x - ankleX, y - ankleY) < 22);
      }
    }
  }
});

test('one-leg jumps drive the kneeling leg up, land on it, then repeat on the other side', () => {
  const jump = moves['One Leg Jump'];
  for (const side of [0, 1]) {
    const start = 2 * side;
    const low = jump(start);
    const planted = low.legs[1 - side][1];
    assert.ok(Math.abs(low.legs[side][0][1] + 11 - low.ground) < 1);
    assert.ok(low.legs[side][1][0] < planted[0] - 100);
    assert.deepEqual(jump(start + .6).legs[1 - side][1], planted);
    const apex = jump(start + 1);
    assert.deepEqual(jump(0, side, true), apex);
    const [knee, foot] = apex.legs[side];
    assert.ok(knee[0] > apex.hip[0] + 60 && knee[1] <= apex.hip[1]);
    assert.ok(foot[1] > knee[1] + 60);
    assert.ok(apex.legs.every(([, ankle]) => ankle[1] < 300));
    assert.ok(apex.arms[1 - side][1][0] > apex.arms[side][1][0]);
    assert.deepEqual(jump(start + 1.4).legs[side][1], planted);
    assert.deepEqual(jump(start + 2).legs, low.legs.slice().reverse());
  }
});

test('high knees alternate with the opposite arm', () => {
  for (const side of [0, 1]) {
    const run = moves['Leg Lift Running'](.43 * side);
    assert.ok(run.legs[side][0][1] > run.legs[1 - side][0][1] + 60);
    assert.ok(run.arms[side][1][0] > run.arms[1 - side][1][0]);
  }
});

test('single-leg squats plant both feet at a switch cue before swapping legs', () => {
  const squat = moves['One Leg Squats'];
  assert.equal(squat(28, 0, false, 1).legs[1][1][1], 330);
  assert.deepEqual(squat(29, 0, false, 0), squat(29, 1, false, 0));
  assert.equal(squat(30, 1, false, 1).legs[0][1][1], 330);
});
