function connectChoices(figure, attribute, select) {
  const choices = [...figure.querySelectorAll(`button[${attribute}]`)];
  choices.forEach(choice => {
    choice.addEventListener('click', () => {
      if (choice.getAttribute('aria-pressed') === 'true') return;
      select(choice.getAttribute(attribute));
      choices.forEach(button => button.setAttribute('aria-pressed', button === choice));
    });
  });
}

for (const figure of document.querySelectorAll('[data-chain]')) {
  // Rounded errors above full-space exact diagonalization from the saved QFlow runs.
  const gaps = {2: {h6: '0.4', h8: '1.4'}, 3: {h6: '5.4', h8: '12.7'}};
  const chains = ['h6', 'h8'].map(name => ({
    name,
    atoms: [...figure.querySelectorAll(`.chain-${name} circle`)],
    gap: figure.querySelector(`[data-gap="${name}"]`),
  }));
  const guide = figure.querySelector('.spacing-guide');
  const spacingLabel = figure.querySelector('.spacing-label');
  const description = figure.querySelector('desc');
  const center = 217;
  connectChoices(figure, 'data-spacing', spacing => {
    const scale = Number(spacing) * 15.5;
    for (const {name, atoms, gap} of chains) {
      atoms.forEach((atom, index) => atom.setAttribute('cx', center + (index - (atoms.length - 1) / 2) * scale));
      gap.textContent = gaps[spacing][name];
    }
    guide.setAttribute('d', `M${center - scale / 2} 121V140H${center + scale / 2}V121`);
    const label = `${Number(spacing).toFixed(1)} bohr`;
    spacingLabel.textContent = label;
    description.textContent = `Schematic nuclear positions with uniform spacing of ${label}.`;
  });
}

for (const figure of document.querySelectorAll('[data-recovery]')) {
  const points = [...figure.querySelectorAll('.recovery-dot')];
  const reading = figure.querySelector('[data-recovery-count]');
  const gap = figure.querySelector('[data-recovery-gap]');
  connectChoices(figure, 'data-checkpoint', checkpoint => {
    points.forEach((point, index) => point.classList.toggle('is-current', index === Number(checkpoint)));
    const selected = figure.querySelector(`[data-checkpoint="${checkpoint}"]`);
    reading.textContent = selected.dataset.count;
    gap.textContent = selected.dataset.checkpointGap;
  });
}

for (const figure of document.querySelectorAll('[data-placement]')) {
  const size = Number(figure.dataset.size);
  const retained = new Set(figure.dataset.retained.split(',').map(Number));
  const selected = figure.dataset.selected.split(',').map(Number);
  const candidates = figure.querySelector('.city-candidates');
  const stations = figure.querySelector('.city-stations');
  const locations = Array.from({length: size ** 2}, (_, id) => ({
    x: 25 + (id % size) * 14,
    y: 25 + (size - 1 - Math.floor(id / size)) * 14,
  }));
  function marker(id, style, radius) {
    const dot = document.createElementNS('http://www.w3.org/2000/svg', 'circle');
    dot.setAttribute('class', style);
    dot.setAttribute('cx', locations[id].x);
    dot.setAttribute('cy', locations[id].y);
    dot.setAttribute('r', radius);
    return dot;
  }
  candidates.append(...locations.map((_, id) => marker(id, retained.has(id) ? 'is-retained' : 'is-pruned', 2.2)));
  stations.append(...selected.map(id => marker(id, 'city-station', 4.6)));

  const stages = {
    original: ['225 candidates', 'before screening', 'The full synthetic corridor spans 225 candidate cells.'],
    pruned: ['57 retained', '74.7% screened out', 'Fifty-seven of 225 candidate cells survive screening in the synthetic corridor.'],
    solution: ['4 sites selected', 'GA score −9.2957', 'The saved classical genetic algorithm selected sites 71, 128, 146, and 192 from the retained candidate space.'],
  };
  const description = figure.querySelector('desc');
  const result = figure.querySelector('[data-placement-result]');
  connectChoices(figure, 'data-placement-stage', stage => {
    const [value, context, alt] = stages[stage];
    figure.dataset.stage = stage;
    description.textContent = alt;
    const emphasis = document.createElement('strong');
    emphasis.textContent = value;
    result.replaceChildren(emphasis, ` · ${context}`);
  });
}
