import { describe, expect, it } from "vitest";
import {
  projectMarketplaceIssues,
  marketplaceCoverage,
} from "$lib/amazon-marketplace-issues";
import {
  initialAmazonAudit,
  reduceAmazonAudit,
  auditScope,
  UK_MARKETPLACE,
} from "$lib/amazon-audit";
const DE = "A1PA6795UKMFR9",
  FR = "A13V1IB3VIYZZH";
const observed = (marketplaceId: string, sku: string, issues: any[]) => ({
  id: `${marketplaceId}:${sku}`,
  sellerId: "s",
  marketplaceId,
  sku,
  at: 10,
  status: 200,
  raw: {
    summaries: [
      {
        marketplaceId,
        asin: sku,
        itemName: "Translated remote title",
        status: ["DISCOVERABLE"],
      },
    ],
    issues,
  },
});
const gpsr = {
  code: "100632",
  severity: "ERROR",
  message: "GPSR",
  enforcements: { actions: [{ action: "LISTING_SUPPRESSED" }] },
};
describe("Amazon marketplace issue dashboard", () => {
  it("aggregates countries and variants into one local listing and retains every independent issue", () => {
    const obs = [
      observed(DE, "blue", [
        gpsr,
        { code: "100526", message: "safety missing" },
        { code: "100528", message: "RP missing" },
      ]),
      observed(FR, "green", [
        gpsr,
        { code: "100526", message: "safety missing" },
        { code: "18299", message: "Approval" },
        { code: "100530", message: "EPR" },
      ]),
    ];
    const state = {
      amazonAudit: {
        ...initialAmazonAudit,
        sellerId: "s",
        observations: Object.fromEntries(
          obs.map((o) => [auditScope("s", o.marketplaceId, o.sku), o]),
        ),
      },
      inventory: { idToItem: { blue: { description: "Amifa sticky notes" } } },
      listings: {
        idToHandle: { blue: "notes", green: "notes" },
        handleToListing: { notes: { title: "Amifa sticky notes" } },
      },
    };
    const rows = projectMarketplaceIssues(state);
    expect(rows).toHaveLength(1);
    expect(rows[0].offers).toHaveLength(2);
    expect(rows[0].title).toBe("Amifa sticky notes");
    expect(rows[0].issues.sort()).toEqual(
      ["gpsr_safety", "gpsr_responsible", "eu_approval", "eu_epr"].sort(),
    );
    expect(rows[0].offers[0].issues.every((i) => i.suppressed)).toBe(true);
  });
  it("keeps unmapped Amazon-only SKUs visible and ignores a different seller", () => {
    const rows = projectMarketplaceIssues({
      amazonAudit: {
        ...initialAmazonAudit,
        sellerId: "s",
        observations: {
          x: observed(DE, "unmapped", [gpsr]),
          y: { ...observed(DE, "wrong", [gpsr]), sellerId: "another" },
        },
      },
    });
    expect(rows).toHaveLength(1);
    expect(rows[0].handle).toBe("amazon:unmapped");
    expect(rows[0].issues).toEqual(["gpsr_other"]);
  });
  it("does not change the UK source scope when an EU catalogue audit arrives", () => {
    const state = reduceAmazonAudit(
      { ...initialAmazonAudit, sellerId: "s" },
      {
        type: "amazonAudit/job",
        payload: {
          id: "eu",
          sellerId: "s",
          marketplaceId: DE,
          mode: "catalogue",
          startedAt: 100,
          updatedAt: 100,
          status: "complete",
        },
      },
    );
    expect(state.marketplaceId).toBe(UK_MARKETPLACE);
    const next = reduceAmazonAudit(state, {
      type: "amazonAudit/job",
      payload: {
        id: "uk",
        sellerId: "s",
        marketplaceId: UK_MARKETPLACE,
        mode: "catalogue",
        startedAt: 99,
        updatedAt: 101,
        status: "complete",
      },
    });
    expect(next.runs.uk).toBeDefined();
    expect(next.marketplaceId).toBe(UK_MARKETPLACE);
  });
  it("does not call unchecked EU stores clean; coverage reports missing and partial audits", () => {
    const coverage = marketplaceCoverage({
      ...initialAmazonAudit,
      sellerId: "s",
      runs: {
        de: {
          sellerId: "s",
          marketplaceId: DE,
          mode: "catalogue",
          startedAt: 1,
          updatedAt: 2,
          status: "partial",
        },
      },
    });
    expect(coverage.find((m) => m.id === DE)?.run.status).toBe("partial");
    expect(coverage.find((m) => m.id === FR)?.run).toBeUndefined();
  });
  it("records GPSR submission acceptance separately from the latest observed enforcement", () => {
    const observation = observed(DE, "blue", [gpsr]);
    const state = reduceAmazonAudit(
      {
        ...initialAmazonAudit,
        sellerId: "s",
        observations: { x: observation },
      },
      {
        type: "amazonAudit/compliance",
        payload: {
          id: "j",
          sku: "blue",
          marketplaceId: DE,
          updatedAt: 20,
          status: "submitted",
        },
      },
    );
    expect(state.compliance?.j.status).toBe("submitted");
    expect(projectMarketplaceIssues({ amazonAudit: state })[0].issues).toEqual([
      "gpsr_other",
    ]);
  });
});

it("refreshes the observation timestamp for a verified unchanged EU page without clearing its issues", () => {
  const o = observed(DE, "blue", [gpsr]);
  const key = auditScope("s", DE, "blue");
  const state = reduceAmazonAudit(
    { ...initialAmazonAudit, sellerId: "s", observations: { [key]: o } },
    {
      type: "amazonAudit/unchanged",
      payload: {
        sellerId: "s",
        marketplaceId: DE,
        skus: ["blue"],
        at: 100,
        responseId: "next",
      },
    },
  );
  expect(state.observations[key].at).toBe(100);
  expect(state.observations[key].raw).toEqual(o.raw);
  expect(projectMarketplaceIssues({ amazonAudit: state })[0].issues).toEqual([
    "gpsr_other",
  ]);
});
