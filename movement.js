// Joint coordinates use a 400 × 400 stage. Angles run clockwise from the right.
const rad = Math.PI / 180;
const tau = Math.PI * 2;
const mix = (a, b, t) => a + (b - a) * t;
const between = (a, b, t) => [mix(a[0], b[0], t), mix(a[1], b[1], t)];
const move = ([x, y], dx, dy) => [x + dx, y + dy];
const from = (p, length, angle) => move(p, length * Math.cos(angle * rad), length * Math.sin(angle * rad));
const direction = (a, b) => Math.atan2(b[1] - a[1], b[0] - a[0]) / rad;
const clamp = t => Math.max(0, Math.min(1, t));
const ease = t => .5 - .5 * Math.cos(Math.PI * clamp(t));
const wave = (time, period) => .5 + .5 * Math.cos(tau * time / period);
const lift = t => 4 * clamp(t) * (1 - clamp(t));

// Index 0 is always the far side of the athlete, index 1 the near side.
// Change which joints move, keeping the viewpoint and limb colors fixed.
function repetition(time, period, side = 0) {
  const cycle = time / period;
  return { phase: cycle % 1, lead: (Math.floor(cycle) + side) % 2 };
}

// Solve a two-link chain from its endpoints to keep the feet or hands planted.
function joint([x, y], [u, v], length, bend = 1) {
  const dx = u - x, dy = v - y;
  const distance = Math.hypot(dx, dy) || 1;
  const offset = bend * Math.sqrt(Math.max(0, length ** 2 - distance ** 2 / 4)) / distance;
  return [x + dx / 2 + dy * offset, y + dy / 2 - dx * offset];
}
function limb(origin, length, a, b = a, foot = 0) {
  const middle = from(origin, length, a);
  return [middle, from(middle, length, b), foot];
}

