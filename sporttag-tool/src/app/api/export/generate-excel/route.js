export const dynamic = 'force-dynamic';
import writeExcelFile from "write-excel-file/node";
import { teacherExport } from "@/app/lib/export-audit";

// POST-Handler für Excel-Export, nur für Lehrer erlaubt
export const POST = teacherExport("excel", async (req) => {
    try {
        // Request-Daten extrahieren
        const { exportData, showDetails, showGrades } = await req.json();
        const { ranglisten, sportHeaders, sportUnitMap, sportNameMap } = exportData;

        // Einzelne Disziplin-Zelle formatieren
        const formatDisziplinZelle = (s, sport, sportUnitMap) => {
            if (s.assistant_bool) return "-";
            const detail = s.resultDetails?.[sport];
            if (detail?.skipped) return "Übersprungen";

            const value = detail?.value;
            const unit = sportUnitMap[sport] || "";
            const points = detail?.points;
            const grade = detail?.grade;

            const parts = [];
            if (value !== undefined && value !== null) parts.push(`${value} ${unit}`.trim());
            if (points != null) parts.push(`${points} Pkt.`);
            if (grade != null) parts.push(`Note: ${grade}`);

            return parts.join(" | ");
        };

        // Disziplin-Zellen für eine ganze Zeile generieren
        const generateDisziplinZellen = (s, sportHeaders, sportUnitMap) => {
            return sportHeaders.map(sport => formatDisziplinZelle(s, sport, sportUnitMap));
        };

        // Eine vollständige Zeile pro Schüler erzeugen
        const generateExportRow = (s, i, sportHeaders, sportUnitMap) => {
            const rankDisplay = s.rang || (s.assistant_bool ? "Helfer" : (i + 1));
            return [
                rankDisplay,
                s.name,
                s.surname,
                s.class_group,
                s.total_points,
                ...(showGrades ? [s.grade ?? "-"] : []),
                ...(showDetails ? generateDisziplinZellen(s, sportHeaders, sportUnitMap) : [])
            ];
        };

        const headers = [
            "Rang", "Vorname", "Nachname", "Klasse", "Totale Punkte",
            ...(showGrades ? ["Note"] : []),
            ...(showDetails ? sportHeaders.map(code => sportNameMap?.[code] || code) : [])
        ];
        const sheets = Object.entries(ranglisten)
            .filter(([, list]) => list.length !== 0)
            .map(([name, list]) => ({
                sheet: name.slice(0, 31),
                data: [headers, ...list.map((student, i) => generateExportRow(student, i, sportHeaders, sportUnitMap))]
            }));

        const sheetNames = new Set(sheets.map(({ sheet }) => sheet));
        if (sheets.length === 0 || sheetNames.size !== sheets.length) {
            throw new Error("Für den Excel-Export braucht es Ranglisten mit eindeutigen Tabellennamen.");
        }

        const excelBuffer = await writeExcelFile(sheets).toBuffer();

        // Excel-Datei als Download zurückgeben
        return new Response(excelBuffer, {
            headers: {
                'Content-Type': 'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet',
                'Content-Disposition': 'attachment; filename="rangliste.xlsx"'
            }
        });
    } catch {
        return Response.json({ error: "Fehler beim Generieren der Excel-Datei" }, { status: 500 });
    }
});
