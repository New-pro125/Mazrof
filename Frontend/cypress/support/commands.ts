/// <reference types="cypress" />

import userData from "../fixtures/users.json";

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

const BACKEND_API_BASE_URL = "http://localhost:4000/api";
const BACKEND_LOGIN_URL = `${BACKEND_API_BASE_URL}/auth/login`;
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

Cypress.Commands.add("setRangeValue", (selector: string, value: number) => {
  cy.get(selector).then(($input) => {
    const input = $input[0] as HTMLInputElement;
    const proto = input.ownerDocument.defaultView?.HTMLInputElement.prototype;
    const setter = proto
      ? Object.getOwnPropertyDescriptor(proto, "value")?.set
      : Object.getOwnPropertyDescriptor(HTMLInputElement.prototype, "value")?.set;
    if (!setter) throw new Error("HTMLInputElement value setter is unavailable");
    const lastValue = input.value;
    setter.call(input, String(value));
    const tracker = (input as unknown as { _valueTracker?: { setValue: (v: string) => void } })
      ._valueTracker;
    if (tracker) tracker.setValue(lastValue);
    input.dispatchEvent(new Event("input", { bubbles: true }));
    input.dispatchEvent(new Event("change", { bubbles: true }));
  });
});

Cypress.Commands.add("seedDirectChat", (message = "Cypress seeded message") => {
  const peer = userData.peer;
  const loginPeer = () =>
    cy.request({
      method: "POST",
      url: BACKEND_LOGIN_URL,
      body: { email: peer.email, password: peer.password },
      failOnStatusCode: false,
    });

  return loginPeer()
    .then((response) => {
      if (response.status === 200) return cy.wrap(response);
      return cy
        .request({
          method: "POST",
          url: `${BACKEND_API_BASE_URL}/auth/register`,
          body: { email: peer.email, displayName: "Cypress Peer", password: peer.password },
          failOnStatusCode: false,
        })
        .then(() => loginPeer());
    })
    .then((response) => {
      expect(response.status, "peer login").to.equal(200);
      const peerId = (response.body as { data: { user: Cypress.AuthenticatedUser } }).data.user.id;

      return cy.getCookie("access_token", { domain: SESSION_COOKIE_DOMAIN }).then((cookie) => {
        expect(cookie, "primary access token cookie").to.not.be.null;
        const headers = { Authorization: `Bearer ${cookie?.value}` };

        return cy
          .request({
            method: "POST",
            url: `${BACKEND_API_BASE_URL}/chats/`,
            headers,
            body: { participantId: peerId },
          })
          .then((chatResponse) => {
            const chat = (chatResponse.body as { data: { id: string } }).data;
            return cy
              .request({
                method: "POST",
                url: `${BACKEND_API_BASE_URL}/chats/${chat.id}/messages`,
                headers,
                body: { body: message },
              })
              .then(() => cy.wrap<unknown>(chat));
          });
      });
    });
});
