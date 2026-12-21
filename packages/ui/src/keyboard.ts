/**
 * Next enabled index for arrow, Home, and End keys.
 * Arrows wrap. Returns null when the key is not a move key or nothing is enabled.
 */
export function moveEnabled(
  current: number,
  count: number,
  key: string,
  enabled: (index: number) => boolean,
): number | null {
  if (count <= 0) {
    return null;
  }
  if (key === 'Home') {
    return firstEnabled(count, enabled, 1);
  }
  if (key === 'End') {
    return firstEnabled(count, enabled, -1);
  }
  const forward = key === 'ArrowDown' || key === 'ArrowRight';
  const backward = key === 'ArrowUp' || key === 'ArrowLeft';
  if (!forward && !backward) {
    return null;
  }
  const direction = forward ? 1 : -1;
  const start = current < 0 ? (forward ? -1 : 0) : current;
  for (let step = 1; step <= count; step += 1) {
    const index = modulo(start + direction * step, count);
    if (enabled(index)) {
      return index;
    }
  }
  return null;
}

function firstEnabled(
  count: number,
  enabled: (index: number) => boolean,
  direction: 1 | -1,
): number | null {
  const start = direction === 1 ? 0 : count - 1;
  for (let index = start; index >= 0 && index < count; index += direction) {
    if (enabled(index)) {
      return index;
    }
  }
  return null;
}

function modulo(value: number, count: number): number {
  return ((value % count) + count) % count;
}
