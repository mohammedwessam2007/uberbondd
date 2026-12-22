import test from 'node:test';
import assert from 'node:assert/strict';
import { wilson, signTest, calibration, scoreRatings, DEFAULT_QUESTIONS, RUBRIC } from '../scripts/ubermind-eval.mjs';

test('statistics: Wilson interval, exact sign test, Brier calibration', () => {
  const [lo, hi] = wilson(15, 20); assert.ok(lo > 0.53 && lo < 0.54 && hi > 0.88 && hi < 0.89);
  assert.ok(Math.abs(signTest(15, 5) - 0.0414) < 0.001);
  assert.equal(signTest(10, 10), 1);
  const c = calibration([{ forecast: 0.9, happened: true }, { forecast: 0.2, happened: false }, { forecast: 0.5 }]);
  assert.equal(c.resolved, 2); assert.equal(c.open, 1); assert.ok(Math.abs(c.brier - 0.025) < 1e-9);
});

test('blind ratings unblind correctly and average the rubric per side', () => {
  const key = { q01: { X: 'ubermind', Y: 'plain' }, q02: { X: 'plain', Y: 'ubermind' }, q03: { X: 'plain', Y: 'ubermind' } };
  const r = s => Object.fromEntries(RUBRIC.map(([k]) => [k, s]));
  const res = scoreRatings({ q01: { prefer: 'X', X: r(5), Y: r(2) }, q02: { prefer: 'Y', X: r(3), Y: r(4) }, q03: { prefer: 'TIE', X: r(3), Y: r(3) } }, key);
  assert.deepEqual([res.wins, res.losses, res.ties, res.rated], [2, 0, 1, 3]);
  assert.equal(res.rubric.ubermind.specific, 4); assert.equal(res.rubric.plain.specific, 2.67);
  assert.equal(DEFAULT_QUESTIONS.length, 20);
});
