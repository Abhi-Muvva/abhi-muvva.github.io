const documentNav = document.querySelector('.document-nav');
const sections = Array.from(documentNav.querySelectorAll('a[href^="#"]'), link => ({
  link,
  section: document.getElementById(link.hash.slice(1)),
})).filter(({section}) => section);
let activeSection;
let requestedSection;
let requestedScrollTop;
let frame = 0;

function highlightSection(entry) {
  if (entry === activeSection) return;
  activeSection?.link.removeAttribute('aria-current');
  entry.link.setAttribute('aria-current', 'location');
  activeSection = entry;
}

function updateDocumentNav() {
  frame = 0;
  const {scrollTop, scrollHeight, clientHeight} = document.scrollingElement;
  if (requestedScrollTop !== undefined && scrollTop !== requestedScrollTop) requestedSection = undefined;
  if (requestedSection) requestedScrollTop = scrollTop;

  const last = sections.at(-1);
  const remaining = Math.max(0, scrollHeight - clientHeight - scrollTop);
  if (scrollTop > 0 && remaining <= 2) {
    // Near the footer, more than one anchor can lead to the same scroll position.
    highlightSection(requestedSection ?? last);
    return;
  }

  const anchorLine = parseFloat(getComputedStyle(sections[0].section).scrollMarginTop) + 10;
  // Move the reading line down near the end when the last heading cannot reach the top.
  const lastTop = last.section.getBoundingClientRect().top;
  const readingLine = Math.max(anchorLine, lastTop - 2 * remaining);
  if (requestedSection) {
    highlightSection(requestedSection);
    return;
  }
  const current = sections.findLast(({section}) => section.getBoundingClientRect().top <= readingLine);
  highlightSection(current ?? sections[0]);
}

function scheduleDocumentNav() {
  if (!frame) frame = requestAnimationFrame(updateDocumentNav);
}

function trackDocumentAnchor() {
  const anchor = document.getElementById(location.hash.slice(1));
  requestedSection = sections.find(({section}) => section.contains(anchor));
  requestedScrollTop = undefined;
  scheduleDocumentNav();
}

for (const entry of sections) {
  entry.link.addEventListener('click', event => {
    if (event.metaKey || event.ctrlKey || event.altKey || event.shiftKey) return;
    requestedSection = entry;
    requestedScrollTop = undefined;
    highlightSection(entry);
    scheduleDocumentNav();
  });
}
window.addEventListener('scroll', scheduleDocumentNav, {passive: true});
window.addEventListener('resize', scheduleDocumentNav);
window.addEventListener('hashchange', trackDocumentAnchor);
window.addEventListener('pageshow', scheduleDocumentNav);
trackDocumentAnchor();
