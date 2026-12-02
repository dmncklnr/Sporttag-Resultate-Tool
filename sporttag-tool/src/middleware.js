import { NextResponse } from "next/server";
import { requireAnyRole } from "./app/lib/auth";

export function middleware(req) {
    const allowedRoles = req.nextUrl.pathname.startsWith("/upload")
        ? ["teacher"]
        : ["teacher", "assistant"];

    let response;
    try {
        requireAnyRole(req, allowedRoles);
        response = NextResponse.next();
    } catch (error) {
        response = error.status === 403
            ? new NextResponse(null, { status: 403 })
            : NextResponse.redirect(new URL("/login", req.url));
    }

    response.headers.set("Cache-Control", "private, no-store");
    return response;
}

export const config = {
    runtime: "nodejs",
    matcher: ["/menu", "/sports/:path*", "/upload"],
};
