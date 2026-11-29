const projectNav = document.querySelector('.project-nav');

function highlightProject() {
  const activeHash = location.hash === '#hgqa' ? '#evcp' : location.hash;
  for (const link of projectNav.querySelectorAll('a')) {
    if (activeHash && link.hash === activeHash && link.pathname === location.pathname) {
      link.setAttribute('aria-current', 'location');
    } else {
      link.removeAttribute('aria-current');
    }
  }
}

window.addEventListener('hashchange', highlightProject);
highlightProject();

const figure = document.querySelector('#recovery-chart');
const canvas = document.querySelector('#recovery-canvas');
const drawing = canvas?.getContext('2d');

if (drawing && 'ResizeObserver' in window) {
  const markers = document.querySelector('#recovery-points');
  const tooltip = document.querySelector('#recovery-tip');
  const points = Array.from(document.querySelectorAll('#recovery-data tbody tr'), (row) => {
    const countLabel = row.querySelector('th').textContent.trim();
    const gapLabel = row.querySelector('td').textContent.trim();
    return {
      count: Number(countLabel.replaceAll(',', '')),
      gap: Number(gapLabel.replace('−', '-')),
      countLabel,
      gapLabel,
    };
  });

  figure.hidden = false;
  const palette = getComputedStyle(figure);
  const trace = palette.getPropertyValue('--plot-trace').trim();
  const labelColor = palette.getPropertyValue('--plot-label').trim();
  const grid = palette.getPropertyValue('--plot-grid').trim();
  const logMin = Math.log10(40);
  const logMax = Math.log10(70000);
  let active = null;

  function hideTooltip() {
    active?.removeAttribute('aria-describedby');
    active = null;
    tooltip.hidden = true;
  }

  function positionTooltip() {
    const x = Number.parseFloat(active.style.left);
    const y = Number.parseFloat(active.style.top);
    const width = canvas.clientWidth;
    const tipWidth = tooltip.offsetWidth;
    const tipHeight = tooltip.offsetHeight;
    tooltip.style.left = `${Math.max(0, Math.min(x - tipWidth / 2, width - tipWidth))}px`;
    tooltip.style.top = `${y > tipHeight + 12 ? y - tipHeight - 12 : y + 14}px`;
  }

  const buttons = points.map((point) => {
    const button = document.createElement('button');
    button.type = 'button';
    button.className = 'plot-point';
    button.setAttribute('aria-label', `${point.countLabel} determinants`);

    function showTooltip() {
      hideTooltip();
      active = button;
      tooltip.textContent = `${point.countLabel} determinants · ${point.gapLabel} mHa above FCI`;
      tooltip.hidden = false;
      button.setAttribute('aria-describedby', tooltip.id);
      positionTooltip();
    }

    button.addEventListener('pointerenter', showTooltip);
    button.addEventListener('pointerleave', (event) => {
      if (event.pointerType !== 'touch' && document.activeElement !== button) hideTooltip();
    });
    button.addEventListener('focus', showTooltip);
    button.addEventListener('blur', hideTooltip);
    button.addEventListener('click', showTooltip);
    button.addEventListener('keydown', (event) => {
      if (event.key === 'Escape') hideTooltip();
    });
    markers.append(button);
    return button;
  });

  document.addEventListener('click', (event) => {
    if (!markers.contains(event.target)) hideTooltip();
  });
  window.addEventListener('hashchange', hideTooltip);

  function drawPlot() {
    const { width, height } = canvas.getBoundingClientRect();
    if (!width || !height) return;

    const scale = window.devicePixelRatio || 1;
    canvas.width = Math.round(width * scale);
    canvas.height = Math.round(height * scale);
    drawing.setTransform(scale, 0, 0, scale, 0, 0);

    const left = 43;
    const right = width - 17;
    const top = 15;
    const bottom = height - 30;
    const x = (count) => left + (Math.log10(count) - logMin) / (logMax - logMin) * (right - left);
    const y = (gap) => bottom - gap / 0.08 * (bottom - top);

    drawing.font = '12px system-ui, sans-serif';
    drawing.textBaseline = 'middle';
    drawing.textAlign = 'right';
    drawing.fillStyle = labelColor;
    drawing.strokeStyle = grid;
    drawing.lineWidth = 1;
    for (const tick of [0, 0.02, 0.04, 0.06, 0.08]) {
      const row = y(tick);
      drawing.beginPath();
      drawing.moveTo(left, row);
      drawing.lineTo(right, row);
      drawing.stroke();
      drawing.fillText(tick.toFixed(2), left - 8, row);
    }
    drawing.textAlign = 'center';
    for (const [tick, label] of [[50, '50'], [500, '500'], [5000, '5k'], [50000, '50k']]) {
      drawing.fillText(label, x(tick), bottom + 16);
    }

    drawing.beginPath();
    drawing.moveTo(x(points[0].count), y(points[0].gap));
    for (const point of points.slice(1)) drawing.lineTo(x(point.count), y(point.gap));
    drawing.strokeStyle = trace;
    drawing.lineWidth = 3;
    drawing.lineJoin = 'round';
    drawing.stroke();

    for (const [index, point] of points.entries()) {
      buttons[index].style.left = `${x(point.count)}px`;
      buttons[index].style.top = `${y(point.gap)}px`;
    }
    if (active) positionTooltip();
  }

  const observer = new ResizeObserver(drawPlot);
  observer.observe(canvas);
  drawPlot();
}
