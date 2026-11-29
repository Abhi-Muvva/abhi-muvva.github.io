const svgNS = 'http://www.w3.org/2000/svg';

function svgNode(name, attributes) {
  const node = document.createElementNS(svgNS, name);
  for (const [attr, value] of Object.entries(attributes)) node.setAttribute(attr, value);
  return node;
}

const sphere = document.querySelector('.sphere');
const sphereGrid = document.querySelector('#sphere-grid');
const sphereAxes = document.querySelector('#sphere-axes');
const shell = sphere.querySelector('.sphere-shell');
const centerX = Number(shell.getAttribute('cx'));
const centerY = Number(shell.getAttribute('cy'));
const radius = Number(shell.getAttribute('r'));
const clipId = 'sphere-interior';
const sphereClip = svgNode('clipPath', {id: clipId});
sphereClip.append(svgNode('circle', {cx: centerX, cy: centerY, r: radius}));
const definitions = svgNode('defs', {});
definitions.append(sphereClip);
sphere.prepend(definitions);
sphereGrid.setAttribute('clip-path', `url(#${clipId})`);
const axisLines = svgNode('g', {'clip-path': `url(#${clipId})`});
sphereAxes.append(axisLines);
sphereGrid.replaceChildren();
const yaw = Math.PI / 6;
const tilt = Math.PI / 9;
const right = [Math.cos(yaw), Math.sin(yaw), 0];
const toward = [Math.sin(yaw) * Math.cos(tilt), -Math.cos(yaw) * Math.cos(tilt), Math.sin(tilt)];
const up = [-Math.sin(yaw) * Math.sin(tilt), Math.cos(yaw) * Math.sin(tilt), Math.cos(tilt)];
const dotProduct = (a, b) => a[0] * b[0] + a[1] * b[1] + a[2] * b[2];

function project(coordinates) {
  return {
    x: centerX + radius * dotProduct(right, coordinates),
    y: centerY - radius * dotProduct(up, coordinates),
    near: dotProduct(toward, coordinates) >= -1e-10,
  };
}

const circles = [
  angle => [Math.cos(angle), Math.sin(angle), 0],
  angle => [Math.cos(angle), 0, Math.sin(angle)],
  angle => [0, Math.cos(angle), Math.sin(angle)],
];

function hemisphereArc(circle, start) {
  const segments = 90;
  return Array.from({length: segments + 1}, (_, index) => {
    const point = project(circle(start + Math.PI * index / segments));
    return `${index === 0 ? 'M' : 'L'}${point.x.toFixed(3)} ${point.y.toFixed(3)}`;
  }).join(' ');
}

for (const circle of circles) {
  const nearMidpoint = Math.atan2(dotProduct(toward, circle(Math.PI / 2)), dotProduct(toward, circle(0)));
  sphereGrid.append(
    svgNode('path', {d: hemisphereArc(circle, nearMidpoint + Math.PI / 2), class: 'sphere-grid far'}),
    svgNode('path', {d: hemisphereArc(circle, nearMidpoint - Math.PI / 2), class: 'sphere-grid'}),
  );
}

