import { render, screen } from "@testing-library/react";

import { ContactsList } from "@/features/contacts";

describe("ContactsList deferred state", () => {
  it("renders a safe empty state", () => {
    render(<ContactsList />);
    expect(screen.getByText("No contacts found.")).toBeInTheDocument();
  });
});
