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
const defaultYaw = Math.PI / 6;
const defaultTilt = Math.PI / 9;
let yaw = defaultYaw;
let tilt = defaultTilt;
let right, toward, up;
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
].map(circle => {
  const far = svgNode('path', {class: 'sphere-grid far'});
  const near = svgNode('path', {class: 'sphere-grid'});
  sphereGrid.append(far, near);
  return {circle, far, near};
});

function hemisphereArc(circle, start) {
  const segments = 48;
  return Array.from({length: segments + 1}, (_, index) => {
    const point = project(circle(start + Math.PI * index / segments));
    return `${index === 0 ? 'M' : 'L'}${point.x.toFixed(3)} ${point.y.toFixed(3)}`;
  }).join(' ');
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
const viewGrip = plane.querySelector('.view-grip');
viewGrip.style.width = `${200 * radius / sphere.viewBox.baseVal.width}%`;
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
let viewDrag;
let viewFrame = 0;
let pendingView;
let ghostCoordinates;
let viewMovedSincePress = false;
const rotationSpeed = 48 * degrees / 6000;
const rotationRampDuration = 500;
const rotationPointers = new Set();
let rotationFrame = 0;
let rotationRate = 0;
let lastRotationFrame;
let sphereInView = false;
let pointerOverSphere = false;
let sphereHasKeyboardFocus = false;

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

const axes = [[1, 0, 0], [0, 1, 0], [0, 0, 1]].map(axis => {
  const line = svgNode('line', {class: 'sphere-axis'});
  axisLines.append(line);
  return {axis, opposite: axis.map(value => -value), line};
});

const presets = [
  [0, 0, '|0⟩', 'Ket zero'],
  [180, 0, '|1⟩', 'Ket one'],
  [90, 0, '|+⟩', 'Ket plus'],
  [90, 180, '|−⟩', 'Ket minus'],
  [90, 90, '|+i⟩', 'Ket plus i'],
  [90, 270, '|−i⟩', 'Ket minus i'],
].map(([polar, azimuth, label, name]) => {
  const coordinates = stateVector(polar, azimuth);
  const endpoint = svgNode('circle', {class: 'axis-dot', r: 2.65});
  sphere.querySelector('#sphere-endpoints').append(endpoint);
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
  const preview = () => {
    ghostCoordinates = coordinates;
    endLine(ghost, project(coordinates));
    ghost.removeAttribute('hidden');
  };
  const hidePreview = () => ghost.setAttribute('hidden', '');
  button.addEventListener('pointerenter', event => {
    if (event.pointerType === 'mouse' && !drag && !viewDrag) preview();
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
  return {polar, azimuth, coordinates, button, endpoint, chance, name};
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
  Object.assign(orbit, {track, grip, dot, scrub, readout, read, write});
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
    : [
      preferred,
      {x: point.x - 35, y: point.y - 25}, {x: point.x + 35, y: point.y + 25},
      {x: point.x - 35, y: point.y + 25}, {x: point.x + 35, y: point.y - 25},
      {x: point.x, y: point.y - 45}, {x: point.x, y: point.y + 45},
    ];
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
      const horizontal = side + label.halfWidth * unitsPerPixel;
      const vertical = halfHeight + label.halfHeight * unitsPerPixel;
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

  if (moving && !reduceMotion.matches && !viewDrag?.moved) updateTrail(lastTip, point);
}

function drawView() {
  right = [Math.cos(yaw), Math.sin(yaw), 0];
  toward = [Math.sin(yaw) * Math.cos(tilt), -Math.cos(yaw) * Math.cos(tilt), Math.sin(tilt)];
  up = [-Math.sin(yaw) * Math.sin(tilt), Math.cos(yaw) * Math.sin(tilt), Math.cos(tilt)];
  for (const {circle, far, near} of circles) {
    const midpoint = Math.atan2(dotProduct(toward, circle(Math.PI / 2)), dotProduct(toward, circle(0)));
    far.setAttribute('d', hemisphereArc(circle, midpoint + Math.PI / 2));
    near.setAttribute('d', hemisphereArc(circle, midpoint - Math.PI / 2));
  }
  for (const {axis, opposite, line} of axes) {
    const start = project(opposite);
    line.setAttribute('x1', start.x);
    line.setAttribute('y1', start.y);
    endLine(line, project(axis));
  }

  const ringRadius = radius * phaseGuideRadius;
  const ringHeight = ringRadius * Math.sin(tilt);
  const span = ringRadius * 2;
  orbits[1].track.setAttribute('d',
    `M${centerX - ringRadius} ${centerY} a${ringRadius} ${ringHeight} 0 1 0 ${span} 0 a${ringRadius} ${ringHeight} 0 1 0 ${-span} 0`);
  // At steeper views, keep the equatorial labels clear of the pole probabilities.
  const latitudeOffset = 27 - Math.max(0, tilt / degrees - 25) * .8;
  for (const preset of presets) {
    const point = project(preset.coordinates);
    moveDot(preset.endpoint, point);
    preset.endpoint.classList.toggle('is-far', !point.near);
    const horizontal = (point.x - centerX) / radius;
    const vertical = (point.y - centerY) / (radius * Math.sin(tilt));
    const poleSign = preset.polar === 0 ? -1 : 1;
    preset.labelPosition = {
      x: point.x + 24 * horizontal,
      y: preset.chance
        ? centerY + poleSign * Math.max(radius + 25, Math.abs(point.y - centerY) + 47)
        : point.y + latitudeOffset * vertical,
      halfWidth: 21,
      halfHeight: preset.chance ? 21 : 18,
    };
    place(preset.button, preset.labelPosition);
  }
  if (!ghost.hasAttribute('hidden') && ghostCoordinates) endLine(ghost, project(ghostCoordinates));
  drawState();
}

function turnView(nextYaw, nextTilt) {
  pendingView = [nextYaw, clamp(nextTilt, 13 * degrees, 42 * degrees)];
  if (viewFrame) return;
  viewFrame = requestAnimationFrame(() => {
    viewFrame = 0;
    [yaw, tilt] = pendingView;
    pendingView = undefined;
    drawView();
  });
}

function updateRotation() {
  const canMove = sphereInView && !document.hidden && !reduceMotion.matches
    && !sphereHasKeyboardFocus && !rotationPointers.size;
  if (canMove && (!pointerOverSphere || rotationRate > 0)) {
    if (!rotationFrame) rotationFrame = requestAnimationFrame(rotateView);
  } else {
    cancelAnimationFrame(rotationFrame);
    rotationFrame = 0;
    rotationRate = 0;
    lastRotationFrame = undefined;
  }
}

function rotateView(time) {
  rotationFrame = 0;
  const elapsed = lastRotationFrame === undefined ? 0 : time - lastRotationFrame;
  const target = pointerOverSphere ? 0 : 1;
  const timeToTarget = Math.abs(target - rotationRate) * rotationRampDuration;
  const rampTime = Math.min(elapsed, timeToTarget);
  const nextRate = elapsed >= timeToTarget
    ? target
    : rotationRate + Math.sign(target - rotationRate) * rampTime / rotationRampDuration;
  const advance = (rotationRate + nextRate) * rampTime / 2 + target * (elapsed - rampTime);
  rotationRate = nextRate;
  if (advance > 0 && !pendingView) {
    yaw = (yaw + advance * rotationSpeed) % (2 * Math.PI);
    drawView();
  }
  lastRotationFrame = time;
  updateRotation();
}

plane.addEventListener('pointerenter', event => {
  if (event.pointerType === 'touch') return;
  pointerOverSphere = true;
  updateRotation();
});
plane.addEventListener('pointerleave', event => {
  if (event.pointerType === 'touch') return;
  pointerOverSphere = false;
  updateRotation();
});

function updateKeyboardFocus() {
  const focused = document.activeElement;
  sphereHasKeyboardFocus = plane.contains(focused) && focused.matches(':focus-visible');
  updateRotation();
}

plane.addEventListener('focusin', updateKeyboardFocus);
plane.addEventListener('focusout', () => queueMicrotask(updateKeyboardFocus));
plane.addEventListener('keydown', () => {
  sphereHasKeyboardFocus = true;
  updateRotation();
});
document.addEventListener('visibilitychange', updateRotation);
reduceMotion.addEventListener('change', updateRotation);

function releaseRotationPointer(event) {
  if (!rotationPointers.delete(event.pointerId)) return;
  if (event.pointerType !== 'touch') {
    pointerOverSphere = plane.contains(document.elementFromPoint(event.clientX, event.clientY));
  }
  updateRotation();
}

document.addEventListener('pointerup', releaseRotationPointer);
document.addEventListener('pointercancel', releaseRotationPointer);
window.addEventListener('blur', () => {
  rotationPointers.clear();
  updateRotation();
});

viewGrip.addEventListener('pointerdown', event => {
  if (!event.isPrimary || event.button !== 0 || drag) return;
  const [startYaw, startTilt] = pendingView ?? [yaw, tilt];
  viewDrag = {id: event.pointerId, x: event.clientX, y: event.clientY, startYaw, startTilt};
  plane.setPointerCapture(event.pointerId);
});

document.addEventListener('pointermove', event => {
  if (viewDrag?.id !== event.pointerId) return;
  if (event.pointerType === 'mouse' && !(event.buttons & 1)) {
    finishViewDrag(event);
    return;
  }
  const dx = event.clientX - viewDrag.x;
  const dy = event.clientY - viewDrag.y;
  const touch = event.pointerType === 'touch';
  if (!viewDrag.moved) {
    if (Math.hypot(dx, dy) < (touch ? 7 : 3) || (touch && Math.abs(dx) <= Math.abs(dy))) return;
    viewDrag.moved = true;
    viewMovedSincePress = true;
    plane.dataset.turning = '';
    ghost.setAttribute('hidden', '');
    fadeTrail();
    trail.removeAttribute('d');
  }
  const scale = Math.PI * unitsPerPixel / (2 * radius);
  turnView(viewDrag.startYaw - dx * scale, viewDrag.startTilt + (touch ? 0 : dy * scale * .55));
});

function finishViewDrag(event) {
  if (!viewDrag || (event.type !== 'blur' && viewDrag.id !== event.pointerId)) return;
  viewDrag = undefined;
  delete plane.dataset.turning;
}

for (const event of ['pointerup', 'pointercancel']) {
  document.addEventListener(event, finishViewDrag);
}
window.addEventListener('blur', finishViewDrag);
viewGrip.addEventListener('click', event => {
  event.stopPropagation();
  if (event.detail === 0) turnView(defaultYaw, defaultTilt);
});
plane.addEventListener('pointerdown', event => {
  viewMovedSincePress = false;
  if (event.button !== 0) return;
  rotationPointers.add(event.pointerId);
  sphereHasKeyboardFocus = false;
  updateRotation();
}, {capture: true});

viewGrip.addEventListener('keydown', event => {
  const step = 10 * degrees;
  const [nextYaw, nextTilt] = pendingView ?? [yaw, tilt];
  if (event.key === 'ArrowLeft') turnView(nextYaw + step, nextTilt);
  else if (event.key === 'ArrowRight') turnView(nextYaw - step, nextTilt);
  else if (event.key === 'ArrowUp') turnView(nextYaw, nextTilt - step);
  else if (event.key === 'ArrowDown') turnView(nextYaw, nextTilt + step);
  else if (event.key === 'Home') turnView(defaultYaw, defaultTilt);
  else return;
  event.preventDefault();
});

plane.addEventListener('dblclick', event => {
  if (!viewMovedSincePress && document.elementFromPoint(event.clientX, event.clientY) === viewGrip) {
    turnView(defaultYaw, defaultTilt);
  }
});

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
  if (!event.isPrimary || event.button !== 0 || viewDrag) return;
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
place(viewGrip, {x: centerX, y: centerY});
reset.addEventListener('click', event => {
  if (event.detail === 0) easeToState(...defaultState);
});

let lastCenterTap = -Infinity;
plane.addEventListener('click', event => {
  if (event.detail === 0 || viewMovedSincePress) return;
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

drawView();
interactions.hidden = false;
new IntersectionObserver(([entry]) => {
  sphereInView = entry.intersectionRatio >= .45;
  updateRotation();
}, {threshold: .45}).observe(plane);
new ResizeObserver(() => {
  const frameX = Number(getComputedStyle(plane).getPropertyValue('--sphere-frame-x'));
  if (viewBox.x !== frameX) {
    viewBox.x = frameX;
    for (const {button, labelPosition} of presets) place(button, labelPosition);
    place(reset, {x: centerX, y: centerY});
    place(viewGrip, {x: centerX, y: centerY});
  }
  unitsPerPixel = viewBox.width / plane.clientWidth;
  drawState();
}).observe(plane);