const degrees = Math.PI / 180;
const plane = sphere.parentElement;
const interactions = plane.querySelector('.sphere-interactions');
const vector = sphere.querySelector('#state-vector');
const shadow = sphere.querySelector('#state-shadow');
const tip = sphere.querySelector('#vector-tip');
const halo = sphere.querySelector('#state-halo');
const ghost = sphere.querySelector('#state-ghost');
const trail = sphere.querySelector('#state-trail');
const trailFade = svgNode('linearGradient', {id: 'state-trail-fade', gradientUnits: 'userSpaceOnUse'});
for (const [offset, opacity] of [[0, 0], [.45, .35], [1, 1]]) {
  trailFade.append(svgNode('stop', {offset, 'stop-color': 'var(--orange)', 'stop-opacity': opacity}));
}
definitions.append(trailFade);
const stateGrip = plane.querySelector('#state-grip');
const shaftGrip = plane.querySelector('#state-shaft-grip');
const viewBox = sphere.viewBox.baseVal;
viewBox.x = Number(getComputedStyle(plane).getPropertyValue('--sphere-frame-x'));
let unitsPerPixel = viewBox.width / plane.clientWidth;
const reduceMotion = window.matchMedia('(prefers-reduced-motion: reduce)');
const compactLayout = window.matchMedia('(max-width: 720px)');
const defaultState = [90, 0];
const polarGuideRadius = radius * 1.35;
const polarGuideStart = 22.5;
const polarGuideScale = 135 / 180;
const phaseGuideRadius = 0.76;
const clamp = (value, min, max) => Math.min(max, Math.max(min, value));
const wrap = value => ((value % 360) + 360) % 360;
let [theta, phi] = defaultState;
let animation = 0;
let drag;
let trace = [];
let traceTimer;
let previousTip;
let lastTrailSample = -Infinity;

sphere.querySelector('.state-shaft').setAttribute('clip-path', `url(#${clipId})`);

function stateVector(polar, azimuth) {
  const circleRadius = Math.sin(polar * degrees);
  return [circleRadius * Math.cos(azimuth * degrees), circleRadius * Math.sin(azimuth * degrees), Math.cos(polar * degrees)];
}

function place(target, point) {
  target.style.left = `${100 * (point.x - viewBox.x) / viewBox.width}%`;
  target.style.top = `${100 * (point.y - viewBox.y) / viewBox.height}%`;
}

function endLine(line, point) {
  line.setAttribute('x2', point.x);
  line.setAttribute('y2', point.y);
}

function moveDot(dot, point) {
  dot.setAttribute('cx', point.x);
  dot.setAttribute('cy', point.y);
}

for (const axis of [[1, 0, 0], [0, 1, 0], [0, 0, 1]]) {
  const start = project(axis.map(value => -value));
  const end = project(axis);
  axisLines.append(svgNode('line', {x1: start.x, y1: start.y, x2: end.x, y2: end.y, class: 'sphere-axis'}));
}

const presets = [
  [0, 0, '|0⟩', 'Ket zero', 0, -47],
  [180, 0, '|1⟩', 'Ket one', 0, 47],
  [90, 0, '|+⟩', 'Ket plus', 32, 8],
  [90, 180, '|−⟩', 'Ket minus', -22, -30],
  [90, 90, '|+i⟩', 'Ket plus i', 23, -17],
  [90, 270, '|−i⟩', 'Ket minus i', -13, 26],
].map(([polar, azimuth, label, name, dx, dy]) => {
  const coordinates = stateVector(polar, azimuth);
  const point = project(coordinates);
  sphere.querySelector('#sphere-endpoints').append(svgNode('circle', {class: 'axis-dot', cx: point.x, cy: point.y, r: 2.65}));
  const button = document.createElement('button');
  button.type = 'button';
  button.className = 'sphere-preset';
  button.textContent = label;
  button.setAttribute('aria-label', name);
  let chance;
  if (polar !== 90) {
    button.classList.add('sphere-pole');
    const ket = document.createElement('span');
    ket.className = 'pole-ket';
    ket.textContent = label;
    chance = document.createElement('span');
    chance.className = 'pole-chance';
    button.replaceChildren(ket, chance);
  }
  interactions.append(button);
  const labelPosition = {x: point.x + dx, y: point.y + dy, halfWidth: 21, halfHeight: chance ? 21 : 18};
  place(button, labelPosition);

  const preview = () => {
    endLine(ghost, point);
    ghost.removeAttribute('hidden');
  };
  const hidePreview = () => ghost.setAttribute('hidden', '');
  button.addEventListener('pointerenter', event => {
    if (event.pointerType === 'mouse' && !drag) preview();
  });
  button.addEventListener('pointerleave', hidePreview);
  button.addEventListener('focus', () => {
    if (button.matches(':focus-visible')) preview();
  });
  button.addEventListener('blur', hidePreview);
  button.addEventListener('click', () => {
    hidePreview();
    easeToState(polar, azimuth);
  });
  return {polar, azimuth, coordinates, button, chance, name, labelPosition};
});

