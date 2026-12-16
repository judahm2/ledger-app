import test from 'node:test';
import assert from 'node:assert/strict';
import { normalizePdfColors } from '../src/pdfColors.js';

test('converts browser-supported CSS color functions within complex CSS values', async (t) => {
    const originalCss = Object.getOwnPropertyDescriptor(globalThis, 'CSS');
    const originalImage = Object.getOwnPropertyDescriptor(globalThis, 'Image');
    const originalDocument = Object.getOwnPropertyDescriptor(globalThis, 'document');
    const colors = new Set(['oklab', 'oklch', 'lab', 'lch', 'color', 'color-mix', 'rgb', 'hsl']);

    Object.defineProperty(globalThis, 'CSS', {
        configurable: true,
        value: { supports: (_property, value) => colors.has(value.match(/^[a-z-]+/i)?.[0].toLowerCase()) },
    });
    Object.defineProperty(globalThis, 'Image', {
        configurable: true,
        value: class {
            async decode() {}
        },
    });
    Object.defineProperty(globalThis, 'document', {
        configurable: true,
        value: {
            createElement: () => ({
                getContext: () => ({
                    clearRect() {},
                    drawImage() {},
                    getImageData: () => ({ data: [12, 34, 56, 255] }),
                }),
            }),
        },
    });
    t.after(() => {
        if (originalCss) Object.defineProperty(globalThis, 'CSS', originalCss);
        else delete globalThis.CSS;
        if (originalImage) Object.defineProperty(globalThis, 'Image', originalImage);
        else delete globalThis.Image;
        if (originalDocument) Object.defineProperty(globalThis, 'document', originalDocument);
        else delete globalThis.document;
    });

    assert.equal(
        await normalizePdfColors('linear-gradient(in oklab, oklab(0 0 0), color(display-p3 1 0 0))'),
        'linear-gradient(in oklab, rgb(12, 34, 56), rgb(12, 34, 56))',
    );
    assert.equal(
        await normalizePdfColors('color-mix(in srgb, lab(50% 20 30), lch(60% 40 20))'),
        'rgb(12, 34, 56)',
    );
    assert.equal(await normalizePdfColors('hsl(0 100% 50%)'), 'rgb(12, 34, 56)');
});

test('leaves CSS strings and non-color functions intact', async () => {
    assert.equal(
        await normalizePdfColors('url("image-color(oklab(1 0 0))") drop-shadow(0 1px 2px var(--shadow))'),
        'url("image-color(oklab(1 0 0))") drop-shadow(0 1px 2px var(--shadow))',
    );
});
