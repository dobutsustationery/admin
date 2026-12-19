import { beforeEach, describe, expect, it, vi } from "vitest";
import { initializeApp } from "firebase/app";
import {
  collection,
  documentId,
  getCountFromServer,
  getDocsFromServer,
  getFirestore,
  onSnapshot,
  orderBy,
  query,
  queryEqual,
  startAfter,
  Timestamp,
} from "firebase/firestore";
import { listenStream, type Listener } from "$lib/stream-listener";

vi.mock("firebase/firestore", async (original) => ({
  ...(await original<typeof import("firebase/firestore")>()),
  getCountFromServer: vi.fn(),
  getDocsFromServer: vi.fn(),
  onSnapshot: vi.fn(),
}));

const db = getFirestore(
  initializeApp({ projectId: "demo-progress" }, "progress"),
);
const timestamp = new Timestamp(100, 123000);
const count = vi.mocked(getCountFromServer);
const page = vi.mocked(getDocsFromServer);

function rows(...ids: string[]) {
  return {
    size: ids.length,
    docs: ids.map((id) => ({
      id,
      metadata: { hasPendingWrites: false },
      data: () => ({ type: "update_item", timestamp }),
    })),
  };
}
function fixture() {
  const controller = new AbortController();
  const listener = {
    signal: controller.signal,
    apply: vi.fn(),
    ready: vi.fn(),
    failed: vi.fn(),
    progress: vi.fn(),
  } satisfies Listener;
  return { listener, controller };
}

beforeEach(() => {
  vi.resetAllMocks();
  vi.mocked(onSnapshot).mockReturnValue(vi.fn());
});

describe("business replay progress", () => {
  it("can apply the first page before the uncapped count arrives", async () => {
    const { listener } = fixture();
    let resolve!: () => void;
    count.mockReturnValue(
      new Promise((done) => {
        resolve = () => done({ data: () => ({ count: 625 }) } as any);
      }),
    );
    page.mockResolvedValue(rows("a", "b") as any);
    await listenStream(db, "business", listener);
    expect(
      queryEqual(
        count.mock.calls[0][0],
        query(
          collection(db, "business"),
          orderBy("timestamp"),
          orderBy(documentId()),
        ),
      ),
    ).toBe(true);
    expect(listener.progress).toHaveBeenCalledWith(2, undefined);
    resolve();
    await vi.waitFor(() =>
      expect(listener.progress).toHaveBeenLastCalledWith(2, 625),
    );
  });

  it("counts after both parts of the saved cursor, excluding reread timestamp ties", async () => {
    const { listener } = fixture();
    count.mockResolvedValue({ data: () => ({ count: 1 }) } as any);
    page.mockResolvedValue(rows("a", "b", "c") as any);
    await listenStream(db, "business", {
      ...listener,
      cursor: { timestamp, id: "b" },
    });
    expect(
      queryEqual(
        count.mock.calls[0][0],
        query(
          collection(db, "business"),
          orderBy("timestamp"),
          orderBy(documentId()),
          startAfter(timestamp, "b"),
        ),
      ),
    ).toBe(true);
    expect(listener.progress.mock.calls).toEqual([
      [0, 1],
      [1, 1],
    ]);
    expect(
      listener.apply.mock.calls[0][0].map((a: { id: string }) => a.id),
    ).toEqual(["c"]);
  });

  it("continues with loaded actions alone when counting fails", async () => {
    const { listener } = fixture();
    count.mockRejectedValue(new Error("count unavailable"));
    page.mockResolvedValue(rows("a") as any);
    await listenStream(db, "business", listener);
    expect(listener.progress.mock.calls).toEqual([[1, undefined]]);
    expect(listener.failed).not.toHaveBeenCalled();
  });

  it("accounts for extra events committed after counting", async () => {
    const { listener } = fixture();
    count.mockResolvedValue({ data: () => ({ count: 1 }) } as any);
    page.mockResolvedValue(rows("a", "b") as any);
    await listenStream(db, "business", listener);
    expect(listener.progress).toHaveBeenLastCalledWith(2, 2);
  });

  it("ignores a late result after cancellation", async () => {
    const { listener, controller } = fixture();
    count.mockResolvedValue({ data: () => ({ count: 5 }) } as any);
    page.mockResolvedValue(rows() as any);
    const startup = listenStream(db, "business", listener);
    controller.abort();
    await startup;
    expect(listener.progress).not.toHaveBeenCalled();
  });

  it("does not issue an aggregation for listeners without a meter", async () => {
    const { listener } = fixture();
    page.mockResolvedValue(rows() as any);
    await listenStream(db, "shopify", { ...listener, progress: undefined });
    expect(count).not.toHaveBeenCalled();
  });
});