function orbitPoint(angle, value) {
  if (angle === 'theta') {
    const sweep = (polarGuideStart + value * polarGuideScale) * degrees;
    return {
      x: centerX + polarGuideRadius * Math.sin(sweep),
      y: centerY - polarGuideRadius * Math.cos(sweep),
    };
  }
  return project(stateVector(90, value).map(component => component * phaseGuideRadius));
}

function angleAtPoint(angle, point, previousValue) {
  const x = point.x - centerX;
  const y = centerY - point.y;
  if (Math.hypot(x, y) < 4) return previousValue;
  if (angle === 'theta') {
    const sweep = Math.atan2(Math.max(0, x), y) / degrees;
    return clamp((sweep - polarGuideStart) / polarGuideScale, 0, 180);
  }
  // Invert the projected ellipse into its equatorial circle before reading phase.
  const height = y / Math.sin(tilt);
  return wrap(Math.atan2(x * right[1] + height * right[0], x * right[0] - height * right[1]) / degrees);
}

const orbits = [
  {angle: 'theta', max: 180},
  {angle: 'phi', max: 359},
].map(orbit => {
  const {angle, max} = orbit;
  const track = sphere.querySelector(`#${angle}-orbit`);
  const grip = plane.querySelector(`#${angle}-grip`);
  const dot = sphere.querySelector(`#${angle}-handle`);
  const scrub = plane.querySelector(`#${angle}-scrub`);
  const readout = scrub.querySelector('span');
  if (angle === 'theta') {
    const start = orbitPoint('theta', 0);
    const end = orbitPoint('theta', 180);
    track.setAttribute('d', `M${start.x} ${start.y} A${polarGuideRadius} ${polarGuideRadius} 0 0 1 ${end.x} ${end.y}`);
  } else {
    let path = '';
    for (let value = 0; value <= 360; value += 3) {
      const point = orbitPoint('phi', value);
      path += `${value ? 'L' : 'M'}${point.x.toFixed(2)} ${point.y.toFixed(2)}`;
    }
    track.setAttribute('d', path);
  }

  const read = () => angle === 'theta' ? theta : phi;
  const write = value => angle === 'theta' ? setState(value, phi, true) : setState(theta, value, true);
  scrub.addEventListener('pointerdown', event => {
    beginDrag(event, scrub, {orbit, startValue: read(), scrub: true});
  });
  scrub.addEventListener('keydown', event => {
    const step = event.shiftKey ? 10 : 1;
    const increments = {ArrowRight: step, ArrowUp: step, ArrowLeft: -step, ArrowDown: -step, PageUp: 15, PageDown: -15};
    const increment = increments[event.key];
    if (increment === undefined && event.key !== 'Home' && event.key !== 'End') return;
    event.preventDefault();
    stopAnimation();
    const current = Math.round(read()) % 360;
    const value = clamp(event.key === 'Home' ? 0 : event.key === 'End' ? max : current + increment, 0, max);
    write(value);
    fadeTrail();
  });
  Object.assign(orbit, {grip, dot, scrub, readout, read, write});
  return orbit;
});

function positionShaftGrip(point) {
  const dx = point.x - centerX;
  const dy = point.y - centerY;
  const length = Math.hypot(dx, dy);
  const start = 18;
  shaftGrip.hidden = length < start + 6;
  if (shaftGrip.hidden) return;
  place(shaftGrip, {x: centerX + start * dx / length, y: centerY + start * dy / length});
  shaftGrip.style.width = `${100 * (length - start) / viewBox.width}%`;
  shaftGrip.style.setProperty('--shaft-angle', `${Math.atan2(dy, dx)}rad`);
}

