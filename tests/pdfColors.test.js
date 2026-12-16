import test from 'node:test';
import assert from 'node:assert/strict';
import { normalizeOklchColors } from '../src/pdfColors.js';

test('converts Ledger OKLCH colors to html2canvas-compatible RGB', () => {
    assert.equal(normalizeOklchColors('oklch(0 0 0)'), 'rgb(0, 0, 0)');
    assert.equal(normalizeOklchColors('oklch(1 0 0)'), 'rgb(255, 255, 255)');
});

test('converts alpha and hue units while preserving surrounding CSS', () => {
    const result = normalizeOklchColors(
        '1px solid oklch(70% 10% 120deg / 50%), oklch(0.7 0.1 0.333turn)',
    );

    assert.match(result, /^1px solid rgba\(\d+, \d+, \d+, 0\.5\), rgb\(\d+, \d+, \d+\)$/);
    assert.doesNotMatch(result, /oklch/i);
});

test('leaves already supported CSS colors unchanged', () => {
    assert.equal(normalizeOklchColors('rgb(1, 2, 3)'), 'rgb(1, 2, 3)');
});
