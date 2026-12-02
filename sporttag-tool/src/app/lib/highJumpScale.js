// The PDF uses the lower point value for tied heights except at these thresholds.
const preferredFemalePoints = new Map([
    [0.98, 6],
    [1, 9],
    [1.09, 21],
    [1.15, 29],
    [1.19, 34],
    [1.23, 39],
    [1.27, 44],
    [1.31, 49],
]);

function preferredPoints(height, gender, ageCategory) {
    if (gender !== "weiblich") return undefined;
    if (height === 1.06 && ageCategory === "18+") return 17;
    return preferredFemalePoints.get(height);
}

export function resolveHighJumpScale(rows, gender, ageCategory) {
    const rowsByHeight = new Map();
    for (const row of rows) {
        const height = Number(row.performance);
        const tiedRows = rowsByHeight.get(height) ?? [];
        tiedRows.push(row);
        rowsByHeight.set(height, tiedRows);
    }

    return Array.from(rowsByHeight, ([height, tiedRows]) => {
        const preferred = preferredPoints(height, gender, ageCategory);
        return tiedRows.find(row => row.points === preferred)
            ?? tiedRows.reduce((lower, row) => row.points < lower.points ? row : lower);
    });
}
