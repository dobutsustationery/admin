import { routeEvent, routingVersion, type Stream } from "./event-streams";
export type Layout =
  | { mode: "legacy" }
  | { mode: "split"; generation: string; project: string };
let layout: Layout = { mode: "legacy" };
export function parseLayout(data: any, project: string): Layout {
  if (!data || data.mode === "legacy") return { mode: "legacy" };
  if (data.mode === "paused")
    throw Error("Event migration in progress. Reload when migration finishes.");
  if (
    data.mode !== "split" ||
    data.version !== routingVersion ||
    typeof data.generation !== "string" ||
    !data.generation ||
    !project
  )
    throw Error("Unsupported event stream configuration. Reload the app.");
  return { mode: "split", generation: data.generation, project };
}
export const useLayout = (value: Layout) => {
  layout = value;
};
export const splitEnabled = () => layout.mode === "split";
export function cacheScope(stream: Stream) {
  return layout.mode === "split"
    ? [layout.project, layout.generation, stream].join(":")
    : "";
}
export function eventCollection(type: string) {
  return layout.mode === "split" ? routeEvent(type) : "broadcast";
}
export function businessCollection() {
  return layout.mode === "split" ? "business" : "broadcast";
}
