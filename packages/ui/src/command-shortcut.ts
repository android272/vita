import { useEffect } from 'react';

/**
 * Ctrl+K or Cmd+K on a wide viewport.
 * The shortcut yields when the browser or another handler already took the
 * event, and when the person is typing in a field outside the palette.
 * Phone uses the visible Search control instead.
 */
export function useCommandShortcut(onOpen: () => void, enabled = true): void {
  useEffect(() => {
    if (!enabled) {
      return;
    }
    function onKey(event: KeyboardEvent): void {
      if (event.defaultPrevented) {
        return;
      }
      if (event.altKey || event.shiftKey) {
        return;
      }
      if (!event.metaKey && !event.ctrlKey) {
        return;
      }
      if (event.key.toLowerCase() !== 'k') {
        return;
      }
      if (!window.matchMedia('(min-width: 768px)').matches) {
        return;
      }
      const target = event.target;
      if (
        target instanceof HTMLElement &&
        isTyping(target) &&
        target.closest('[data-palette]') === null
      ) {
        return;
      }
      event.preventDefault();
      onOpen();
    }
    window.addEventListener('keydown', onKey);
    return () => {
      window.removeEventListener('keydown', onKey);
    };
  }, [enabled, onOpen]);
}

function isTyping(element: HTMLElement): boolean {
  const tag = element.tagName;
  return tag === 'INPUT' || tag === 'TEXTAREA' || element.isContentEditable;
}
