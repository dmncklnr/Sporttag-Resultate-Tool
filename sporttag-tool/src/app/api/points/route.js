export const dynamic = 'force-dynamic';
import sql from "../../lib/db";
import {requireAnyRole} from "@/app/lib/auth";
import {resolveHighJumpScale} from "@/app/lib/highJumpScale";

// GET-Handler: Punktetabelle für Sportart + Geschlecht abrufen
export async function GET(req) {
    const { searchParams } = new URL(req.url);
    const sport = searchParams.get("sport");
    const gender = searchParams.get("gender");
    // Nur Lehrer oder Assistenten dürfen zugreifen
    const user = requireAnyRole(req, ["teacher", "assistant"]);

    // Fehlende Parameter → Bad Request
    if (!sport || !gender) {
        return new Response(JSON.stringify({ error: "sport und gender sind erforderlich." }), { status: 400 });
    }

    // Punktetabelle aus der Datenbank abfragen
    const pointsTable = await sql`
        SELECT performance, points
        FROM points_table
        WHERE sport_code = ${sport} AND gender = ${gender}
        ORDER BY performance DESC
    `;

    // Fehler bei der Abfrage → Internal Server Error
    if (!pointsTable) {
        return new Response(JSON.stringify({ error: "Fehler bei der Abfrage" }), { status: 500 });
    }

    if (sport !== "hoch") {
        return new Response(JSON.stringify({ data: pointsTable }), { status: 200 });
    }

    const adultPoints = new Map(resolveHighJumpScale(pointsTable, gender, "18+")
        .map(row => [Number(row.performance), row.points]));
    const scale = resolveHighJumpScale(pointsTable, gender).map(row => {
        const points18Plus = adultPoints.get(Number(row.performance));
        return row.points === points18Plus ? row : { ...row, points18Plus };
    });
    return new Response(JSON.stringify({ data: scale }), { status: 200 });
}
