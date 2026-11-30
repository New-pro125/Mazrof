import { getStories, sendStory } from "@/services/Stories/Stories";
import apiHandler from "@/shared/client/http";

jest.mock("@/shared/client/http", () => ({
  __esModule: true,
  default: jest.fn().mockResolvedValue({}),
}));

describe("Stories service", () => {
  beforeEach(() => {
    jest.clearAllMocks();
  });

  it("requests stories from the current backend route", async () => {
    await getStories();

    expect(apiHandler).toHaveBeenCalledWith(
      expect.objectContaining({
        endpoint: "http://localhost:4000/api/stories",
        method: "GET",
      }),
    );
  });

  it("posts stories to the current backend route", async () => {
    await sendStory({ content: "hello", mediaType: "photo", color: "green" });

    expect(apiHandler).toHaveBeenCalledWith(
      expect.objectContaining({
        endpoint: "http://localhost:4000/api/stories",
        method: "POST",
      }),
    );
  });
});
