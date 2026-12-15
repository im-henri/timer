// A single timeline drives the timer, the previews, and the audio cues.
// Rest belongs to the preceding set, but shows the set that comes next.
export function makePlan(exercises) {
  const intervals = [];
  const starts = [];
  let duration = 0;
  function add(phase, exercise, set, seconds) {
    intervals.push({ phase, exercise, set, seconds, start: duration });
    duration += seconds;
  }

  add('prepare', 0, 1, 10);
  exercises.forEach(({ setCount, workoutTime, pauseTime }, exercise) => {
    starts.push(duration);
    for (let set = 1; set <= setCount; set++) {
      add('work', exercise, set, workoutTime);
      if (set < setCount) add('rest', exercise, set + 1, pauseTime);
      else if (exercise + 1 < exercises.length) add('rest', exercise + 1, 1, pauseTime);
    }
  });
  return { intervals, starts, duration };
}

export function phaseAt(plan, elapsed) {
  return plan.intervals.find(item => elapsed < item.start + item.seconds);
}

export function cueFor(item, remaining, exercise) {
  if (!item) return 'end';
  if (remaining === item.seconds) return item.phase === 'work' ? 'start' : 'end';
  if (item.phase === 'work' && exercise.intermediateBeeps?.includes(remaining)) return 'switch';
  if (remaining <= 3) return 'count';
}

export function exerciseClip(exercise) {
  return exercise.name.toLowerCase().replace(/[^a-z0-9]+/g, '-').replace(/^-|-$/g, '');
}

export function speechCueFor(item, remaining, exercise, namesOnly = false) {
  // Both the lead-in and each rest already point to the upcoming exercise.
  if ((item?.phase === 'prepare' && remaining === 8) ||
      (item?.phase === 'rest' && remaining === 12)) return exerciseClip(exercise);
  if (namesOnly) return;
  if (!item) return 'done';
  const cue = cueFor(item, remaining, exercise);
  if (cue === 'end') return item.phase === 'prepare' ? 'ready' : 'rest';
  if (cue === 'start') return 'go';
  if (cue === 'count') return String(remaining);
  return cue;
}
