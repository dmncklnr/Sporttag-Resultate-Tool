export const dynamic = 'force-dynamic';
import sql from "../../lib/db";
import { requireAnyRole } from "@/app/lib/auth";
import { resolveHighJumpScale } from "@/app/lib/highJumpScale";
import { getLimitsFromPerformances, isOutOfRange } from "@/app/lib/resultLimits";

function toArray(value) {
    if (!value) return [];
    if (Array.isArray(value)) return value;
    if (typeof value === 'object') {
        const keys = Object.keys(value);
        if (keys.length === 0) return [];
        const max = Math.max(...keys.map(Number).filter(n => !isNaN(n)));
        return Array.from({ length: max + 1 }, (_, i) => value[i] ?? undefined);
    }
    return [];
}

function getBestResult(scoresRaw, heightsRaw, resultsRaw, config) {
    const scores  = toArray(scoresRaw);
    const heights = toArray(heightsRaw);
    const results = toArray(resultsRaw);

    if (config.time_measure === false && config.checkFails === true) {
        const cleared = heights.reduce((best, val, i) => {
            if (results[i] === true) {
                const h = parseFloat(val);
                if (!isNaN(h) && h > best) return h;
            }
            return best;
        }, 0);
        return cleared;
    }

    if (config.time_measure === true) {
        const times = scores
            .map(v => parseFloat(v))
            .filter(v => !isNaN(v) && v > 0);
        return times.length > 0 ? Math.min(...times) : 0;
    }

    const distances = scores
        .map(v => parseFloat(v))
        .filter(v => !isNaN(v) && v > 0);
    return distances.length > 0 ? Math.max(...distances) : 0;
}

// from the DB, not from the request body
async function fetchSportConfig(sport) {
    const rows = await sql`
        SELECT attempts, check_fail, time_measure, mesure_unit_short
        FROM sports
        WHERE code = ${sport}
        LIMIT 1
    `;

    if (!rows || rows.length === 0) return null;

    const row = rows[0];
    return {
        attempts:     row.attempts,
        checkFails:   row.check_fail,
        time_measure: row.time_measure,
        unit:         row.mesure_unit_short ?? "",
    };
}

async function fetchPointRowsByGender(sport, genders) {
    const rowsByGender = new Map();

    for (const gender of genders) {
        const rows = await sql`
            SELECT performance, points
            FROM points_table
            WHERE gender     = ${gender}
            AND   sport_code = ${sport}
        `;

        rowsByGender.set(gender, rows.map(r => ({
            performance: Number(r.performance),
            points:      r.points,
        })));
    }

    return rowsByGender;
}

function buildLimitsByGender(rowsByGender) {
    const limitsByGender = new Map();

    for (const [gender, rows] of rowsByGender) {
        limitsByGender.set(gender, getLimitsFromPerformances(rows.map(r => r.performance)));
    }

    return limitsByGender;
}

function findInvalidValues(validStudents, limitsByGender, sportConfig, attemptHeights, scores) {
    const invalid = [];

    for (const { student, info, isSkipped } of validStudents) {
        if (isSkipped) continue;

        const limits = limitsByGender.get(info.gender);
        if (!limits) continue;

        const values = sportConfig.checkFails
            ? toArray(attemptHeights[student.id])
            : toArray(scores[student.id]);

        for (const value of values) {
            if (isOutOfRange(value, limits)) {
                invalid.push(
                    `${info.name} ${info.surname}: ${value} ${sportConfig.unit} ` +
                    `(erlaubt ${limits.min}–${limits.max} ${sportConfig.unit})`
                );
            }
        }
    }

    return invalid;
}

function sortScale(rows, timeMeasure) {
    return [...rows].sort((a, b) =>
        timeMeasure ? a.performance - b.performance : b.performance - a.performance
    );
}

function findPoints(sortedRows, bestResult, timeMeasure) {
    const match = sortedRows.find(row =>
        timeMeasure
            ? row.performance >= bestResult
            : row.performance <= bestResult
    );

    return match ? match.points : 0;
}

function buildPointMap(pointInputs, rowsByGender, timeMeasure, sport) {
    const pointMap = new Map();
    const scales = new Map();
    const highJump = sport === "hoch";

    for (const { studentId, gender, ageCategory, bestResult } of pointInputs) {
        if (bestResult === 0) {
            pointMap.set(studentId, null);
            continue;
        }

        const scaleKey = highJump ? `${gender}|${ageCategory}` : gender;
        if (!scales.has(scaleKey)) {
            const rows = rowsByGender.get(gender) ?? [];
            const scale = highJump ? resolveHighJumpScale(rows, gender, ageCategory) : rows;
            scales.set(scaleKey, sortScale(scale, timeMeasure));
        }
        pointMap.set(studentId, findPoints(scales.get(scaleKey), bestResult, timeMeasure));
    }

    return pointMap;
}

async function fetchGradesForStudents(gradeLookups) {
    if (gradeLookups.length === 0) return new Map();

    const gradeMap = new Map();

    const pairs = [...new Map(
        gradeLookups.map(g => [`${g.gender}|${g.ageCategory}`, g])
    ).values()];

    for (const { gender, ageCategory } of pairs) {
        const rows = await sql`
            SELECT average_points_per_category, grade
            FROM grades_table
            WHERE gender       = ${gender}
            AND   age_category = ${ageCategory}
            ORDER BY average_points_per_category DESC
        `;

        const studentsForPair = gradeLookups.filter(
            g => g.gender === gender && g.ageCategory === ageCategory
        );

        for (const { studentId, points } of studentsForPair) {
            const match = rows.find(r => r.average_points_per_category <= points);
            gradeMap.set(studentId, match ? match.grade : 1);
        }
    }

    return gradeMap;
}

