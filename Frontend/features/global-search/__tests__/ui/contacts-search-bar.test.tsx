import { fireEvent, render, screen, waitFor } from "@testing-library/react";

import { GlobalSearchContactsSearchBar } from "@/features/global-search";

describe("ContactsSearchBar deferred state", () => {
  it("renders the search controls", () => {
    render(
      <GlobalSearchContactsSearchBar
        showGlobalSearch={false}
        setShowGlobalSearch={jest.fn()}
        onSearch={jest.fn()}
      />,
    );
    expect(screen.getByPlaceholderText("Search Contacts")).toBeInTheDocument();
    expect(screen.getByRole("button", { name: /🔍/ })).toBeInTheDocument();
  });

  it("returns empty results for any non-empty query", async () => {
    const onSearch = jest.fn();
    render(
      <GlobalSearchContactsSearchBar
        showGlobalSearch={false}
        setShowGlobalSearch={jest.fn()}
        onSearch={onSearch}
      />,
    );

    fireEvent.change(screen.getByPlaceholderText("Search Contacts"), {
      target: { value: "Alice" },
    });
    fireEvent.click(screen.getByRole("button", { name: /🔍/ }));

    await waitFor(() => {
      expect(onSearch).toHaveBeenCalledWith({ users: [], groups: [], channels: [] });
    });
  });

  it("keeps the search button disabled for an empty query", () => {
    render(
      <GlobalSearchContactsSearchBar
        showGlobalSearch={false}
        setShowGlobalSearch={jest.fn()}
        onSearch={jest.fn()}
      />,
    );
    expect(screen.getByRole("button", { name: /🔍/ })).toBeDisabled();
  });
});
