import {
  expect,
  type Locator,
  type Page,
  type TestInfo,
} from "@playwright/test";
import { writeFileSync } from "node:fs";
import { dirname, join } from "node:path";

interface StepOptions {
  description: string;
  verifications: { spec: string; check: () => Promise<unknown> }[];
  // Omit for a composed screen. Capture the body or an overlay independently otherwise.
  target?: Locator;
}

export class TestStepHelper {
  private title = "";
  private description = "";
  private steps: string[] = [];
  constructor(
    private page: Page,
    private testInfo: TestInfo,
  ) {}
  setMetadata(title: string, description: string) {
    this.title = title;
    this.description = description;
  }
  async step(id: string, { description, verifications, target }: StepOptions) {
    if (!verifications.length)
      throw Error("Every step needs a DOM verification");
    if (!/^[a-z0-9_-]+$/.test(id)) throw Error("Use a descriptive step slug");
    const filename =
      String(this.steps.length).padStart(3, "0") +
      "-" +
      id.replaceAll("_", "-") +
      ".png";
    for (const verification of verifications) await verification.check();
    const options = {
      timeout: 2000,
      maxDiffPixels: 0,
      threshold: 0,
      animations: "disabled",
      caret: "hide",
    } as const;
    if (target) await expect(target).toHaveScreenshot(filename, options);
    else
      await expect(this.page).toHaveScreenshot(filename, {
        ...options,
        fullPage: true,
      });
    this.steps.push(
      [
        "## " + description,
        "",
        "![" + description + "](screenshots/" + filename + ")",
        "",
        ...verifications.map((v) => "- [x] " + v.spec),
      ].join("\n"),
    );
  }
  generateDocs() {
    if (!this.title || !this.steps.length)
      throw Error("Missing test metadata or steps");
    writeFileSync(
      join(dirname(this.testInfo.file), "README.md"),
      ["# " + this.title, this.description, ...this.steps].join("\n\n") + "\n",
    );
  }
}