export async function POST(req) {
    requireAnyRole(req, ["teacher", "assistant"]);

    const body = await req.json();
    const {
        students,
        sport,
        skippedStudents  = {},
        attemptHeights   = {},
        results          = {},
        scores           = {},
    } = body;

    if (!students?.length || !sport) {
        return new Response(JSON.stringify({ error: "Fehlende Parameter." }), { status: 400 });
    }

    try {
        const sportConfig = await fetchSportConfig(sport);

        if (!sportConfig) {
            return new Response(JSON.stringify({ error: "Unbekannte Sportart." }), { status: 400 });
        }

        const studentIds = students.map(s => s.id);

        const studentInfos = await sql`
            SELECT id, name, surname, gender, age_category, class_group
            FROM students
            WHERE id = ANY(${studentIds})
        `;

        const infoById = Object.fromEntries(studentInfos.map(s => [s.id, s]));

        const validStudents = [];

        for (const student of students) {
            const info = infoById[student.id];
            if (!info) {
                console.warn(`⚠️  Kein Profil gefunden für ID ${student.id}`);
                continue;
            }
            const isSkipped  = !!skippedStudents[student.id];
            const bestResult = isSkipped
                ? 0
                : getBestResult(
                    scores[student.id],
                    attemptHeights[student.id],
                    results[student.id],
                    sportConfig
                  );

            validStudents.push({ student, info, isSkipped, bestResult });
        }

        const genders = [...new Set(validStudents.map(({ info }) => info.gender))];
        const rowsByGender = await fetchPointRowsByGender(sport, genders);
        const limitsByGender = buildLimitsByGender(rowsByGender);

        const invalid = findInvalidValues(validStudents, limitsByGender, sportConfig, attemptHeights, scores);

        if (invalid.length > 0) {
            return new Response(
                JSON.stringify({ error: `Unrealistische Werte: ${invalid.join(" · ")}` }),
                { status: 400 }
            );
        }

        const pointInputs = validStudents
            .filter(({ isSkipped }) => !isSkipped)
            .map(({ student, info, bestResult }) => ({
                studentId:   student.id,
                gender:      info.gender,
                ageCategory: info.age_category,
                bestResult,
            }));

        const pointMap = buildPointMap(pointInputs, rowsByGender, sportConfig.time_measure, sport);

        const gradeLookups = validStudents
            .filter(({ isSkipped }) => !isSkipped)
            .flatMap(({ student, info }) => {
                const points = pointMap.get(student.id);
                if (points === null || points === undefined) return [];
                return [{
                    studentId:   student.id,
                    gender:      info.gender,
                    ageCategory: info.age_category,
                    points,
                }];
            });

        const gradeMap = await fetchGradesForStudents(gradeLookups);

        const existingRows = await sql`
            SELECT id, student_id
            FROM results
            WHERE student_id = ANY(${studentIds})
            AND   sport      = ${sport}
        `;
        const existingById = Object.fromEntries(existingRows.map(r => [r.student_id, r.id]));

        for (const { student, info, isSkipped, bestResult } of validStudents) {
            const points = isSkipped ? null : (pointMap.get(student.id) ?? 0);
            const grade  = isSkipped ? null : (gradeMap.get(student.id) ?? null);

            const heightsArr        = sportConfig.checkFails
                ? toArray(attemptHeights[student.id]).map(v => v === "" ? null : parseFloat(v) || null)
                : null;

            const attemptResultsArr = sportConfig.checkFails
                ? toArray(results[student.id]).map(v => v === null || v === undefined ? null : Boolean(v))
                : null;

            const scoresArr         = !sportConfig.checkFails
                ? toArray(scores[student.id]).map(v => v === "" ? null : v)
                : null;

            const update = {
                student_id:      student.id,
                sport,
                group:           `${info.class_group}-${info.gender}`,
                heights:         heightsArr        !== null ? JSON.stringify(heightsArr)        : null,
                attempt_results: attemptResultsArr !== null ? JSON.stringify(attemptResultsArr) : null,
                scores:          scoresArr         !== null ? JSON.stringify(scoresArr)         : null,
                best_result:     isSkipped ? null : bestResult || null,
                points,
                skipped:         isSkipped,
                grade,
            };

            const existingId = existingById[student.id];

            if (existingId) {
                const { points, grade, ...attempt } = update;
                // Saving a group can resubmit a jump whose result has not changed.
                const retainHighJumpGrade = sql`
                    sport = 'hoch'
                    AND best_result IS NOT DISTINCT FROM ${attempt.best_result}
                    AND skipped IS NOT DISTINCT FROM ${attempt.skipped}
                `;
                await sql`
                    UPDATE results SET ${sql(attempt)},
                        points = CASE WHEN ${retainHighJumpGrade} THEN points ELSE ${points} END,
                        grade = CASE WHEN ${retainHighJumpGrade} THEN grade ELSE ${grade} END
                    WHERE  id = ${existingId}
                `;
            } else {
                await sql`INSERT INTO results ${sql(update)}`;
            }
        }

        return new Response(JSON.stringify({ success: true }), { status: 200 });

    } catch (e) {
        console.error("🚨 Fehler beim Speichern der Resultate:", e?.message ?? e);
        if (e?.query)  console.error("   Query:", e.query);
        if (e?.detail) console.error("   Detail:", e.detail);
        return new Response(
            JSON.stringify({ error: "Fehler beim Speichern.", detail: e?.message ?? String(e) }),
            { status: 500 }
        );
    }
}
