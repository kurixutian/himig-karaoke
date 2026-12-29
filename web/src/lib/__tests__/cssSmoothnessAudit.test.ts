import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { describe, expect, it } from 'vitest';

const stylesDir = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '../../styles');

function readStyle(name: string): string {
  return fs.readFileSync(path.join(stylesDir, name), 'utf8');
}

function findRulesForSelector(css: string, selectorMatch: RegExp): string[] {
  const blocks: string[] = [];
  const ruleRe = /([^{}]+)\{([^{}]*)\}/g;
  let match: RegExpExecArray | null;
  while ((match = ruleRe.exec(css)) !== null) {
    const selector = match[1].trim();
    const body = match[2];
    if (selectorMatch.test(selector)) {
      blocks.push(`${selector} { ${body.trim()} }`);
    }
  }
  return blocks;
}

describe('CSS smoothness and matte frosted-glass audit', () => {
  it('avoids layout-thrashing transition: width or transition: height across web/src/styles/*.css', () => {
    const files = fs.readdirSync(stylesDir).filter((f) => f.endsWith('.css'));
    expect(files.length).toBeGreaterThan(0);

    const offenders: string[] = [];
    for (const file of files) {
      const css = readStyle(file);
      if (/transition\s*:[^;]*\b(width|height)\b/i.test(css)) {
        offenders.push(file);
      }
    }
    expect(offenders).toEqual([]);
  });

  it('removes backdrop-filter from scrolling cards, chips, tabs, and song rows', () => {
    const remoteLayout = readStyle('remote-layout.css');
    const cardRules = findRulesForSelector(remoteLayout, /(^|[,\s])\.card(\b|$)/);
    const chipRules = findRulesForSelector(remoteLayout, /(^|[,\s])\.chip(\b|$)/);
    const tabBtnRules = findRulesForSelector(remoteLayout, /\.tab-bar\s+button\b/);

    for (const rule of [...cardRules, ...chipRules, ...tabBtnRules]) {
      expect(rule).not.toMatch(/backdrop-filter\s*:/i);
    }

    const headerRules = findRulesForSelector(remoteLayout, /(^|[,\s])\.remote-header(\b|$)/);
    expect(headerRules.some((r) => /backdrop-filter\s*:/i.test(r))).toBe(true);

    const remoteSearch = readStyle('remote-search.css');
    const songRowRules = findRulesForSelector(remoteSearch, /(^|[,\s])\.song-row(\b|$)/);
    expect(songRowRules.length).toBeGreaterThan(0);
    for (const rule of songRowRules) {
      expect(rule).not.toMatch(/backdrop-filter\s*:/i);
    }
  });

  it('keeps @supports not opaque fallbacks in frosted stylesheet modules', () => {
    const required = '@supports not ((backdrop-filter: blur(1px)) or (-webkit-backdrop-filter: blur(1px)))';
    for (const file of [
      'remote-layout.css',
      'remote-playback.css',
      'remote-search.css',
      'remote-sheets.css',
      'tv.css',
    ]) {
      expect(readStyle(file), file).toContain(required);
    }
  });

  it('uses #09090b as the Obsidian canvas background in base.css', () => {
    expect(readStyle('base.css')).toContain('--bg: #09090b');
  });
});
