import { readdirSync, readFileSync, statSync } from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { describe, expect, it } from 'vitest';

const appDir = path.dirname(fileURLToPath(import.meta.url));
const cssPath = path.join(appDir, 'globals.css');
const uiSource = path.resolve(appDir, '../../../../packages/ui/src');

const TEXT_ROLES = [
  '--foreground',
  '--muted',
  '--danger',
  '--warning',
  '--success',
] as const;
const SURFACES = ['--background', '--surface'] as const;

describe('design tokens', () => {
  const css = readFileSync(cssPath, 'utf8');
  const light = properties(blockAfter(css, ':root {'));
  const dark = properties(blockAfter(css, ":root[data-theme='dark']"));
  const fallback = properties(
    blockAfter(css, ":root:not([data-theme='light']):not([data-theme='dark'])"),
  );

  it('uses the device palette until an explicit theme is set', () => {
    expect(css).toContain('@media (prefers-color-scheme: dark)');
    expect(css).toContain(
      ":root:not([data-theme='light']):not([data-theme='dark'])",
    );
    expect(Object.fromEntries(fallback)).toEqual(Object.fromEntries(dark));
    expect(light.get('--background')).toBe('#f6f3ee');
    expect(light.get('--surface')).toBe('#fffdf8');
    expect(dark.get('--background')).toBe('#1a1614');
    expect(dark.get('--surface')).toBe('#26211e');
  });

  it('meets WCAG AA for text and non-text contrast in both themes', () => {
    expectContrast(light, 'light');
    expectContrast(dark, 'dark');
  });

  it('keeps hex colors and localStorage out of shared components', () => {
    const files = sourceFiles(uiSource);
    expect(files.length).toBeGreaterThan(0);
    for (const file of files) {
      const source = readFileSync(file, 'utf8');
      expect(source, file).not.toMatch(/#[0-9a-fA-F]{3,8}\b/);
      expect(source, file).not.toMatch(/localStorage\s*[.\[]/);
    }
  });
});

function expectContrast(palette: Map<string, string>, theme: string): void {
  for (const role of TEXT_ROLES) {
    for (const surface of SURFACES) {
      const ratio = contrast(color(palette, role), color(palette, surface));
      expect(
        ratio,
        `${theme} ${role} on ${surface} is ${ratio.toFixed(2)}`,
      ).toBeGreaterThanOrEqual(4.5);
    }
  }
  for (const surface of SURFACES) {
    const ratio = contrast(color(palette, '--line'), color(palette, surface));
    expect(
      ratio,
      `${theme} --line on ${surface} is ${ratio.toFixed(2)}`,
    ).toBeGreaterThanOrEqual(3);
  }
}

function color(palette: Map<string, string>, name: string): string {
  const value = palette.get(name);
  if (value === undefined) {
    throw new Error(`Missing ${name}`);
  }
  return value;
}

function properties(block: string): Map<string, string> {
  const map = new Map<string, string>();
  for (const match of block.matchAll(/(--[a-z]+):\s*(#[0-9a-fA-F]{6})/g)) {
    const name = match[1];
    const value = match[2];
    if (name === undefined || value === undefined) {
      continue;
    }
    map.set(name, value.toLowerCase());
  }
  return map;
}

function blockAfter(css: string, marker: string): string {
  const start = css.indexOf(marker);
  if (start < 0) {
    throw new Error(`Missing ${marker}`);
  }
  const brace = css.indexOf('{', start);
  let depth = 0;
  for (let index = brace; index < css.length; index += 1) {
    const character = css[index];
    if (character === '{') {
      depth += 1;
    } else if (character === '}') {
      depth -= 1;
      if (depth === 0) {
        return css.slice(brace + 1, index);
      }
    }
  }
  throw new Error(`Unclosed ${marker}`);
}

function contrast(first: string, second: string): number {
  const lighter = Math.max(luminance(first), luminance(second));
  const darker = Math.min(luminance(first), luminance(second));
  return (lighter + 0.05) / (darker + 0.05);
}

function luminance(hex: string): number {
  const channels = [hex.slice(1, 3), hex.slice(3, 5), hex.slice(5, 7)].map(
    (channel) => {
      const value = Number.parseInt(channel, 16) / 255;
      return value <= 0.04045
        ? value / 12.92
        : ((value + 0.055) / 1.055) ** 2.4;
    },
  );
  const red = channels[0] ?? 0;
  const green = channels[1] ?? 0;
  const blue = channels[2] ?? 0;
  return 0.2126 * red + 0.7152 * green + 0.0722 * blue;
}

function sourceFiles(directory: string): string[] {
  const files: string[] = [];
  for (const entry of readdirSync(directory)) {
    const fullPath = path.join(directory, entry);
    if (statSync(fullPath).isDirectory()) {
      files.push(...sourceFiles(fullPath));
      continue;
    }
    if (fullPath.endsWith('.ts') || fullPath.endsWith('.tsx')) {
      files.push(fullPath);
    }
  }
  return files;
}
