import rawData from "../../data/service-usage.json";
import { buildDashboard } from "@/lib/pipeline";
import Dashboard from "@/components/dashboard";

export const dynamic = "force-dynamic";

export default function Page() {
  const initialData = buildDashboard(rawData);

  return <Dashboard initialData={initialData} />;
}
