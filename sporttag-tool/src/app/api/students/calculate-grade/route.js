export const dynamic = 'force-dynamic';
import sql from "../../../lib/db";
import { requireAnyRole } from "@/app/lib/auth";

// Noten und Gesamtpunkte für alle Schüler neu berechnen
export async function POST(req) {
    const user = requireAnyRole(req, ["teacher", "assistant"]);

    try {
        // Schüler, Notenskala, Resultate laden
        const [students, grades, results] = await Promise.all([
            sql`SELECT id, age_category, gender FROM students`,
            sql`SELECT average_points_per_category, grade, gender, age_category FROM grades_table`,
            sql`SELECT student_id, points, skipped FROM results`
        ]);

        if (!students || !grades || !results) {
            return new Response(JSON.stringify({ error: "Fehler beim Laden der Daten." }), { status: 500 });
        }

        // Resultate nach Schüler gruppieren
        const resultMap = results.reduce((acc, r) => {
            if (!acc[r.student_id]) acc[r.student_id] = [];
            acc[r.student_id].push(r);
            return acc;
        }, {});

        // Notenskala nach Geschlecht & Alterskategorie gruppieren, höchste Schwelle zuerst
        const gradeScales = grades.reduce((acc, g) => {
            const key = `${g.gender}|${g.age_category}`;
            if (!acc[key]) acc[key] = [];
            acc[key].push({ threshold: Number(g.average_points_per_category), grade: g.grade });
            return acc;
        }, {});
        Object.values(gradeScales).forEach(scale => scale.sort((a, b) => b.threshold - a.threshold));

        const updates = [];

        for (const student of students) {
            const { id, gender, age_category } = student;
            const studentResults = resultMap[id] || [];

            // Nur absolvierte Disziplinen berücksichtigen
            const participated = studentResults.filter(r => r.points !== null && r.skipped !== true);

            const totalPoints = participated.reduce((sum, r) => sum + Number(r.points), 0);

            let finalGrade = 1;

            if (participated.length > 0) {
                // Durchschnittspunkte pro absolvierter Disziplin → Note aus Notenskala
                const avgPoints = totalPoints / participated.length;
                const scale = gradeScales[`${gender}|${age_category}`] || [];
                const match = scale.find(s => s.threshold <= avgPoints);
                if (match) finalGrade = match.grade;
            }

            updates.push({ id, grade: finalGrade, total_points: totalPoints });
        }

        // Updates ausführen
        const updatePromises = updates.map(update =>
            sql`
                UPDATE students
                SET grade = ${update.grade}, total_points = ${update.total_points}
                WHERE id = ${update.id}
            `
        );

        const updateResults = await Promise.all(updatePromises);

        // Fehler prüfen
        for (let i = 0; i < updateResults.length; i++) {
            const { error } = updateResults[i];
            if (error) {
                console.error(`❌ Fehler bei Update von ${updates[i].id}:`, error);
                return new Response(JSON.stringify({ error: error.message }), { status: 500 });
            }
        }

        return new Response(JSON.stringify({ success: true, updated: updates.length }), { status: 200 });
    } catch (err) {
        console.error("❌ Interner Fehler:", err);
        return new Response(JSON.stringify({ error: "Interner Serverfehler" }), { status: 500 });
    }
}
