export function classes(
  ...parts: Array<string | false | null | undefined>
): string {
  return parts.filter(isClass).join(' ');
}

function isClass(part: string | false | null | undefined): part is string {
  return typeof part === 'string' && part !== '';
}
