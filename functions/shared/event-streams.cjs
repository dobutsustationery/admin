const { AsyncLocalStorage } = require("node:async_hooks");
const routes = require("./event-routes.json");
const mode = new AsyncLocalStorage();
const destinations = new Map();
for (const name of ["amazon_legacy", "shopify", "diagnostics"])
  for (const type of routes[name]) destinations.set(type, name);
const split = () => mode.getStore() === "split";
function collectionFor(type) {
  if (!split()) return "broadcast";
  if (!type) throw Error("Missing event type");
  return destinations.get(type) || "business";
}
// Resolve once before the handler makes external calls. Concurrent invocations
// on a warm instance must not share a mutable flag. Drain before switching.
async function withStreams(db, handler) {
  const config = (await db.doc("event_stream_config/current").get()).data();
  const name = config ? config.mode : "legacy";
  if (
    name !== "legacy" &&
    !(
      name === "split" &&
      config.version === routes.version &&
      config.generation
    )
  )
    throw Error("Event writes are paused or require a newer worker");
  return mode.run(name, handler);
}
function bindStreams(db, trigger) {
  return (options, handler) =>
    trigger(options, (...args) => withStreams(db, () => handler(...args)));
}
function append(tx, db, id, event) {
  const ref = db.collection(collectionFor(event.type)).doc(id);
  if (!split()) return tx.set(ref, event);
  const { FieldValue } = require("firebase-admin/firestore");
  return tx.create(ref, { ...event, timestamp: FieldValue.serverTimestamp() });
}
// A historical deterministic ID remains claimed even if its reducer was inert.
async function createBusinessOnce(db, id, data) {
  const name = collectionFor(data.type);
  if (
    name === "business" &&
    (await db.collection("business_inert").doc(id).get()).exists
  )
    return false;
  await db.collection(name).doc(id).create(data);
  return true;
}
module.exports = {
  withStreams,
  bindStreams,
  split,
  collectionFor,
  append,
  createBusinessOnce,
};
