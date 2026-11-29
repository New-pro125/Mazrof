import userData from "../../fixtures/users.json";

describe("Personal Settings", () => {
  beforeEach(() => {
    cy.loginByApi(userData.email.valid, userData.password.valid);
    cy.visit("/");
    cy.getBySel("sidebar-menuButton").click();
    cy.getBySel("sidebar-settings").click();
  });

  it("saves the display name through the profile form", () => {
    const displayName = "Settings Integration Name";

    cy.get("#profile-displayName").clear().type(displayName);
    cy.get("#profile-displayName")
      .closest("form")
      .within(() => {
        cy.get('button[type="submit"]').click();
        cy.get('[role="status"]').should("have.text", "Saved.");
      });

    cy.reload();
    cy.get("#profile-displayName").should("have.value", displayName);
  });

  it("offers only everyone and nobody as privacy options", () => {
    cy.get('[role="radio"][value]').then(($radios) => {
      const values = Array.from($radios, (radio) => radio.getAttribute("value"));
      expect([...new Set(values)].sort()).to.deep.equal(["everyone", "nobody"]);
    });
    cy.get('[role="radio"][value="contacts"]').should("not.exist");
  });

  it("persists both storage limits through the preferences form", () => {
    const autoDownloadSizeLimit = 80;
    const maxLimitFileSize = 120;

    cy.get("#auto-download-size-limit").invoke("val", autoDownloadSizeLimit);
    cy.get("#max-limit-file-size").invoke("val", maxLimitFileSize);
    cy.get("#max-limit-file-size")
      .closest("form")
      .within(() => {
        cy.get('button[type="submit"]').click();
        cy.get('[role="status"]').should("have.text", "Saved.");
      });

    cy.reload();
    cy.get("#auto-download-size-limit").should("have.value", String(autoDownloadSizeLimit));
    cy.get("#max-limit-file-size").should("have.value", String(maxLimitFileSize));
  });

  it("shows verification and redirects after a mocked 204", () => {
    const newEmail = `settings-${Date.now()}@example.com`;

    cy.get("#email-change-email").clear().type(newEmail);
    cy.contains("button", "Send code").click();
    cy.contains(`Code sent to ${newEmail}`).should("be.visible");

    // Registered after the real send so only the verify action is mocked. A 204
    // with x-action-redirect is treated by Next as a full-page redirect.
    cy.intercept(
      { method: "POST", url: "**", headers: { "next-action": /.+/ } },
      {
        statusCode: 204,
        headers: { "x-action-redirect": "/login?emailChanged=1" },
      },
    ).as("verifyEmailChange");

    cy.get("#email-change-code").type("123456");
    cy.contains("button", "Verify code").click();
    cy.wait("@verifyEmailChange");
    cy.location("pathname").should("eq", "/login");
    cy.location("search").should("eq", "?emailChanged=1");
  });
});
