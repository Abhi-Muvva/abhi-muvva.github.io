const readingChapters = Array.from(document.querySelectorAll('[data-reading-chapter]'));
let focusedChapter;
let focusFrame = 0;

function updateReadingFocus() {
  focusFrame = 0;
  const readingLine = window.innerHeight * .52;
  const {scrollTop, scrollHeight, clientHeight} = document.scrollingElement;
  const firstChapter = readingChapters[0];
  const lastChapter = readingChapters.at(-1);
  const atEnd = scrollTop >= scrollHeight - clientHeight - 2;
  const currentChapter = atEnd ? lastChapter
    : readingChapters.find(chapter => readingLine < chapter.getBoundingClientRect().bottom) ?? lastChapter;

  if (currentChapter === focusedChapter) return;
  focusedChapter?.removeAttribute('data-reading-focus');
  focusedChapter = currentChapter;
  focusedChapter?.setAttribute('data-reading-focus', 'current');
  document.body.toggleAttribute('data-reading-before', focusedChapter !== firstChapter);
  document.body.toggleAttribute('data-reading-after', focusedChapter !== lastChapter);
}

function scheduleReadingFocus() {
  if (!focusFrame) focusFrame = requestAnimationFrame(updateReadingFocus);
}

window.addEventListener('scroll', scheduleReadingFocus, {passive: true});
window.addEventListener('resize', scheduleReadingFocus);
scheduleReadingFocus();
