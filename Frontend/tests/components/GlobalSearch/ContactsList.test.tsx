import { render, screen } from "@testing-library/react";

import ContactsList from "@/components/GlobalSearch/ContactsList";

describe("GlobalSearch ContactsList deferred state", () => {
  it("renders a safe empty state", () => {
    render(
      <ContactsList
        groupedContacts={{ users: [], groups: [], channels: [] }}
        setShowGlobalSearch={jest.fn()}
        showGlobalSearch={true}
      />,
    );
    expect(screen.getByText("No contacts found.")).toBeInTheDocument();
  });
});
