import { render, screen } from "@testing-library/react";

import { GlobalSearchContactsList } from "@/features/global-search";

describe("GlobalSearch ContactsList deferred state", () => {
  it("renders a safe empty state", () => {
    render(
      <GlobalSearchContactsList
        groupedContacts={{ users: [], groups: [], channels: [] }}
        setShowGlobalSearch={jest.fn()}
        showGlobalSearch={true}
      />,
    );
    expect(screen.getByText("No contacts found.")).toBeInTheDocument();
  });
});