const white = '#fbfcfc', gray = '#a1a9ad', lime = '#c1fb43';
function paint(ctx, pose, accent) {
  const { shoulder, hip, head, legs, arms, scale = 1, ground = 330, tilt = 0 } = pose;
  ctx.save();
  ctx.translate(200, 200);
  ctx.scale(pose.flip ? -scale : scale, scale);
  ctx.translate(-200, -200);

  function circle([x, y], radius, color) {
    ctx.fillStyle = color;
    ctx.beginPath();
    ctx.arc(x, y, radius, 0, tau);
    ctx.fill();
  }
  function line(a, b, width, color) {
    ctx.strokeStyle = color;
    ctx.lineWidth = width;
    ctx.lineCap = 'round';
    ctx.beginPath();
    ctx.moveTo(...a);
    ctx.lineTo(...b);
    ctx.stroke();
  }
  function capsule(a, b, r1, r2, color) {
    // Rounded, subtly tapered segments meet at the joint centers.
    const axis = Math.atan2(b[1] - a[1], b[0] - a[0]);
    ctx.fillStyle = color;
    ctx.beginPath();
    ctx.arc(...a, r1, axis + Math.PI / 2, axis + 1.5 * Math.PI);
    ctx.arc(...b, r2, axis - Math.PI / 2, axis + Math.PI / 2);
    ctx.fill();
  }
  function band(a, b, fraction, radius) {
    const center = between(a, b, fraction);
    const angle = direction(a, b);
    ctx.strokeStyle = accent;
    ctx.lineWidth = 8;
    ctx.lineCap = 'butt';
    ctx.beginPath();
    ctx.moveTo(...from(center, radius, angle + 90));
    ctx.lineTo(...from(center, radius, angle - 90));
    ctx.stroke();
  }
  function leg([knee, ankle, angle = 0], color) {
    capsule(hip, knee, 13, 11, color);
    capsule(knee, ankle, 11, 8.8, color);
    const heel = from(ankle, 5, angle + (pose.front && angle > 90 ? -90 : 90));
    capsule(heel, from(heel, pose.front ? 13 : 19, angle), 9, 7.5, color);
    if (pose.alternating && color === white) band(ankle, knee, .22, 9.5);
  }
  function arm(index, color) {
    const [elbow, fist] = arms[index];
    capsule(pose.shoulders?.[index] ?? shoulder, elbow, 10.4, 9.5, color);
    capsule(elbow, fist, 9.5, 8, color);
    circle(fist, 9.5, color);
    if (!pose.alternating || color === white) band(fist, elbow, .28, 8.9);
  }
  function shirt() {
    // Draw in torso coordinates. Positive x points toward the chest, even
    // when the athlete is horizontal, upside down or mirrored.
    const hem = Math.hypot(hip[0] - shoulder[0], hip[1] - shoulder[1]) - 5;
    ctx.save();
    ctx.translate(...shoulder);
    ctx.rotate((direction(shoulder, hip) - 90) * rad);
    ctx.fillStyle = accent;
    ctx.beginPath();
    ctx.arc(0, 0, 17, Math.PI, tau);
    ctx.lineTo(15, hem);
    ctx.lineTo(-15, hem);
    ctx.fill();
    ctx.clip();
    if (pose.front || pose.chestToCamera) {
      circle([0, -14], 7, white);
    } else {
      // The seam follows the shoulders during a twist and stays at the waist.
      const seam = 12 * (pose.turn ?? 0);
      ctx.fillStyle = '#0c181c73';
      ctx.beginPath();
      ctx.moveTo(-17, -17);
      ctx.lineTo(seam, -17);
      ctx.quadraticCurveTo(seam - 5, hem * .35, -2, hem);
      ctx.lineTo(-17, hem);
      ctx.fill();
    }
    ctx.restore();
  }

  ctx.save();
  ctx.translate(200, ground + 1);
  ctx.scale(1, .075);
  const shadow = ctx.createRadialGradient(0, 0, 0, 0, 0, 139);
  shadow.addColorStop(0, '#000b');
  shadow.addColorStop(.8, '#0004');
  shadow.addColorStop(1, '#0000');
  circle([0, 0], 139, shadow);
  ctx.restore();
  if (pose.floor) {
    const edge = pose.floorEdge ?? 62;
    line([edge, ground + 1], [400 - edge, ground + 1], 3, '#5d6466');
  }

  const far = pose.front ? white : gray;
  leg(legs[0], far);
  arm(0, far);
  leg(legs[1], white);
  circle(hip, 15, white);
  if (pose.shoulders) {
    if (pose.front) {
      for (const root of pose.shoulders) capsule(shoulder, root, 17, 10.4, white);
    } else {
      capsule(...pose.shoulders, 11, 11, white);
    }
  }
  shirt();
  arm(1, white);
  if (pose.contact) circle(pose.contact, 10, accent);

  // The headband and cuffs make the direction of each movement easy to follow.
  ctx.translate(...head);
  ctx.rotate(tilt * rad);
  if (!pose.front) {
    line([-22, -4], [-37, 1], 6, accent);
    line([-23, -3], [-32, 9], 6, accent);
  }
  circle([0, 0], 24, white);
  line([-21, -6], [21, -6], 8.5, accent);
  ctx.restore();
}

function lunge(time, backwards, side, preview) {
  const period = 2.5;
  const { phase, lead } = repetition(time + (preview ? period / 2 : 0), period, side);
  const reach = 1 - Math.abs(phase * 2 - 1);
  const step = ease((reach - .04) / .52);
  const shift = ease((reach - .03) / .74);
  const down = ease((reach - .35) / .57);
  const home = backwards ? 270 : 114;
  const x = mix(home, 200, shift);

  // Plant the front foot before lowering. Roll the rear heel around a fixed
  // toe, lifting the travelling foot only during the step out and back.
  const angle = 69 * ease((reach - .18) / .44);
  const toe = [mix(home, 114, step) + 19, 317 - (backwards ? 23 * lift(step) : 0)];
  const rear = from(from(toe, -19, angle), -5, angle + 90);
  const front = [mix(home, 270, step), 312 - (backwards ? 0 : 27 * lift(step))];
  const heightLimit = ([u, v]) => v - Math.sqrt(139 ** 2 - (u - x) ** 2);
  const hip = [x, Math.max(175 + 15 * shift + 47 * down, heightLimit(front), heightLimit(rear))];
  const shoulder = move(hip, 5 + 9 * shift, -74);
  const head = move(shoulder, 7, -50);

  // A slight three-quarter view separates the feet even at the neutral stance.
  const leg = index => {
    const offset = index ? -1 : 1;
    const ankle = index === lead ? front : rear;
    const knee = joint(hip, ankle, 70);
    return [move(knee, offset * 7, -offset * 2), move(ankle, offset * 10, -offset * 4),
      index === lead ? 0 : angle];
  };
  const arm = index => {
    const rearward = index === lead;
    const swing = ease((reach - .06) / .68);
    return limb(shoulder, 49, mix(index ? 98 : 82, rearward ? 147 : 46, swing),
      mix(index ? 73 : 57, rearward ? 69 : -58, swing));
  };
  return {
    hip, shoulder, head, tilt: 5, scale: .89, ground: 326, alternating: true,
    legs: [leg(0), leg(1)], arms: [arm(0), arm(1)]
  };
}