function orbitReadoutPosition(angle, point) {
  if (angle === 'theta') return {x: point.x + 30 * unitsPerPixel, y: point.y - 17 * unitsPerPixel};
  const ringRadius = radius * phaseGuideRadius;
  const across = (point.x - centerX) / ringRadius;
  const down = (point.y - centerY) / (ringRadius * Math.sin(tilt));
  return {
    x: point.x - 12 * across - 20 * down,
    y: point.y - 24 * across - 16 * down,
  };
}

function placeOrbitReadout(orbit, point, dots, labels) {
  if (drag?.target === orbit.scrub) return;
  const polar = orbit.angle === 'theta';
  if (polar && compactLayout.matches) {
    // Anchor the readout to the bottom of the arc on mobile, where it clears the thumb path.
    const end = orbitPoint('theta', 180);
    orbit.labelPosition = {x: end.x + 32 * unitsPerPixel, y: end.y + 16 * unitsPerPixel};
    place(orbit.scrub, orbit.labelPosition);
    return;
  }
  const preferred = orbitReadoutPosition(orbit.angle, point);
  const alternatives = polar
    ? [preferred, {x: preferred.x, y: point.y + 27}, {x: point.x + 46, y: point.y - 43}, {x: point.x + 46, y: point.y + 43}, {x: point.x + 50, y: point.y - 65}, {x: point.x + 50, y: point.y + 65}]
    : [preferred, {x: point.x - 35, y: point.y - 25}, {x: point.x + 35, y: point.y + 25}, {x: point.x - 35, y: point.y + 25}, {x: point.x + 35, y: point.y - 25}];
  const side = (polar ? 28 : 21) * unitsPerPixel;
  const halfHeight = (polar ? 16 : 14) * unitsPerPixel;
  const gutter = polar ? 8 * unitsPerPixel : 0;
  const candidates = alternatives.map(({x, y}) => ({
    x: clamp(x, viewBox.x + side, viewBox.x + viewBox.width - side + gutter),
    y: clamp(y, viewBox.y + halfHeight, viewBox.y + viewBox.height - halfHeight),
  }));
  let best = candidates[0];
  let bestScore = Infinity;
  for (const candidate of candidates) {
    const dotCollisions = dots.filter(dot => Math.hypot(candidate.x - dot.x, candidate.y - dot.y) < dot.clearance * unitsPerPixel).length;
    const labelCollisions = labels.filter(label => {
      const horizontal = polar ? side + label.halfWidth * unitsPerPixel : 38 * unitsPerPixel;
      const vertical = polar ? halfHeight + label.halfHeight * unitsPerPixel : 25 * unitsPerPixel;
      return Math.abs(candidate.x - label.x) < horizontal && Math.abs(candidate.y - label.y) < vertical;
    }).length;
    const readoutEdge = Math.hypot(
      Math.max(0, Math.abs(candidate.x - centerX) - side),
      Math.max(0, Math.abs(candidate.y - centerY) - halfHeight),
    );
    const insideSphere = polar && readoutEdge < radius + 2;
    const textHalfWidth = 21 * unitsPerPixel;
    const textHalfHeight = 11 * unitsPerPixel;
    const textX = Math.abs(candidate.x - centerX);
    const textY = Math.abs(candidate.y - centerY);
    const nearRadius = Math.hypot(Math.max(0, textX - textHalfWidth), Math.max(0, textY - textHalfHeight));
    const farRadius = Math.hypot(textX + textHalfWidth, textY + textHalfHeight);
    const crossesArc = polar && nearRadius < polarGuideRadius + 2 && farRadius > polarGuideRadius - 2;
    const score = 2 * dotCollisions + (polar ? 4 : 1) * labelCollisions
      + 6 * Number(insideSphere) + 3 * Number(crossesArc);
    if (score >= bestScore) continue;
    best = candidate;
    bestScore = score;
    if (!score) break;
  }
  orbit.labelPosition = best;
  place(orbit.scrub, best);
}

