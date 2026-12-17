import { amazonCatalog } from "./amazon-catalog-slice";
import { shopifyCatalog } from "./shopify-catalog-slice";
import { reduceAmazonAudit } from "./amazon-audit";
import { reducePreparation } from "./amazon-preparation";
import { normalizeTimestampedAction } from "./timestamped-action";
import { routeEvent, type ChannelStream } from "./event-streams";

// Only these fields are shared with a business-owned slice.
function businessFields(state: any) {
  const { mappings, imageBaselines } = state.amazonAudit;
  const { jobs, rows, ...preferences } = state.amazonPreparation;
  return {
    amazonAudit: {
      mappings,
      ...(imageBaselines === undefined ? {} : { imageBaselines }),
    },
    amazonPreparation: preferences,
  };
}
export function businessSnapshot(state: any) {
  const { amazonCatalog, shopifyCatalog, syncQueue, shopifySync, ...rest } =
    state;
  return { ...rest, ...businessFields(state) };
}
export function channelSnapshot(state: any, channel: ChannelStream) {
  if (channel === "shopify") return { shopifyCatalog: state.shopifyCatalog };
  const { mappings, imageBaselines, ...audit } = state.amazonAudit;
  const { jobs, rows } = state.amazonPreparation;
  return {
    amazonCatalog: state.amazonCatalog,
    amazonAudit: audit,
    amazonPreparation: { jobs, rows },
  };
}
export function installChannel(state: any, channel: ChannelStream, part: any) {
  if (channel === "shopify")
    return { ...state, shopifyCatalog: part.shopifyCatalog };
  const business = businessFields(state);
  return {
    ...state,
    amazonCatalog: part.amazonCatalog,
    amazonAudit: { ...part.amazonAudit, ...business.amazonAudit },
    amazonPreparation: {
      ...part.amazonPreparation,
      ...business.amazonPreparation,
    },
  };
}
export function initialChannel(channel: ChannelStream) {
  const init = { type: "@@INIT" };
  return channel === "shopify"
    ? { shopifyCatalog: shopifyCatalog(undefined, init) }
    : channelSnapshot(
        {
          amazonCatalog: amazonCatalog(undefined, init),
          amazonAudit: reduceAmazonAudit(undefined, init),
          amazonPreparation: reducePreparation(undefined, init),
        },
        channel,
      );
}
export function reduceChannel(state: any, channel: ChannelStream, input: any) {
  if (routeEvent(input.type) !== channel)
    throw Error("Misrouted " + input.type + " in " + channel);
  const a = normalizeTimestampedAction(input);
  if (channel === "shopify")
    return {
      ...state,
      shopifyCatalog: shopifyCatalog(state.shopifyCatalog, a),
    };
  return {
    ...state,
    amazonCatalog: amazonCatalog(state.amazonCatalog, a),
    amazonAudit: reduceAmazonAudit(state.amazonAudit, a),
    amazonPreparation: reducePreparation(state.amazonPreparation, a),
  };
}
