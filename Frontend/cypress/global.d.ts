/// <reference types="cypress" />

declare namespace Cypress {
  interface UserSignUp {
    name: string;
    password: string;
    repeatPassword: string;
    email: string;
    phone: string;
    username: string;
  }

  interface AuthenticatedUser {
    id: string;
    email: string;
  }

  interface Chainable {
    getBySel(
      dataTestAttribute: string,
      args?: Partial<Cypress.Loggable & Cypress.Timeoutable>,
    ): Chainable<JQuery<HTMLElement>>;

    signup(user: UserSignUp): void;

    errorAssertions(errorFields: string[], rootError?: boolean): void;

    loginByApi(email: string, password: string): Chainable<AuthenticatedUser>;

    seedDirectChat(message?: string): Chainable<unknown>;

    setRangeValue(selector: string, value: number): Chainable<void>;
  }
}