function drawState(moving = false) {
  const point = project(stateVector(theta, phi));
  const lastTip = previousTip;
  previousTip = point;
  endLine(vector, point);
  endLine(shadow, point);
  moveDot(tip, point);
  moveDot(halo, point);
  place(stateGrip, point);
  positionShaftGrip(point);
  vector.classList.toggle('behind', !point.near);
  tip.classList.toggle('behind', !point.near);
  shadow.style.visibility = point.near ? 'visible' : 'hidden';

  const positions = orbits.map(orbit => orbitPoint(orbit.angle, orbit.read()));
  const dots = [{...point, clearance: 33}, ...positions.map(position => ({...position, clearance: 24}))];
  const labels = presets.map(preset => preset.labelPosition);
  for (const [index, orbit] of orbits.entries()) {
    const value = orbit.read();
    const rounded = Math.round(value) % 360;
    const position = positions[index];
    place(orbit.grip, position);
    moveDot(orbit.dot, position);
    placeOrbitReadout(orbit, position, dots, labels);
    if (orbit.labelPosition) labels.push(orbit.labelPosition);
    orbit.readout.textContent = `${rounded}°`;
    orbit.scrub.setAttribute('aria-valuenow', rounded);
    orbit.scrub.setAttribute('aria-valuetext', `${rounded} degrees`);
  }
  const halfAngle = theta * degrees / 2;
  for (const preset of presets) {
    const selected = theta === preset.polar && (theta !== 90 || phi === preset.azimuth);
    preset.button.setAttribute('aria-pressed', selected);
    if (preset.chance) {
      const probability = (preset.polar === 0 ? Math.cos(halfAngle) : Math.sin(halfAngle)) ** 2;
      const percent = `${Math.round(100 * probability)}%`;
      preset.button.style.setProperty('--probability', probability.toFixed(3));
      if (preset.chance.textContent !== percent) {
        preset.chance.textContent = percent;
        preset.button.setAttribute('aria-label', `${preset.name}, ${percent} measurement probability`);
      }
    }
  }

  if (moving && !reduceMotion.matches) updateTrail(lastTip, point);
}

function updateTrail(lastTip, point) {
  const now = performance.now();
  if (now - lastTrailSample > 100) trace = [];
  const previous = trace.at(-1) ?? lastTip;
  if (!previous || Math.hypot(point.x - previous.x, point.y - previous.y) < 1.25) return;
  if (!trace.length) trace.push(previous);
  trace.push(point);
  lastTrailSample = now;
  if (trace.length > 18) trace.shift();

  const start = trace[0];
  const coordinates = ({x, y}) => `${x.toFixed(2)} ${y.toFixed(2)}`;
  let path = `M${coordinates(start)}`;
  for (let index = 1; index < trace.length - 1; index++) {
    const a = trace[index];
    const b = trace[index + 1];
    path += ` Q${coordinates(a)} ${coordinates({x: (a.x + b.x) / 2, y: (a.y + b.y) / 2})}`;
  }
  trail.setAttribute('d', `${path} L${coordinates(point)}`);
  const fadeStart = Math.hypot(point.x - start.x, point.y - start.y) > 1 ? start : previous;
  trailFade.setAttribute('x1', fadeStart.x);
  trailFade.setAttribute('y1', fadeStart.y);
  trailFade.setAttribute('x2', point.x);
  trailFade.setAttribute('y2', point.y);
  trail.classList.add('is-visible');
  clearTimeout(traceTimer);
  traceTimer = setTimeout(fadeTrail, 100);
}

function fadeTrail() {
  clearTimeout(traceTimer);
  trace = [];
  trail.classList.remove('is-visible');
}

function setState(polar, azimuth, moving = false) {
  theta = clamp(polar, 0, 180);
  phi = wrap(azimuth);
  drawState(moving);
}

function anglesFromVector([x, y, z]) {
  const flat = Math.hypot(x, y);
  return [Math.atan2(flat, z) / degrees, flat < 1e-9 ? phi : wrap(Math.atan2(y, x) / degrees)];
}

