import { NextResponse } from "next/server";

export async function GET() {
  return NextResponse.json(
    {
      status: "ok",
      service: "wng-leads-api",
      timestamp: new Date().toISOString(),
    },
    { status: 200 }
  );
}
