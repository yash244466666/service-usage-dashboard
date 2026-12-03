import rawData from "../../../../data/service-usage.json";
import { buildDashboard, QueryError } from "@/lib/pipeline";

export const dynamic = "force-dynamic";

export async function GET(request: Request) {
  try {
    const { searchParams } = new URL(request.url);
    const dashboard = buildDashboard(rawData, {
      service: searchParams.get("service"),
      from: searchParams.get("from"),
      to: searchParams.get("to"),
    });

    return Response.json(dashboard, {
      headers: {
        "Cache-Control": "no-store",
      },
    });
  } catch (error) {
    if (error instanceof QueryError) {
      return Response.json({ error: error.message }, { status: 400 });
    }
    console.error("Dashboard API failed", error);
    return Response.json(
      { error: "The dashboard could not be built." },
      { status: 500 },
    );
  }
}
