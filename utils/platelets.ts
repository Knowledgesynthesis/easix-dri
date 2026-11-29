// Blank is missing. Any supplied value must be a finite, positive decimal.
export function parsePlateletCount(value: unknown): number | undefined {
    if (value === null || value === undefined) return undefined;
    const text = String(value).trim();
    if (!text) return undefined;
    return /^[+-]?(?:\d+(?:\.\d*)?|\.\d+)(?:[eE][+-]?\d+)?$/.test(text)
        ? Number(text) : NaN;
}

export const invalidPlateletCount = (count: number | undefined): boolean =>
    count !== undefined && (!Number.isFinite(count) || count <= 0);

// Do not let a later entry erase an explicit invalid result from the same import.
export function retainInvalidPlateletCount(previous: number | undefined, next: number | undefined) {
    return invalidPlateletCount(previous) ? previous : next ?? previous;
}
