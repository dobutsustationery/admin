import { initialChannel, reduceChannel } from "./channel-state";
import type { ChannelStream } from "./event-streams";

let part: any;
self.onmessage = ({
  data,
}: {
  data: { channel: ChannelStream; events?: any[]; snapshot?: any };
}) => {
  const { channel, events } = data;
  if (events) {
    for (const a of events) part = reduceChannel(part, channel, a);
    self.postMessage({ applied: events.length });
  } else if ("snapshot" in data) {
    part = data.snapshot ?? initialChannel(channel);
    self.postMessage({ ready: true });
  } else self.postMessage({ part });
};