function stopAnimation() {
  cancelAnimationFrame(animation);
  animation = 0;
  fadeTrail();
}

function easeToState(polar, azimuth) {
  stopAnimation();
  const start = stateVector(theta, phi);
  const end = stateVector(polar, azimuth);
  const component = clamp(dotProduct(start, end), -1, 1);
  if (reduceMotion.matches || component > 1 - 1e-12) {
    setState(polar, azimuth);
    return;
  }

  // Interpolate on the unit sphere. Antipodes need a chosen great-circle plane.
  const rotation = Math.acos(component);
  let tangent = end.map((value, index) => value - component * start[index]);
  if (Math.hypot(...tangent) < 1e-8) {
    tangent = toward.map((value, index) => value - dotProduct(toward, start) * start[index]);
  }
  const length = Math.hypot(...tangent);
  tangent = tangent.map(value => value / length);
  const began = performance.now();
  function frame(time) {
    const progress = Math.min(1, (time - began) / 330);
    if (progress === 1 || reduceMotion.matches) {
      animation = 0;
      setState(polar, azimuth, true);
      fadeTrail();
      return;
    }
    const arc = rotation * (1 - (1 - progress) ** 3);
    const position = start.map((value, index) => value * Math.cos(arc) + tangent[index] * Math.sin(arc));
    setState(...anglesFromVector(position), true);
    animation = requestAnimationFrame(frame);
  }
  animation = requestAnimationFrame(frame);
}

function localPointer(event) {
  return new DOMPoint(event.clientX, event.clientY).matrixTransform(sphere.getScreenCTM().inverse());
}

function beginDrag(event, target, options, anchor) {
  if (!event.isPrimary || event.button !== 0) return;
  if (drag) endDrag(false);
  if (options.scrub) target.focus({preventScroll: true});
  stopAnimation();
  ghost.setAttribute('hidden', '');
  const pointer = localPointer(event);
  drag = {
    ...options,
    id: event.pointerId,
    target,
    x: event.clientX,
    y: event.clientY,
    offsetX: anchor ? pointer.x - anchor.x : 0,
    offsetY: anchor ? pointer.y - anchor.y : 0,
  };
  target.classList.add('is-held');
  if (drag.orbit) plane.dataset.activeAngle = drag.orbit.angle;
  else plane.dataset.grabbing = 'vector';
  // Capture on the stationary surface even as the grip moves away from the pointer.
  plane.setPointerCapture(event.pointerId);
  event.preventDefault();
}

function grabPoint(event) {
  const grip = event.currentTarget;
  const pointer = localPointer(event);
  const tipPoint = project(stateVector(theta, phi));
  let nearest = {target: stateGrip, anchor: tipPoint, options: {near: tipPoint.near}};
  let distance = Math.hypot(pointer.x - tipPoint.x, pointer.y - tipPoint.y);
  // The invisible hit areas can overlap in the projection. Give the nearest visible dot priority.
  if (grip !== shaftGrip) {
    for (const orbit of orbits) {
      const startValue = orbit.read();
      const anchor = orbitPoint(orbit.angle, startValue);
      const gap = Math.hypot(pointer.x - anchor.x, pointer.y - anchor.y);
      if (gap >= distance) continue;
      distance = gap;
      nearest = {target: orbit.grip, anchor, options: {orbit, startValue}};
    }
  }
  beginDrag(event, nearest.target, nearest.options, nearest.anchor);
}

for (const grip of [stateGrip, shaftGrip, ...orbits.map(orbit => orbit.grip)]) {
  grip.addEventListener('pointerdown', grabPoint);
}

