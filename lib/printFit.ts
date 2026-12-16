import { fitText } from './customPage';
// One-page sheets (session plan and overview, small group guide, family page) that run a few lines
// over leave those lines stranded on an almost empty page. Just before printing, measure each one
// and shrink the ones that only slightly overflow so they fit their page. Lesson sections flow
// one after another, so they're left at full size.

const PX_PER_IN = 96;
const CONTENT_WIDTH = (8.5 - 0.65 * 2) * PX_PER_IN; // letter, side margins from @page
const CONTENT_HEIGHT = (11 - 0.6 - 0.7) * PX_PER_IN; // top and bottom margins from @page
const PT = 96 / 72;
const MIN_FILL = 1.1 * PX_PER_IN; // less room than this isn't worth a notes block
const MAX_SHRINK_SHEET = 0.76; // never smaller than this, so text stays comfortable to read

export const fitSectionsToPages = (root: HTMLElement) => {
  const sections = [...root.querySelectorAll<HTMLElement>('.pr-overview, .pr-sg, .pr-plan, .pr-family')];
  const fitBoxes = root.querySelector('[data-fit]');
  if (!sections.length && !fitBoxes) return;
  const saved = root.getAttribute('style') ?? '';
  // The print view is hidden on screen; lay it out off-screen at page width to measure it.
  root.style.display = 'block';
  root.style.position = 'absolute';
  root.style.left = '-20000px';
  root.style.top = '0';
  root.style.width = `${CONTENT_WIDTH}px`;
  // Text in layout pages marked data-fit shrinks to fit its box (the page is laid out now, so it can be measured).
  fitText(root);
  for (const section of sections) {
    section.style.zoom = '';
    const height = section.getBoundingClientRect().height;
    // Pages it would fill if it were a little shorter: 1 for a section just over a page, 2 for just over two…
    const pages = Math.ceil(height / CONTENT_HEIGHT) - 1;
    if (pages < 1) continue;
    const scale = (CONTENT_HEIGHT * pages * 0.985) / height;
    if (scale >= MAX_SHRINK_SHEET) section.style.zoom = scale.toFixed(3);
  }
  // A small group guide that ends partway down gets ruled lines for the rest of its page.
  for (const sheet of root.querySelectorAll<HTMLElement>('.pr-sg')) {
    const fill = sheet.querySelector<HTMLElement>(':scope > .pr-fill');
    if (!fill) continue;
    fill.hidden = true;
    fill.style.height = '';
    if (sheet.style.zoom) continue;
    const room = CONTENT_HEIGHT - sheet.getBoundingClientRect().height - 18 * PT - 12 * PT;
    if (room < MIN_FILL) continue;
    fill.hidden = false;
    fill.style.height = `${Math.floor(room)}px`;
  }
  fillLastPages(root);
  root.setAttribute('style', saved);
};


// A lesson's last page usually ends partway down, and a part that has to stay whole (the S.T.A.R.S.
// study) can leave a gap when it moves to the next page. Lay the lesson out in page-sized columns (the
// browser breaks columns the way it breaks pages) to find those gaps, then give each one to ruled
// lines the leader can write on. Each block fills its gap exactly, so the rest of the lesson doesn't move.
const fillLastPages = (root: HTMLElement) => {
  root.querySelectorAll('.pr-gapfill').forEach((el) => el.remove());
  for (const flow of root.querySelectorAll<HTMLElement>('.pr-flow')) {
    const fill = flow.querySelector<HTMLElement>(':scope > .pr-fill');
    if (!fill) continue;
    fill.style.height = '';
    fill.hidden = false;
    const parts = [...flow.querySelectorAll<HTMLElement>('.pr-p')];
    // Parts that start a new page while the page before still had room left.
    const gaps = asPages(flow, (column, top) => parts.flatMap((part, i) => {
      const prev = parts[i - 1];
      const start = part.getClientRects()[0];
      const prevRects = prev?.getClientRects() ?? [];
      const end = prevRects[prevRects.length - 1];
      if (!prev || !start || !end || column(start) <= column(end)) return [];
      return [{ after: prev, room: CONTENT_HEIGHT - (end.bottom - top) - 18 * PT - 12 * PT }]; // its top margin, plus slack
    }));
    const added = gaps.filter((g) => g.room >= MIN_FILL).map((gap) => {
      const lines = document.createElement('div');
      lines.className = 'pr-fill pr-gapfill';
      lines.innerHTML = '<p class="pr-label">Notes</p>';
      lines.style.height = `${Math.floor(gap.room)}px`;
      gap.after.after(lines);
      return { lines, after: gap.after };
    });
    // Check: each block must sit on the page it was meant for; drop any that would spill over.
    const used = asPages(flow, (column, top) => {
      for (const { lines, after } of added) {
        const r = lines.getClientRects();
        const a = after.getClientRects();
        if (r.length !== 1 || column(r[0]) !== column(a[a.length - 1])) lines.remove();
      }
      return fill.getBoundingClientRect().top - top;
    });
    const room = CONTENT_HEIGHT - used - 12 * PT;
    if (room < MIN_FILL) { fill.hidden = true; continue; }
    fill.style.height = `${Math.floor(room)}px`;
  }
};

// Lay a flow out as page-sized columns while measuring it, then put it back.
const asPages = <T,>(flow: HTMLElement, measure: (column: (r: DOMRect) => number, top: number) => T): T => {
  const saved = flow.getAttribute('style') ?? '';
  flow.classList.add('pr-as-pages');
  Object.assign(flow.style, { columnWidth: `${CONTENT_WIDTH}px`, columnGap: '0px', columnFill: 'auto', height: `${CONTENT_HEIGHT}px`, width: `${CONTENT_WIDTH}px` });
  const box = flow.getBoundingClientRect();
  // Columns sit a page width apart (a hair less with the flow's right padding), so round to the nearest.
  const result = measure((r) => Math.round((r.left - box.left) / CONTENT_WIDTH), box.top);
  flow.setAttribute('style', saved);
  flow.classList.remove('pr-as-pages');
  return result;
};
