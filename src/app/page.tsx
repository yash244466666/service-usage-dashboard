import { buildDashboard } from "@/lib/pipeline";
import { rawDataset } from "@/lib/dataset";
import Dashboard from "@/components/dashboard";

export default function Page() {
  const initialData = buildDashboard(rawDataset);

  return <Dashboard initialData={initialData} />;
}
