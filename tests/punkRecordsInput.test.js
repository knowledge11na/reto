import { test } from 'node:test';
import assert from 'node:assert/strict';
import { distributePunkText, punkDraftToText } from '../lib/punkRecordsInput.js';

test('sentences fill cells with or without the displayed symbols', () => {
  const template = [null, null, '、', null, null, '。'];
  const expected = ['あ', 'い', '', 'う', 'え', ''];
  assert.deepEqual(distributePunkText(template, 'あい、うえ。'), { values: expected, overflow: false });
  assert.deepEqual(distributePunkText(template, 'あいうえ'), { values: expected, overflow: false });
  assert.deepEqual(distributePunkText(template, 'あい、うえ。お'), { values: expected, overflow: true });
  assert.deepEqual(distributePunkText(template, ''), { values: Array(6).fill(''), overflow: false });
});

test('individual cell edits retain positions, gaps and Unicode characters', () => {
  const template = [null, null, '、', null, null];
  const values = ['𠮷', '', '', '野', '家'];
  const text = punkDraftToText(template, values);
  assert.equal(text, '𠮷　、野家');
  assert.deepEqual(distributePunkText(template, text).values, values);
  assert.deepEqual(distributePunkText([null, null, null], 'あ、い').values, ['あ', '、', 'い']);
});
