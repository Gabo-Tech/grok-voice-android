/**
 * Shrink a single-line app header title until it fits beside the info button.
 * Archivo is wider than the system sans, so a long title or a translation
 * steps down from its CSS size. The widest word sets the lower limit.
 */
const TITLE = '[data-fit="title"]';
const MIN_SCALE = 0.6;
const ROOM = 0.995;
const MAX_STEPS = 8;

/** Next px size for a title that needs `needed` px inside `available` px. */
export function nextSize(size: number, needed: number, available: number, floor: number): number {
  if (needed <= available || size <= floor) return size;
  const scaled = (size * available * ROOM) / needed;
  return Math.max(floor, Math.floor(Math.min(scaled, size - 0.2) * 10) / 10);
}

function textWidth(node: HTMLElement): number {
  const range = document.createRange();
  range.selectNodeContents(node);
  return range.getBoundingClientRect().width;
}

let installed = false;

function fitTitle(node: HTMLElement): void {
  const parent = node.parentElement;
  if (!parent || !node.getClientRects().length) return;
  const pcs = getComputedStyle(parent);
  const gap = Number.parseFloat(pcs.columnGap) || 0;
  let siblings = 0;
  for (const child of Array.from(parent.children)) {
    if (child === node || !(child instanceof HTMLElement) || !child.getClientRects().length) continue;
    siblings += child.getBoundingClientRect().width + gap;
  }
  const box = parent.getBoundingClientRect();
  const pad =
    (Number.parseFloat(pcs.paddingLeft) || 0) +
    (Number.parseFloat(pcs.paddingRight) || 0) +
    (Number.parseFloat(pcs.borderLeftWidth) || 0) +
    (Number.parseFloat(pcs.borderRightWidth) || 0);
  const available = box.width - pad - siblings;
  if (!(available > 0)) return;
  node.style.fontSize = "";
  node.style.whiteSpace = "";
  node.style.overflowWrap = "";
  const base = Number.parseFloat(getComputedStyle(node).fontSize);
  if (!(base > 0)) return;
  const floor = base * MIN_SCALE;
  let size = base;
  // Glyph advances round per size, so measure each result before the next step.
  for (let i = 0; i < MAX_STEPS; i += 1) {
    const next = nextSize(size, textWidth(node), available, floor);
    if (next === size) break;
    size = next;
    node.style.fontSize = `${size.toFixed(1)}px`;
  }
  // Past the floor the title still has to read, so let a very long one wrap.
  if (textWidth(node) > available + 0.5) {
    node.style.whiteSpace = "normal";
    node.style.overflowWrap = "break-word";
  }
}

export function installTitleFit(): void {
  if (installed || typeof window === "undefined" || typeof document === "undefined") return;
  installed = true;
  let queued = 0;
  const observed = new WeakSet<Element>();
  const resize = new ResizeObserver(() => schedule());
  const schedule = () => {
    if (queued) return;
    queued = window.requestAnimationFrame(run);
  };
  const run = () => {
    queued = 0;
    for (const node of Array.from(document.querySelectorAll<HTMLElement>(TITLE))) {
      const holder = node.parentElement;
      if (holder && !observed.has(holder)) {
        observed.add(holder);
        resize.observe(holder);
      }
      fitTitle(node);
    }
  };
  const related = (node: Node | null): boolean => {
    const el = node instanceof Element ? node : (node?.parentElement ?? null);
    return !!el && (el.matches(TITLE) || el.closest(TITLE) !== null || el.querySelector(TITLE) !== null);
  };
  const onMutations = (mutations: MutationRecord[]) => {
    for (const m of mutations) {
      if (m.type === "attributes" || related(m.target)) return schedule();
      for (const n of Array.from(m.addedNodes)) if (related(n)) return schedule();
      for (const n of Array.from(m.removedNodes)) if (related(n)) return schedule();
    }
  };
  const start = () => {
    run();
    const refit = () => schedule();
    void document.fonts?.ready.then(refit);
    document.fonts?.addEventListener?.("loadingdone", refit);
    window.addEventListener("resize", refit);
    new MutationObserver(onMutations).observe(document.body, {
      childList: true,
      subtree: true,
      characterData: true,
      attributes: true,
      attributeFilter: ["hidden"],
    });
  };
  if (document.body) start();
  else window.addEventListener("DOMContentLoaded", start, { once: true });
}
