import userData from "../../fixtures/users.json";

describe("loginByApi", () => {
  it("establishes the httpOnly session cookies used by the app", () => {
    cy.visit("/login");

    cy.loginByApi(userData.email.valid, userData.password.valid)
      .its("email")
      .should("eq", userData.email.valid);

    cy.getCookie("access_token").should("have.property", "httpOnly", true);
    cy.getCookie("refresh_token").should("have.property", "httpOnly", true);
  });
});