function abCurl(t) {
  const up = wave(t, 2.1);
  const hip = [189, 250];
  const angle = 181 + up * 27;
  const shoulder = from(hip, 79, angle);
  const head = from(shoulder, 49, angle + 18);
  const foot = [288, 252];
  const knee = joint(hip, foot, 70);
  const elbow = move(shoulder, 37, -27);
  const hands = move(head, -8, 13);
  return {
    hip, shoulder, head, tilt: angle - 252, ground: 266, floor: true,
    legs: [[move(knee, 12, 0), move(foot, 11, 0)], [knee, foot]],
    arms: [[move(elbow, -15, 0), hands], [elbow, hands]]
  };
}

function crossBodySitUp(t, side, preview) {
  const period = 2.9;
  const { phase, lead } = repetition(t + (preview ? period / 2 : 0), period, side);
  const reach = 1 - Math.abs(phase * 2 - 1);
  const up = ease(reach / .9);
  const twist = ease((reach - .32) / .62);
  const turn = lead && twist ? -twist : twist;
  // Keep the feet planted in a three-quarter view. The shoulders turn
  // across the hips, then unwind before changing diagonals on the mat.
  const hip = [184, 251];
  const legs = [[[246, 194], [293, 245]], [[212, 199], [261, 254]]];
  const angle = 183 + 88 * up + 13 * turn;
  const shoulder = from(hip, 79, angle);
  const head = from(shoulder, 48, angle + 19 - 12 * up);
  const shoulders = [move(shoulder, 8 - 12 * twist - 6 * turn, -6),
    move(shoulder, -8 + 4 * twist + 6 * turn, 6)];
  const knee = legs[lead][0];
  const arms = shoulders.map((root, index) => {
    // Arc over the near knee when reaching across to the far one.
    const open = from(root, 46, angle + (index ? 112 : 91) - 10 * up);
    const elbow = index !== lead
      ? move(between(open, move(knee, -5, -12), twist ** 2), 0, index ? -18 * lift(twist) : 0)
      : move(between(open, move(root, -43, -15), twist), 0, 16 * lift(twist));
    return [elbow, from(head, 23, direction(head, elbow))];
  });
  return {
    hip, shoulder, shoulders, head, legs, arms, turn, tilt: angle - 255 + 13 * turn,
    ground: 268, floor: true, alternating: true,
    contact: twist > .95 ? between(arms[1 - lead][0], knee, .5) : null
  };
}

function extension(t, side, preview) {
  const { phase, lead } = repetition(t + (preview ? 1.2 : 0), 2.4, side);
  const up = ease((1 - Math.abs(phase * 2 - 1) - .06) / .81);
  const hip = [184, 232];
  const shoulder = from(hip, 71, -3 - up * 23);
  const head = from(shoulder, 48, -34 - up * 25);
  // Lift opposite diagonals. The resting hand and foot stay on the mat
  // even as the shoulders rise.
  const leg = index => {
    const height = index === lead ? up : 0;
    const angle = 180 + (index ? -1 : 2) + height * 29;
    return limb(hip, index ? 60 : 64, angle, angle + 3 * height, angle - 7);
  };
  const arm = index => {
    const height = index !== lead ? up : 0;
    const hand = [(index ? 340 : 354) - 4 * height, (index ? 239 : 232) - 77 * height];
    return [move(between(shoulder, hand, .5), 0, 3 * (1 - height)), hand];
  };
  return {
    hip, shoulder, head, tilt: 62 - up * 16, floor: true, ground: 248, alternating: true,
    arms: [arm(0), arm(1)], legs: [leg(0), leg(1)]
  };
}

function sideLift(t, side) {
  const up = wave(t, 2.4);
  const hip = [204, 250];
  const shoulder = [128, 250];
  const shoulders = [[128, 256], [128, 239]];
  const head = [81, 223];
  const angle = -8 - 52 * up;
  return {
    hip, shoulder, shoulders, head, tilt: -81, flip: side, chestToCamera: true, scale: .96,
    floor: true, ground: 266, floorEdge: 18,
    legs: [[[270, 252], [336, 252]], limb(hip, 66, angle, angle, angle)],
    arms: [limb(shoulders[0], 48, 180), limb(shoulders[1], 50, -5 - up * 60)]
  };
}

