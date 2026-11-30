/// <reference types="cypress" />

Cypress.Commands.add("getBySel", (selector, ...args) => {
  cy.get(`[data-test=${selector}]`, ...args);
});

Cypress.Commands.add("signup", (userData) => {
  const fill = (selector: string, value: string) => {
    cy.get(selector).clear();
    if (value) cy.get(selector).type(value);
  };

  fill("[data-test=signup-name]", userData.name);
  fill("[data-test=signup-email]", userData.email);
  fill("[data-test=signup-username]", userData.username);
  fill("[data-test=signup-password]", userData.password);
  fill("[data-test=signup-repeatPassword]", userData.repeatPassword);
  fill("[data-testid=PhoneNumber]", userData.phone);
  cy.get("[data-testid=submit]").click();
});

Cypress.Commands.add("errorAssertions", (errorFields, rootError = false) => {
  const allFields = ["email", "password", "repeatPassword", "phone", "username", "name"];

  const noErrorFields = allFields.filter((field) => {
    return !errorFields.includes(field);
  });

  for (const field of errorFields) {
    cy.getBySel(`signup-${field}-error`).should("exist");
  }
  for (const field of noErrorFields) {
    cy.getBySel(`signup-${field}-error`, { timeout: 200 }).should("not.exist");
  }
  if (rootError) {
    cy.getBySel("signup-root-error").should("be.visible");
  } else {
    cy.getBySel("signup-root-error", { timeout: 200 }).should("not.exist");
  }
});

const BACKEND_LOGIN_URL = "http://localhost:4000/api/auth/login";
const SESSION_COOKIE_DOMAIN = "localhost";

Cypress.Commands.add("loginByApi", (email, password) => {
  return cy
    .request({
      method: "POST",
      url: BACKEND_LOGIN_URL,
      body: {
        email,
        password,
      },
    })
    .then((response) => {
      expect(response.status).to.equal(200);
      expect(response.body.success).to.equal(true);

      const { user, tokens } = response.body.data as {
        user: Cypress.AuthenticatedUser;
        tokens: { accessToken: string; refreshToken: string };
      };

      cy.setCookie("access_token", tokens.accessToken, {
        domain: SESSION_COOKIE_DOMAIN,
        httpOnly: true,
        path: "/",
        sameSite: "lax",
      });
      cy.setCookie("refresh_token", tokens.refreshToken, {
        domain: SESSION_COOKIE_DOMAIN,
        httpOnly: true,
        path: "/",
        sameSite: "lax",
      });

      return cy.wrap(user);
    });
});
