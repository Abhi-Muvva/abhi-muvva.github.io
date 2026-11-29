const timeline = document.querySelector('.journey-timeline');
const timelineViewport = timeline.parentElement;
const timelineEntries = timeline.querySelector('.timeline-entries');
const yearHeader = timeline.querySelector('.timeline-year-row');
const yearAxis = timeline.querySelector('.timeline-years');
const timelineDetail = document.querySelector('#timeline-detail');
const detailTitle = timelineDetail.querySelector('[data-timeline-title]');
const detailDate = timelineDetail.querySelector('[data-timeline-date]');
const detailContext = timelineDetail.querySelector('[data-timeline-context]');
const today = new Date();
const currentMonth = today.getFullYear() * 12 + today.getMonth();

function monthIndex(date, end = false) {
  const [year, month] = date.split('-').map(Number);
  return year * 12 + (month ? month - 1 : end ? 11 : 0);
}

const journeyEntries = Array.from(timelineEntries.children, row => {
  const source = row.querySelector('.timeline-entry');
  const title = source.querySelector('h3').textContent;
  const context = source.querySelector('p').textContent;
  const date = source.querySelector('.timeline-date').textContent;
  const ongoing = row.dataset.through === 'present';
  const from = monthIndex(row.dataset.from);
  const through = ongoing ? currentMonth : monthIndex(row.dataset.through, true);
  const months = through - from + 1;

  const label = document.createElement('button');
  label.type = 'button';
  label.className = 'timeline-label';
  label.setAttribute('aria-label', `${title}, ${context}, ${date}`);
  label.setAttribute('aria-controls', timelineDetail.id);
  label.setAttribute('aria-pressed', 'false');
  const labelTitle = document.createElement('span');
  labelTitle.textContent = row.dataset.title || title;
  const labelSubtitle = document.createElement('span');
  labelSubtitle.textContent = row.dataset.subtitle || context;
  label.append(labelTitle, labelSubtitle);
  row.append(label);
  source.hidden = true;

  return {
    row, label, band: row.querySelector('.timeline-bar'),
    from, through, months, title, context, date, ongoing, fullBand: months >= 6,
  };
});
const firstYear = Math.floor(Math.min(...journeyEntries.map(entry => entry.from)) / 12);
const lastYear = Math.floor(Math.max(...journeyEntries.map(entry => entry.through)) / 12);
const yearCount = lastYear - firstYear + 1;
const totalMonths = yearCount * 12;

timeline.classList.add('is-mapped');
timeline.style.setProperty('--year-count', yearCount);
yearAxis.replaceChildren(...Array.from({length: yearCount}, (_, index) => {
  const label = document.createElement('span');
  label.textContent = firstYear + index;
  return label;
}));

journeyEntries.sort((a, b) => b.from - a.from);
let selectedEntry = journeyEntries[0];

function showJourneyDetail(entry) {
  detailTitle.textContent = entry.title;
  detailDate.textContent = entry.date;
  detailContext.textContent = entry.context;
}

for (const entry of journeyEntries) {
  const {row, label, band, from, months} = entry;
  row.style.setProperty('--start', `${(from - firstYear * 12) / totalMonths * 100}%`);
  row.style.setProperty('--span', `${months / totalMonths * 100}%`);
  timelineEntries.append(row);
  const preview = event => {
    if (event.pointerType === 'mouse') showJourneyDetail(entry);
  };
  const restore = () => {
    showJourneyDetail(label === document.activeElement ? entry : selectedEntry);
  };
  const select = () => {
    selectedEntry.label.setAttribute('aria-pressed', 'false');
    selectedEntry = entry;
    label.setAttribute('aria-pressed', 'true');
    showJourneyDetail(entry);
  };
  for (const target of [label, band]) {
    target.addEventListener('pointerenter', preview);
    target.addEventListener('pointerleave', restore);
    target.addEventListener('click', select);
  }
  label.addEventListener('focus', () => showJourneyDetail(entry));
  label.addEventListener('blur', () => showJourneyDetail(selectedEntry));
}
selectedEntry.label.setAttribute('aria-pressed', 'true');
timelineDetail.hidden = false;
showJourneyDetail(selectedEntry);