function press(t, plank) {
  const up = plank ? .52 + .025 * wave(t, 3) : wave(t, 2.25);
  const shoulder = [268 + 14 * (1 - up), 210 - up * 61];
  const foot = [65, 216];
  const hip = between(shoulder, foot, .36);
  const head = from(shoulder, 49, -3 - 10 * up);
  const knee = between(hip, foot, .5);
  const hand = [267, 237];
  const elbow = plank ? [260, 237] : joint(shoulder, hand, 45, -1);
  if (plank) hand[0] = 308;
  return {
    hip, shoulder, head, tilt: 65, floor: true, ground: 247,
    legs: [[move(knee, 6, -5), move(foot, 11, 0), 76], [knee, foot, 76]],
    arms: [[move(elbow, 11, 0), move(hand, 11, 0)], [elbow, hand]]
  };
}

function lean(t, bent) {
  const breath = wave(t, 3.2);
  const shoulder = [bent ? 126 : 118, 167 - breath * 3];
  const head = from(shoulder, 49, 205);
  const hand = [shoulder[0] - 18, 252];
  const elbow = between(shoulder, hand, .5);
  const foot = bent ? [272, 248] : [319, 248];
  const hip = bent ? [203, shoulder[1] + 3] : between(shoulder, foot, .36);
  const knee = bent ? [272, hip[1]] : between(hip, foot, .5);
  return {
    hip, shoulder, head, tilt: -51, floor: true, ground: 262,
    legs: [[move(knee, 15, 0), move(foot, 12, 0)], [knee, foot]],
    arms: [[move(elbow, 12, 0), move(hand, 16, 0)], [elbow, hand]]
  };
}

function frontShoulders(shoulder, reach) {
  return [-1, 1].map(side => move(shoulder, side * (30 - 3 * reach), 1 - 6 * reach));
}

function jumpingJacks(t) {
  const open = wave(t, 1.45);
  const air = lift((t * 2 / 1.45) % 1);
  const crouch = 1 - air;
  const hip = [200, 197 + open * 17 + crouch * 5 - air * 15];
  const shoulder = move(hip, 0, -72);
  const head = move(shoulder, 0, -49);
  // Lift the shoulders with the reach. The elbows stay clear of the torso
  // at rest, straighten on the way out and bend as the hands arc overhead.
  const shoulders = frontShoulders(shoulder, open);
  const upper = mix(80, -64, open);
  const forearm = mix(94, -118, open) + 10 * lift(open);
  const leg = side => {
    const foot = move(hip, side * (13 + open * 58), 137 - open * 17 - crouch * 5);
    const knee = between(hip, foot, .5);
    return [move(knee, side * crouch * 6, 0), foot, side > 0 ? 0 : 180];
  };
  return {
    hip, shoulder, shoulders, head, scale: .84, front: true, ground: 348,
    legs: [leg(-1), leg(1)],
    arms: [limb(shoulders[0], 51, 180 - upper, 180 - forearm),
      limb(shoulders[1], 51, upper, forearm)]
  };
}

// The arms come forward together, then open out and slightly behind the
// shoulders. Project the chest fly from a three-quarter view.
function parachuteArms(shoulder, phase, air) {
  const rise = ease((.44 - Math.abs(phase - .5)) / .38);
  const spread = ease((air - .08) / .89);
  const sweep = mix(-7, 101, spread);
  const drop = (68 * (1 - rise) + 10 * lift(spread)) * rad;
  const shoulders = [move(shoulder, 23, -2), move(shoulder, -23, 2)];
  const arms = shoulders.map((root, index) => {
    const axis = Math.cos((52 + (index ? sweep : -sweep)) * rad);
    // Rotate the forearm with the upper arm, keeping a right angle at the elbow.
    const elbow = move(root, 53 * axis * Math.cos(drop), 53 * Math.sin(drop));
    const hand = move(elbow, 48 * axis * Math.sin(drop), -48 * Math.cos(drop));
    return [elbow, hand];
  });
  return { shoulders, arms };
}

