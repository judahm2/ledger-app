const NUMBER = '[+-]?(?:\\d*\\.\\d+|\\d+\\.?\\d*)(?:e[+-]?\\d+)?';
const OKLCH_PATTERN = new RegExp(
    `oklch\\(\\s*(${NUMBER}%?)\\s+(${NUMBER}%?)\\s+(${NUMBER})(deg|rad|grad|turn)?(?:\\s*\\/\\s*(${NUMBER}%?))?\\s*\\)`,
    'gi',
);
const OKLAB_PATTERN = new RegExp(
    `oklab\\(\\s*(${NUMBER}%?)\\s+(${NUMBER}%?)\\s+(${NUMBER}%?)(?:\\s*\\/\\s*(${NUMBER}%?))?\\s*\\)`,
    'gi',
);

const parsePercentOrNumber = (value) => {
    const number = Number.parseFloat(value);
    return value.endsWith('%') ? number / 100 : number;
};

const convertOklabToRgb = (lightness, a, b, alphaValue) => {
    const alpha = alphaValue ? parsePercentOrNumber(alphaValue) : 1;

    const lightnessRoot = lightness + 0.3963377774 * a + 0.2158037573 * b;
    const greenRoot = lightness - 0.1055613458 * a - 0.0638541728 * b;
    const blueRoot = lightness - 0.0894841775 * a - 1.291485548 * b;
    const l = lightnessRoot ** 3;
    const m = greenRoot ** 3;
    const s = blueRoot ** 3;
    const linearChannels = [
        4.0767416621 * l - 3.3077115913 * m + 0.2309699292 * s,
        -1.2684380046 * l + 2.6097574011 * m - 0.3413193965 * s,
        -0.0041960863 * l - 0.7034186147 * m + 1.707614701 * s,
    ];
    const channels = linearChannels.map((channel) => {
        const encoded = channel <= 0.0031308
            ? 12.92 * channel
            : 1.055 * channel ** (1 / 2.4) - 0.055;
        return Math.round(Math.min(1, Math.max(0, encoded)) * 255);
    });

    return alpha < 1
        ? `rgba(${channels.join(', ')}, ${Math.min(1, Math.max(0, alpha))})`
        : `rgb(${channels.join(', ')})`;
};

const parseOklabAxis = (value) => value.endsWith('%')
    ? (Number.parseFloat(value) / 100) * 0.4
    : Number.parseFloat(value);

export function normalizePdfColors(value) {
    const normalized = String(value || '').replace(
        OKLCH_PATTERN,
        (_match, lightnessValue, chromaValue, hueValue, hueUnit = 'deg', alpha) => {
            const lightness = parsePercentOrNumber(lightnessValue);
            const chroma = chromaValue.endsWith('%')
                ? (Number.parseFloat(chromaValue) / 100) * 0.4
                : Number.parseFloat(chromaValue);
            const rawHue = Number.parseFloat(hueValue);
            const hue = hueUnit === 'rad'
                ? rawHue
                : hueUnit === 'grad'
                  ? (rawHue * Math.PI) / 200
                  : ((rawHue * (hueUnit === 'turn' ? 360 : 1)) * Math.PI) / 180;
            return convertOklabToRgb(
                lightness,
                chroma * Math.cos(hue),
                chroma * Math.sin(hue),
                alpha,
            );
        },
    );

    return normalized.replace(
        OKLAB_PATTERN,
        (_match, lightnessValue, aValue, bValue, alpha) =>
            convertOklabToRgb(
                parsePercentOrNumber(lightnessValue),
                parseOklabAxis(aValue),
                parseOklabAxis(bValue),
                alpha,
            ),
    );
}