const labelGap = 14;
const bandInset = 10;
const ongoingEndInset = 14;
const minBandLabelWidth = 128;
const fullBands = journeyEntries.filter(entry => entry.fullBand);
let previousOverflow;

function updateJourneyScroll() {
  const {scrollLeft, scrollTop, scrollWidth, scrollHeight, clientWidth, clientHeight} = timeline;
  const remaining = {
    left: scrollLeft,
    right: scrollWidth - clientWidth - scrollLeft,
    top: scrollTop,
    bottom: scrollHeight - clientHeight - scrollTop,
  };
  for (const [edge, distance] of Object.entries(remaining)) {
    timelineViewport.style.setProperty(`--timeline-fade-${edge}`, `${distance > 1 ? distance : 0}px`);
  }
}

function placeShortBarLabel(start, end, labelWidth, width) {
  const right = end + labelGap;
  const left = start - labelGap - labelWidth;
  if (right + labelWidth <= width) return {left: right, placement: 'after'};
  if (left >= 0) return {left, placement: 'before'};
  return {left: Math.min(start, Math.max(0, width - labelWidth)), placement: 'above'};
}

function layOutJourney() {
  const firstLayout = previousOverflow === undefined;
  const atRecentEnd = firstLayout || timeline.scrollLeft >= previousOverflow - 2;
  // Keep the date scale uniform and give longer entries room for a wrapped title.
  for (const {label} of fullBands) label.style.removeProperty('--band-label-width');
  const minMonthWidth = Math.max(0, ...fullBands.map(({label, months, ongoing}) => {
    const endInset = ongoing ? ongoingEndInset : bandInset;
    return (Math.min(label.offsetWidth, minBandLabelWidth) + bandInset + endInset) / months;
  }));
  timeline.style.setProperty('--annotated-width', `${Math.ceil(minMonthWidth * totalMonths)}px`);
  const width = timelineEntries.clientWidth;
  const monthWidth = width / totalMonths;

  for (const entry of journeyEntries) {
    const start = (entry.from - firstYear * 12) * monthWidth;
    const end = start + entry.months * monthWidth;
    if (entry.fullBand) {
      const endInset = entry.ongoing ? ongoingEndInset : bandInset;
      entry.label.style.setProperty('--band-label-width', `${end - start - bandInset - endInset}px`);
    }
    const position = entry.fullBand
      ? {left: start + bandInset, placement: 'inside'}
      : placeShortBarLabel(start, end, entry.label.offsetWidth, width);
    entry.row.style.setProperty('--label-left', `${position.left}px`);
    entry.row.dataset.placement = position.placement;
  }

  const overflow = timeline.scrollWidth - timeline.clientWidth;
  if (firstLayout) timeline.scrollTo(overflow, 0);
  else if (atRecentEnd) timeline.scrollLeft = overflow;
  previousOverflow = overflow;

  const verticalOverflow = timeline.scrollHeight - timeline.clientHeight;
  if (overflow > 1 || verticalOverflow > 1) timeline.tabIndex = 0;
  else timeline.removeAttribute('tabindex');
  timelineViewport.style.setProperty('--timeline-header-height', `${yearHeader.getBoundingClientRect().height}px`);
  timelineViewport.style.setProperty('--timeline-scrollbar-width', `${timeline.offsetWidth - timeline.clientWidth}px`);
  timelineViewport.style.setProperty('--timeline-scrollbar-height', `${timeline.offsetHeight - timeline.clientHeight}px`);
  updateJourneyScroll();
}

layOutJourney();
timeline.addEventListener('scroll', updateJourneyScroll, {passive: true});
new ResizeObserver(layOutJourney).observe(timeline);
document.fonts?.ready.then(layOutJourney);