function verticalJump(t, parachute) {
  const phase = (t / 1.55 + .5) % 1;
  const air = lift((phase - .26) / .48);
  const kick = ease(air);
  const crouch = Math.sin(Math.PI * clamp((Math.abs(phase - .5) - .24) / .26)) ** 2;
  const hip = [207 - 23 * crouch - (parachute ? 0 : 11 * kick),
    205 - (parachute ? 47 : 58) * air + 37 * crouch];
  const shoulder = from(hip, 73, -86 + 23 * crouch);
  const head = from(shoulder, 49, -85 + 9 * crouch);
  // Both leave the ground vertically. Only the parachute jump folds the heels back.
  const leg = offset => {
    const ankle = [207 + offset, 341];
    const knee = joint(hip, ankle, 68);
    const thigh = 90 - offset * .45 - (parachute ? 0 : 18 * kick);
    const shin = thigh + (parachute ? 110 * kick : 0);
    return air ? limb(hip, 68, thigh, shin, (parachute ? 90 : 21) * kick) : [knee, ankle];
  };
  const body = { hip, shoulder, head, scale: .8, ground: 355, legs: [leg(-16), leg(0)] };
  if (parachute) return { ...body, ...parachuteArms(shoulder, phase, air) };

  const swing = ease(1 - Math.abs(phase - .5) * 3.2);
  return {
    ...body,
    arms: [
      limb(shoulder, 50, 100 - 102 * swing + 34 * crouch),
      limb(shoulder, 50, 76 - 96 * swing + 56 * crouch, 61 - 90 * swing + 61 * crouch)
    ]
  };
}

// A jump starts and ends with a soft landing. The body follows a parabola
// in flight while the feet reach forward and retract before touching down.
function toeTouch(t, side) {
  const { phase, lead } = repetition(t + .9, 1.8, side);
  const flight = clamp((phase - .29) / .42);
  const height = lift(flight);
  const reach = ease(height ** 1.7);
  const crouch = Math.sin(Math.PI * clamp((Math.abs(phase - .5) - .21) / .29)) ** 2;
  const hip = [200 - reach * 43 - 21 * crouch, 205 - 57 * height + 33 * crouch];
  const shoulder = from(hip, 73, -86 + reach * 22 + crouch * 20);
  const head = from(shoulder, 49, -84 + reach * 40 + crouch * 17);
  const foot = [203, 341];
  const planted = [joint(hip, foot, 69), foot];
  const straight = limb(hip, 68 - 10 * reach, 87 - 86 * reach, 87 - 86 * reach, -57 * reach);
  const second = limb(hip, 67, 94 + 18 * reach, 94 + 18 * reach, -40 * reach);
  const leadArm = limb(shoulder, 54, 80 - reach * 47 + 68 * crouch, 72 - reach * 48 + 55 * crouch);
  const trailing = limb(shoulder, 54, 80 + 69 * reach + 68 * crouch, 72 + 77 * reach + 55 * crouch);
  const frontLeg = lead ? straight : second;
  const rearLeg = lead ? second : straight;
  const air = ease(height * 4);
  function kick(leg, offset) {
    return [between(move(planted[0], offset, 0), leg[0], air),
      between(move(foot, offset, 0), leg[1], air), leg[2]];
  }
  return {
    hip, shoulder, head, tilt: 42 * reach, scale: .8, ground: 355, alternating: true,
    arms: lead ? [leadArm, trailing] : [trailing, leadArm],
    legs: [kick(rearLeg, -12), kick(frontLeg, 0)]
  };
}

function oneLegJump(t, side, preview) {
  const { phase, lead } = repetition(t + (preview ? 1 : 0), 2, side);
  const air = lift((phase - .36) / .28);
  const rise = clamp((Math.min(phase, 1 - phase) - .04) / .32);
  const bend = Math.cos(rise * Math.PI / 2);
  const hip = [174 + 66 * ease(rise), 193 + 71 * bend - 42 * air];
  const shoulder = from(hip, 76, -82 + 7 * bend);
  const head = from(shoulder, 48, -84);

  // The rear knee starts on the floor. Swing that foot through to the
  // high-knee position, then land on it to set up the opposite side.
  const rear = [106, 317];
  const front = [240, 330 - 42 * air];
  const drive = ease((phase - .13) / .34);
  const land = ease((phase - .5) / .14);
  const high = limb(hip, 69, -5, 105)[1];
  const through = move(between(rear, high, drive), 0, -12 * lift(drive));
  const ankle = between(through, front, land);
  const raised = [joint(hip, ankle, 69), ankle, 76 * (1 - drive)];

  // Keep the push-off foot planted until takeoff. After the peak it
  // reaches back, touching down toe-first as the other knee bends.
  const back = ease((phase - .5) / .31);
  const trailing = move(between(front, rear, back), -15 * air, -34 * lift(back) - 2 * air);
  const support = [joint(hip, trailing, 69), trailing, 76 * back + 24 * air];
  const swing = ease((phase - .09) / .34);
  const arm = index => {
    const forward = index === lead ? 1 - swing : swing;
    return limb(shoulder, 48, mix(155, 49, forward), mix(72 + 18 * bend, -57, forward));
  };
  return {
    hip, shoulder, head, scale: .82, ground: 344, alternating: true,
    legs: lead ? [support, raised] : [raised, support], arms: [arm(0), arm(1)]
  };
}