function dragStateTip(point) {
  const across = (point.x - centerX) / radius;
  const upward = (centerY - point.y) / radius;
  const radial = Math.hypot(across, upward);
  const scale = Math.max(1, radial);
  // Keep the dragged point on its current hemisphere. Both angular guides span the full state space.
  const depth = (drag.near ? 1 : -1) * Math.sqrt(Math.max(0, 1 - radial ** 2));
  const coordinates = right.map((value, index) => value * across / scale + up[index] * upward / scale + toward[index] * depth);
  let best;
  let proximity = Math.cos(9 * degrees);
  for (const preset of presets) {
    const alignment = dotProduct(coordinates, preset.coordinates);
    if (alignment > proximity) {
      best = preset;
      proximity = alignment;
    }
  }
  drag.snap = proximity > Math.cos(3 * degrees) ? best : undefined;
  const pull = best ? 0.52 * (1 - Math.acos(clamp(proximity, -1, 1)) / (9 * degrees)) ** 2 : 0;
  const nudged = best ? coordinates.map((value, index) => value * (1 - pull) + best.coordinates[index] * pull) : coordinates;
  setState(...anglesFromVector(nudged), true);
}

document.addEventListener('pointermove', event => {
  if (drag?.id !== event.pointerId) return;
  if (event.pointerType === 'mouse' && !(event.buttons & 1)) {
    endDrag(false);
    return;
  }
  if (!drag.moved && Math.hypot(event.clientX - drag.x, event.clientY - drag.y) < 3) return;
  drag.moved = true;
  const pointer = localPointer(event);
  const point = {x: pointer.x - drag.offsetX, y: pointer.y - drag.offsetY};
  if (drag.scrub) {
    drag.orbit.write(drag.startValue + (event.clientX - drag.x) * 0.9);
  } else if (drag.orbit) {
    drag.orbit.write(angleAtPoint(drag.orbit.angle, point, drag.startValue));
  } else {
    dragStateTip(point);
  }
});

function endDrag(commit) {
  if (!drag) return;
  const {target, snap, scrub, moved, orbit, startValue, x, y} = drag;
  drag = undefined;
  target.classList.remove('is-held');
  delete plane.dataset.activeAngle;
  delete plane.dataset.grabbing;
  if (commit && scrub && !moved) orbit.write(startValue + 5);
  else if (scrub) drawState();
  fadeTrail();
  if (commit && snap) easeToState(snap.polar, snap.azimuth);
  if (commit && !moved && !scrub) {
    // A near-by grab target may cover a ket. A tap still selects that ket.
    document.elementsFromPoint(x, y).find(element => element.matches('.sphere-preset'))?.click();
  }
}

document.addEventListener('pointerup', event => {
  if (drag?.id === event.pointerId) endDrag(true);
});
document.addEventListener('pointercancel', event => {
  if (drag?.id === event.pointerId) endDrag(false);
});
plane.addEventListener('lostpointercapture', event => {
  // Capture can be lost mid-move. Document events still finish a pressed gesture.
  if (drag?.id === event.pointerId && event.pointerType === 'mouse' && !(event.buttons & 1)) endDrag(false);
});
window.addEventListener('blur', () => endDrag(false));

const reset = plane.querySelector('.sphere-reset');
place(reset, {x: centerX, y: centerY});
reset.addEventListener('click', event => {
  if (event.detail === 0) easeToState(...defaultState);
});

let lastCenterTap = -Infinity;
plane.addEventListener('click', event => {
  if (event.detail === 0) return;
  const point = localPointer(event);
  if (Math.hypot(point.x - centerX, point.y - centerY) > 15) {
    lastCenterTap = -Infinity;
    return;
  }
  const now = performance.now();
  if (now - lastCenterTap < 380 || event.detail === 2) {
    easeToState(...defaultState);
    lastCenterTap = -Infinity;
  } else {
    lastCenterTap = now;
  }
});

drawState();
interactions.hidden = false;
new ResizeObserver(() => {
  const frameX = Number(getComputedStyle(plane).getPropertyValue('--sphere-frame-x'));
  if (viewBox.x !== frameX) {
    viewBox.x = frameX;
    for (const {button, labelPosition} of presets) place(button, labelPosition);
    place(reset, {x: centerX, y: centerY});
  }
  unitsPerPixel = viewBox.width / plane.clientWidth;
  drawState();
}).observe(plane);
