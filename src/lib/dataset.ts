import raw from "../../data/service-usage.json";

/**
 * The single source snapshot. It is intentionally importable from both the
 * server render and the browser build: the dashboard's filter changes run the
 * same pure pipeline client-side, which keeps the static GitHub Pages build
 * fully interactive while the server build still exposes the dynamic API.
 */
export const rawDataset: unknown = raw;