function oneLegSquat(t, side, preview, cueDistance = Infinity) {
  // Stand up and put both feet down across the timed change of support.
  const balance = ease((cueDistance - .08) / .64);
  const down = wave(t, 2.8) * balance;
  const ankle = [207, 330];
  const hip = move(ankle, -6 - down * 39, -138 + down * 60);
  const shoulder = from(hip, 76, -85 + down * 29);
  const head = from(shoulder, 48, -85 + down * 8);
  const planted = [joint(hip, ankle, 70), ankle];
  const raisedAngle = 49 - down * 41;
  const raised = balance === 0 ? planted : limb(hip, 70,
    mix(direction(hip, planted[0]), raisedAngle, balance),
    mix(direction(planted[0], ankle), raisedAngle, balance), -48 * balance);
  const arms = [
    limb(shoulder, 49, 51 - down * 56, 23 - down * 29),
    limb(shoulder, 48, 62 - down * 52, 39 - down * 46)
  ];
  return {
    hip, shoulder, head, scale: .85, ground: 344, alternating: true,
    arms, legs: side ? [planted, raised] : [raised, planted]
  };
}

function scissors(t, side) {
  const { phase, lead } = repetition(t + .43, .86, side);
  const flight = lift((phase - .16) / .68);
  const stride = 34 * ease(flight) * (lead ? -1 : 1);
  const hip = [200, 202 - 36 * flight];
  const shoulder = move(hip, 0, -74);
  const head = move(shoulder, 3, -49);
  const leg = angle => limb(hip, 68, 90 - angle, 90 - angle, Math.max(0, -angle));
  return {
    hip, shoulder, head, scale: .84, ground: 352, alternating: true,
    legs: [leg(-stride), leg(stride)],
    arms: [[move(shoulder, 34, 39), move(hip, 7, -11)],
      [move(shoulder, -38, 38), move(hip, -6, -11)]]
  };
}

function highKnees(t, side = 0) {
  const phase = t / .86 + side / 2;
  const stride = Math.cos(phase * tau);
  const swing = Math.sin(phase * tau);
  const air = lift((phase * 2) % 1);
  const hip = [198, 198 - air * 26];
  const shoulder = move(hip, 11, -76);
  const head = move(shoulder, 2, -49);
  const leg = (direction, travel) => {
    const kneeUp = (1 + direction) / 2;
    return limb(hip, 69, 94 - 99 * kneeUp - travel * 14,
      90 + 15 * kneeUp + air * (27 - travel * 34), 16 * (1 - kneeUp));
  };
  const arm = (direction, travel) => limb(shoulder, 48,
    97 + direction * 45 + travel * 9, -12 + 45 * direction - travel * 18);
  return {
    hip, shoulder, head, ground: 349, scale: .83, alternating: true,
    legs: [leg(-stride, -swing), leg(stride, swing)],
    arms: [arm(-stride, -swing), arm(stride, swing)]
  };
}

function jumpingSquat(t) {
  const phase = (t / 1.8) % 1;
  // Fold until the hips are close to the heels. Extend fully before
  // takeoff, then absorb the landing with both feet fixed to the floor.
  const down = Math.sin(Math.PI / 2 * clamp((Math.abs(phase - .5) - .16) / .32));
  const height = lift((phase - .34) / .32);
  const hip = [200 - 28 * down, 208 + 111 * down - 53 * height];
  const shoulder = from(hip, 75, -88 + down * 32);
  const head = from(shoulder, 48, -84 + down * 8);
  const swing = ease(1 - Math.abs(phase - .5) * 3.6);
  const angle = 65 - down * 74 - swing * 110;
  const foot = [207, 347 - 53 * height];
  const knee = joint(hip, foot, 70);
  return {
    hip, shoulder, head, ground: 361, scale: .8,
    legs: [[move(knee, -15, 0), move(foot, -23, 0), 30 * height], [knee, foot, 30 * height]],
    arms: [limb(shoulder, 49, angle - 4), limb(shoulder, 49, angle + 12)]
  };
}

