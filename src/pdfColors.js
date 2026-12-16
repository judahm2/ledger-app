const colorCache = new Map();
let colorCanvas;
let colorContext;

const findFunction = (value, start) => {
    let nameEnd = start;
    while (nameEnd < value.length && /[a-z\d_-]/i.test(value[nameEnd])) {
        nameEnd += 1;
    }
    if (nameEnd === start || value[nameEnd] !== '(') return null;

    let depth = 0;
    let quote = null;
    for (let index = nameEnd; index < value.length; index += 1) {
        const character = value[index];
        if (quote) {
            if (character === '\\') index += 1;
            else if (character === quote) quote = null;
            continue;
        }
        if (character === '"' || character === "'") {
            quote = character;
        } else if (character === '(') {
            depth += 1;
        } else if (character === ')') {
            depth -= 1;
            if (depth === 0) {
                return {
                    name: value.slice(start, nameEnd),
                    content: value.slice(nameEnd + 1, index),
                    end: index + 1,
                };
            }
        }
    }
    return null;
};

const renderColorToRgb = async (color) => {
    if (!colorCache.has(color)) {
        colorCache.set(color, (async () => {
            const svg = `<svg xmlns="http://www.w3.org/2000/svg" width="1" height="1"><rect width="1" height="1" fill="${color.replace(/&/g, '&amp;').replace(/"/g, '&quot;')}"/></svg>`;
            const image = new Image();
            image.src = `data:image/svg+xml;charset=utf-8,${encodeURIComponent(svg)}`;
            await image.decode();

            if (!colorCanvas) {
                colorCanvas = document.createElement('canvas');
                colorCanvas.width = 1;
                colorCanvas.height = 1;
                colorContext = colorCanvas.getContext('2d', { willReadFrequently: true });
                if (!colorContext) throw new Error('Ledger could not create a canvas to normalize PDF colors.');
            }
            colorContext.clearRect(0, 0, 1, 1);
            colorContext.drawImage(image, 0, 0);
            const [red, green, blue, alpha] = colorContext.getImageData(0, 0, 1, 1).data;
            return alpha === 255
                ? `rgb(${red}, ${green}, ${blue})`
                : `rgba(${red}, ${green}, ${blue}, ${Number((alpha / 255).toFixed(3))})`;
        })());
    }

    return colorCache.get(color);
};

const normalizeCssValue = async (value) => {
    let result = '';
    let quote = null;

    for (let index = 0; index < value.length;) {
        const character = value[index];
        if (quote) {
            result += character;
            if (character === '\\' && index + 1 < value.length) {
                result += value[index + 1];
                index += 2;
            } else {
                if (character === quote) quote = null;
                index += 1;
            }
            continue;
        }
        if (character === '"' || character === "'") {
            quote = character;
            result += character;
            index += 1;
            continue;
        }

        const fn = /[a-z_-]/i.test(character) ? findFunction(value, index) : null;
        if (!fn) {
            result += character;
            index += 1;
            continue;
        }

        const expression = value.slice(index, fn.end);
        if (globalThis.CSS?.supports?.('color', expression)) {
            result += await renderColorToRgb(expression);
        } else {
            result += `${fn.name}(${await normalizeCssValue(fn.content)})`;
        }
        index = fn.end;
    }

    return result;
};

export async function normalizePdfColors(value) {
    return normalizeCssValue(String(value || ''));
}
