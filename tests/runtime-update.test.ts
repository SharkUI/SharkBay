import { describe, expect, it } from "vitest";
import { updateAsset } from "../src/server/runtime-update.js";
import { ApplicationRuntime } from "../src/runtime/application-runtime.js";

const digest = "sha256:" + "a".repeat(64);
const release = {
  tag_name: "v1.2.3", draft: false, prerelease: false,
  assets: ["sharkbay-runtime-1.2.3.tgz", "sharkbay-runtime-1.2.3-macos-arm64.tar.gz"].map(name => ({ name, digest })),
};

describe("Runtime upgrades", () => {
  it("uses versioned, verified GitHub assets for both installation types", () => {
    for (const bundled of [false, true]) {
      const asset = release.assets[Number(bundled)]!;
      expect(updateAsset(release, bundled)).toEqual({ version: "1.2.3", sha256: digest.slice(7),
        url: "https://github.com/SharkUI/SharkBay/releases/download/v1.2.3/" + asset.name });
    }
  });
  it("rejects unpublished, prerelease, mismatched and unverified assets", () => {
    for (const changes of [{ draft: true }, { prerelease: true }, { tag_name: "v1.2.3-beta.1" },
      { tag_name: "v9.0.0" }, { assets: [{ ...release.assets[0]!, digest: "" }] }]) {
      expect(() => updateAsset({ ...release, ...changes }, false)).toThrow();
    }
  });
  it("drains pending work before checking for terminals, and resumes after a busy refusal", async () => {
    let complete!: () => void;
    let sessions: { status: string }[] = [];
    const state = { started: true, pending: new Set([new Promise<void>(resolve => { complete = resolve; })]),
      core: { listTerminalSessions: async () => sessions } };
    const prepare = () => Reflect.apply(ApplicationRuntime.prototype.prepareIdleUpdate, state, []) as Promise<void>;
    const waiting = prepare();
    expect(state.started).toBe(false);
    sessions = [{ status: "running" }];
    complete();
    await expect(waiting).rejects.toThrow("Finish active");
    expect(state.started).toBe(true);
    sessions = [];
    await prepare();
    expect(state.started).toBe(false);
  });
});