// Head, shoulder, pelvis, ankles, hands and toe angle at each contact point.
// Both hands stay down from the kick-back through the return to a crouch.
const burpeeFrames = [
  [0,    [306, 226], [258, 228], [183, 246], [54, 284],  [257, 306], 75, 62],
  [.12,  [306, 268], [259, 271], [185, 277], [54, 284],  [257, 306], 75, 72],
  [.24,  [306, 226], [258, 228], [183, 246], [54, 284],  [257, 306], 75, 62],
  [.36,  [279, 196], [239, 223], [168, 251], [193, 302], [257, 306], 0,  26],
  [.48,  [201, 88],  [196, 137], [184, 209], [193, 302], [277, 170], 0,   5],
  [.56,  [198, 50],  [198, 100], [192, 174], [193, 302], [267, 41],  0,   0],
  [.62,  [198, 32],  [198, 80],  [192, 154], [193, 280], [255, 12],  18,  0],
  [.68,  [198, 50],  [198, 100], [192, 174], [193, 302], [267, 41],  0,   0],
  [.84,  [279, 196], [239, 223], [168, 251], [193, 302], [257, 306], 0,  26],
  [1,    [306, 226], [258, 228], [183, 246], [54, 284],  [257, 306], 75, 62]
];
function burpee(t) {
  const phase = (t / 4.5) % 1;
  const end = burpeeFrames.findIndex(row => row[0] > phase);
  const a = burpeeFrames[end - 1], b = burpeeFrames[end];
  const k = ease((phase - a[0]) / (b[0] - a[0]));
  const [head, shoulder, hip, foot, hand] = [1, 2, 3, 4, 5].map(i => between(a[i], b[i], k));
  const toe = mix(a[6], b[6], k);
  const knee = joint(hip, foot, 65);
  const elbow = joint(shoulder, hand, 45, -1);
  const jumping = ease((phase - .45) / .11) * ease((.8 - phase) / .12);
  const otherHand = move(hand, 12 - 124 * jumping, 0);
  const otherElbow = between(move(elbow, 10, 0), joint(shoulder, otherHand, 45), jumping);
  return {
    hip, shoulder, head, tilt: mix(a[7], b[7], k), ground: 316, scale: .82, floor: true,
    legs: [[move(knee, -9, 0), move(foot, -8, 0), toe], [knee, foot, toe]],
    arms: [[otherElbow, otherHand], [elbow, hand]]
  };
}

function victory() {
  const hip = [200, 188], shoulder = [200, 114];
  const shoulders = frontShoulders(shoulder, 1);
  return { hip, shoulder, shoulders, head: [200, 64], front: true, scale: .86,
    legs: [limb(hip, 68, 107, 107, 180), limb(hip, 68, 73)],
    arms: [limb(shoulders[0], 51, 228), limb(shoulders[1], 51, -48)] };
}

export const moves = {
  'Lunges': (t, side, preview) => lunge(t, false, side, preview),
  'Ab Crunch': abCurl,
  'Jumping Jacks': jumpingJacks,
  'Back Extension': extension,
  'Hand-leg Touch Jump': toeTouch,
  'Push-Ups': t => press(t, false),
  'Side muscle': sideLift,
  'Feet Forward Jump': t => verticalJump(t, false),
  'Straight Leg Lean': t => lean(t, false),
  'Parachute Jump': t => verticalJump(t, true),
  'Backwards Lunge': (t, side, preview) => lunge(t, true, side, preview),
  'One Leg Jump': oneLegJump,
  'Cross-Body Sit-Ups': crossBodySitUp,
  'AC-DC/Scrissor Jump': scissors,
  'Easier Leg Lean': t => lean(t, true),
  'Leg Lift Running': highKnees,
  'One Leg Squats': oneLegSquat,
  'Planking': t => press(t, true),
  'Squat Jumps': jumpingSquat,
  'Burpees': burpee,
  'Victory': victory
};

