import { canUpload as publicCanUpload } from "@/features/settings";
import { canUpload } from "@/features/settings/client/upload-gate";

describe("upload gate", () => {
  it("exports the same upload gate from the public barrel", () => {
    expect(publicCanUpload).toBe(canUpload);
  });
});
