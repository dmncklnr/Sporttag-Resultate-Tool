import { getUserFromRequest } from "./auth";

function logExport(response, format, user) {
    console.info(JSON.stringify({
        event: "sporttag.export",
        timestamp: new Date().toISOString(),
        format,
        role: user?.role ?? null,
        accountId: user?.id ?? null,
        status: response.status,
    }));

    return response;
}

export function teacherExport(format, generate) {
    return async (request) => {
        let user;
        try {
            user = getUserFromRequest(request);
        } catch {
            const response = Response.json({ error: "Nicht eingeloggt" }, { status: 401 });
            return logExport(response, format);
        }

        if (user.role !== "teacher") {
            const response = Response.json({ error: "Keine Berechtigung" }, { status: 403 });
            return logExport(response, format, user);
        }

        return logExport(await generate(request), format, user);
    };
}