const frames = new Map();

// Fit the entire movement once, including both sides. A fixed frame keeps
// the ground still and prevents the view from zooming in and out on each rep.
export function exerciseFrame(exercise) {
  if (frames.has(exercise)) return frames.get(exercise);
  let left = Infinity, right = -Infinity, top = Infinity, bottom = -Infinity;
  for (let i = 0; i <= 120; i++) {
    const pose = moves[exercise](i / 20, i % 2, false);
    const { scale = 1, ground = 330, head, hip, shoulder, arms, legs } = pose;
    function include([x, y], radius) {
      x = 200 + (x - 200) * scale * (pose.flip ? -1 : 1);
      y = 200 + (y - 200) * scale;
      left = Math.min(left, x - radius * scale);
      right = Math.max(right, x + radius * scale);
      top = Math.min(top, y - radius * scale);
      bottom = Math.max(bottom, y + radius * scale);
    }
    include(head, 25);
    if (!pose.front) include(from(head, -37, pose.tilt || 0), 6);
    include(hip, 15);
    include(shoulder, 17);
    for (const root of pose.shoulders ?? []) include(root, 11);
    include([200, ground], 9);
    for (const [elbow, fist] of arms) {
      include(elbow, 11);
      include(fist, 10);
    }
    for (const [knee, ankle, angle = 0] of legs) {
      include(knee, 12);
      include(ankle, 14);
      include(from(ankle, pose.front ? 13 : 19, angle), 13);
    }
  }
  const frame = {
    x: (left + right) / 2, y: (top + bottom) / 2,
    width: right - left + 10, height: bottom - top + 10
  };
  frames.set(exercise, frame);
  return frame;
}

const dialFrame = { x: 200, y: 200, width: 400, height: 400 };
export function drawExercise(ctx, exercise, time, side, preview, cueDistance, accent = lime, frame = dialFrame) {
  const pose = moves[exercise](time, side, preview, cueDistance);
  const { width, height } = ctx.canvas;
  const scale = Math.min(width / frame.width, height / frame.height);
  ctx.resetTransform();
  ctx.clearRect(0, 0, width, height);
  ctx.setTransform(scale, 0, 0, scale, width / 2 - frame.x * scale, height / 2 - frame.y * scale);
  paint(ctx, pose, accent);
}

export function celebrate(canvas) {
  const ctx = canvas.getContext('2d');
  const start = performance.now();
  const colors = [lime, '#ffae4d', white, '#70dbff'];
  const sparks = [];
  for (const [x, y, delay, color] of [[.23, .35, 0, 0], [.76, .27, .16, 3], [.52, .18, .4, 1],
    [.15, .66, .7, 3], [.85, .58, .86, 0]]) {
    for (let i = 0; i < 48; i++) {
      const angle = tau * (i + Math.random()) / 48;
      const speed = .11 + Math.random() * .23;
      sparks.push({
        x, y, delay, dx: Math.cos(angle) * speed, dy: Math.sin(angle) * speed,
        color: colors[i % 4 ? color : 2], lifetime: .68 + Math.random() * .62
      });
    }
  }
  canvas.hidden = false;
  canvas.width = window.innerWidth;
  canvas.height = window.innerHeight;
  const { width, height } = canvas;
  const scale = Math.min(width, height);
  let frame;
  function paintBurst(now) {
    const t = (now - start) / 1000;
    ctx.clearRect(0, 0, width, height);
    for (const s of sparks) {
      const age = t - s.delay;
      if (age < 0 || age > s.lifetime) continue;
      const point = a => [s.x * width + scale * s.dx * (1 - Math.exp(-3 * a)),
        s.y * height + scale * (s.dy * (1 - Math.exp(-3 * a)) + .15 * a ** 2)];
      ctx.globalAlpha = 1 - (age / s.lifetime) ** 2;
      ctx.strokeStyle = s.color;
      ctx.lineWidth = Math.max(2, scale / 230);
      ctx.lineCap = 'round';
      ctx.beginPath();
      ctx.moveTo(...point(Math.max(0, age - .055)));
      ctx.lineTo(...point(age));
      ctx.stroke();
    }
    if (t < 2.2) frame = requestAnimationFrame(paintBurst);
    else canvas.hidden = true;
  }
  frame = requestAnimationFrame(paintBurst);
  return () => { cancelAnimationFrame(frame); canvas.hidden = true; };
}
