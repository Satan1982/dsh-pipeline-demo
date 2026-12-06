import test from 'node:test';
import assert from 'node:assert/strict';
import { titleize } from './titleize.js';

test('titleize: normal Title Case', () => {
  assert.equal(titleize('hello WORLD'), 'Hello World');
  assert.equal(titleize('the quick brown fox'), 'The Quick Brown Fox');
});

test('titleize: trims surrounding whitespace', () => {
  assert.equal(titleize('  hello WORLD  '), 'Hello World');
});

test('titleize: collapses multiple internal spaces', () => {
  assert.equal(titleize('hello   WORLD'), 'Hello World');
  assert.equal(titleize('a  b\tc\nd'), 'A B C D');
});

test('titleize: empty string returns empty string', () => {
  assert.equal(titleize(''), '');
  assert.equal(titleize('   '), '');
});

test('titleize: non-string input throws TypeError', () => {
  assert.throws(() => titleize(42), TypeError);
  assert.throws(() => titleize(null), TypeError);
  assert.throws(() => titleize(undefined), TypeError);
  assert.throws(() => titleize({}), TypeError);
});
