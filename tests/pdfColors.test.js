import test from 'node:test';
import assert from 'node:assert/strict';
import { normalizePdfColors } from '../src/pdfColors.js';

test('converts Ledger OKLCH and OKLAB colors to html2canvas-compatible RGB', () => {
    assert.equal(normalizePdfColors('oklch(0 0 0)'), 'rgb(0, 0, 0)');
    assert.equal(normalizePdfColors('oklch(1 0 0)'), 'rgb(255, 255, 255)');
    assert.equal(normalizePdfColors('oklab(0 0 0)'), 'rgb(0, 0, 0)');
    assert.equal(normalizePdfColors('oklab(1 0 0)'), 'rgb(255, 255, 255)');
});

test('converts alpha and hue units while preserving surrounding CSS', () => {
    const result = normalizePdfColors(
        '1px solid oklch(70% 10% 120deg / 50%), oklch(0.7 0.1 0.333turn), oklab(70% 10% -20% / 50%)',
    );

    assert.match(result, /^1px solid rgba\(\d+, \d+, \d+, 0\.5\), rgb\(\d+, \d+, \d+\), rgba\(\d+, \d+, \d+, 0\.5\)$/);
    assert.doesNotMatch(result, /okl(?:ch|ab)/i);
});

test('leaves already supported CSS colors unchanged', () => {
    assert.equal(normalizePdfColors('rgb(1, 2, 3)'), 'rgb(1, 2, 3)');
});
