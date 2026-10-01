export const LIMIT_TOLERANCE_RATIO = 0.15;

export const MIN_BOUND_RATIO = 0.5;

const round = (n) => Math.round(n * 100) / 100;

export const isEmptyValue = (value) => value === "" || value === null || value === undefined;

export function getLimitsFromPerformances(performances) {
    let min = Infinity;
    let max = -Infinity;

    for (const value of performances) {
        const performance = typeof value === "number" ? value : parseFloat(value);
        if (isNaN(performance)) continue;
        if (performance < min) min = performance;
        if (performance > max) max = performance;
    }

    if (min === Infinity) return null;

    const tolerance = (max - min) * LIMIT_TOLERANCE_RATIO;

    return {
        min: round(Math.max(0, min - tolerance, min * MIN_BOUND_RATIO)),
        max: round(max + tolerance),
    };
}

export function isOutOfRange(value, limits) {
    if (!limits || isEmptyValue(value)) return false;
    const numeric = parseFloat(value);
    if (isNaN(numeric)) return true;
    return numeric < limits.min || numeric > limits.max;
}
