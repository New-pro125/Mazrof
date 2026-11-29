jest.mock("@/features/settings", () => ({
  useSettings: (selector: (state: unknown) => unknown) =>
    selector({ storage: { autoDownloadSizeLimit: 20, maxLimitFileSize: 20 } }),
}));

describe("upload gate", () => {
  it("uses the provider value on the first selection", async () => {
    const { canUpload } = await import("@/features/settings/client/upload-gate");
    expect(canUpload(30 * 1024 * 1024, 20)).toBe(false);
    expect(canUpload(10 * 1024 * 1024, 20)).toBe(true);
  });
});
