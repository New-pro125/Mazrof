describe("publicConfig", () => {
  const original = process.env.NEXT_PUBLIC_API_BASE_URL;
  afterEach(() => {
    process.env.NEXT_PUBLIC_API_BASE_URL = original;
    jest.resetModules();
  });

  it("reads and validates the public API base URL", () => {
    process.env.NEXT_PUBLIC_API_BASE_URL = "http://example.test:4000";
    jest.isolateModules(() => {
      const { publicConfig } = require("@/shared/config/env");
      expect(publicConfig.apiBaseUrl).toBe("http://example.test:4000");
    });
  });

  it("defaults to the local backend", () => {
    delete process.env.NEXT_PUBLIC_API_BASE_URL;
    jest.isolateModules(() => {
      const { publicConfig } = require("@/shared/config/env");
      expect(publicConfig.apiBaseUrl).toBe("http://localhost:4000");
    });
  });
});
