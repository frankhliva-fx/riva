/** Shared trivia skipping for expressions (not inside string literals). Block comments do not nest. */

export type SkipTriviaOptions = {
    /** Stop a `#` line comment before this character (e.g. `}` inside `{…}` tags). */
    stopLineAt?: string
};

export function skipTrivia(source: string, index: number, options: SkipTriviaOptions = {}): number {
    let cursor = index;
    while (cursor < source.length) {
        const char = source[cursor] ?? '';
        if (char === ' ' || char === '\t' || char === '\n' || char === '\r') {
            cursor += 1;
            continue;
        }
        if (source.startsWith('#*', cursor)) {
            const end = source.indexOf('*#', cursor + 2);
            if (end < 0) {
                throw new Error(`Unterminated block comment at ${cursor}`);
            }
            cursor = end + 2;
            continue;
        }
        if (char === '#') {
            cursor += 1;
            while (cursor < source.length) {
                const next = source[cursor] ?? '';
                if (next === '\n' || next === '\r') break;
                if (options.stopLineAt !== undefined && next === options.stopLineAt) break;
                cursor += 1;
            }
            continue;
        }
        break;
    }
    return cursor;
}

/** Start is index just after `{#*}`. Returns index after `{*#}`. */
export function skipMarkupComment(source: string, start: number): number {
    const end = source.indexOf('{*#}', start);
    if (end < 0) {
        throw new Error('Unterminated markup comment "{#*}…{*#}"');
    }
    return end + 4;
}
