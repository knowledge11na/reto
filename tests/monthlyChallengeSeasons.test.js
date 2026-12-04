import { strict as assert } from 'node:assert';
import { test } from 'node:test';
import { isMonthlySeason, monthlySeasonLabel } from '../lib/monthlyChallengeSeasons.js';

test('monthly seasons start with S1 in December 2026', () => {
  assert.equal(isMonthlySeason(202611), false);
  assert.equal(monthlySeasonLabel(202611), null);
  assert.equal(monthlySeasonLabel(202612), 'S1');
  assert.equal(monthlySeasonLabel(202701), 'S2');
  assert.equal(monthlySeasonLabel(202712), 'S13');
});

test('invalid months are not monthly seasons', () => {
  for (const code of [202600, 202613, 202700, 202713, NaN, 202701.5]) {
    assert.equal(isMonthlySeason(code), false);
    assert.equal(monthlySeasonLabel(code), null);
  }
});
