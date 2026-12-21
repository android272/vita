const FOCUSABLE_SELECTOR = [
  'a[href]',
  'button:not([disabled])',
  'input:not([disabled]):not([type="hidden"])',
  'select:not([disabled])',
  'textarea:not([disabled])',
  '[tabindex]:not([tabindex="-1"])',
].join(',');

/** Elements inside `root` that keyboard users can reach. */
export function focusableElements(root: HTMLElement): HTMLElement[] {
  const nodes = root.querySelectorAll<HTMLElement>(FOCUSABLE_SELECTOR);
  const result: HTMLElement[] = [];
  for (const node of nodes) {
    if (node.hasAttribute('disabled')) {
      continue;
    }
    if (node.getAttribute('aria-hidden') === 'true') {
      continue;
    }
    if (node.closest('[hidden]') !== null) {
      continue;
    }
    result.push(node);
  }
  return result;
}
