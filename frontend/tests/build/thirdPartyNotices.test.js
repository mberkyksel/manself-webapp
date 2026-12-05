import { describe, expect, it } from 'vitest';
import { formatNotices } from '../../build/third-party-notices.js';

const ENTRIES = [
  { name: 'vue-router', version: '5.1.0', identifier: 'MIT', text: 'The MIT License (MIT)\n\nCopyright (c) Eduardo' },
  { name: 'axios', version: '1.20.0', identifier: 'MIT', text: 'Copyright (c) Matt Zabriskie' },
  { name: 'skycons', version: '1.0.0', identifier: 'MIT' },
];

describe('formatNotices', () => {
  it('lists every package, sorted by name, with its licence identifier', () => {
    const out = formatNotices(ENTRIES, {});
    expect(out).toContain('Packages:\n  - axios 1.20.0 (MIT)\n  - skycons 1.0.0 (MIT)\n  - vue-router 5.1.0 (MIT)\n');
  });

  it('keeps each licence text and adds the package notes above it', () => {
    const out = formatNotices(ENTRIES, { skycons: 'Public domain (CC0 1.0).' });
    expect(out).toContain('axios 1.20.0\nLicence: MIT\n\nCopyright (c) Matt Zabriskie\n');
    expect(out).toContain('skycons 1.0.0\nLicence: MIT\n\nPublic domain (CC0 1.0).\n');
    expect(out).toContain('Copyright (c) Eduardo');
  });

  it('keeps the CC0 note for the Critters avatar style', () => {
    const out = formatNotices([{ name: '@dicebear/styles', version: '10.6.0', identifier: 'SEE LICENSE IN LICENSE.md' }]);
    expect(out).toMatch(/"Critters" style[\s\S]*CC0 1\.0/);
  });
});
