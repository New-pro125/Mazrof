import userData from "../../fixtures/users.json";

describe("User Authentication", function () {
  beforeEach(function () {
    cy.visit("/");
    const user = {
      email: userData.email.valid,
      password: userData.password.valid,
      repeatPassword: userData.password.valid,
      phone: userData.phone.valid.e164,
      username: userData.username.valid,
      name: userData.name.valid.english,
    };
    cy.wrap(user).as("user");
  });

  context("Sign Up Scenarios", function () {
    beforeEach(function () {
      cy.visit("/signup");
    });

    context("Name scenarios", function () {
      it("Validate sign up with English Name", function () {
        const user = this.user;
        cy.signup(user);

        cy.errorAssertions([]);
      });

      it("Reject sign up with Arabic Name", function () {
        const user = { ...this.user, name: userData.name.invalid.arabic };
        cy.signup(user);

        cy.errorAssertions(["name"]);
      });

      it("Reject sign up with Short English Name", function () {
        const user = { ...this.user, name: userData.name.invalid.short.english };
        cy.signup(user);

        cy.errorAssertions(["name"]);
      });

      it("Reject sign up with Short Arabic Name", function () {
        const user = { ...this.user, name: userData.name.invalid.short.arabic };
        cy.signup(user);

        cy.errorAssertions(["name"]);
      });
    });
    context("Invalid scenarios", function () {
      context("Empty fields scenarios", function () {
        it("should show error 'Name is required'", function () {
          const user = { ...this.user, name: "" };
          cy.signup(user);
          cy.errorAssertions(["name"]);
        });
        it("should show error 'Email is required'", function () {
          const user = { ...this.user, email: "" };
          cy.signup(user);
          cy.errorAssertions(["email"]);
        });
        it("should show error 'Phone number is required'", function () {
          const user = { ...this.user, phone: "" };
          cy.signup(user);
          cy.errorAssertions(["phone"]);
        });
        it("should show error 'Password is required'", function () {
          const user = { ...this.user, password: "" };
          cy.signup(user);
          cy.errorAssertions(["password"]);
        });
        it("should show error 'Repeat-Password is required'", function () {
          const user = { ...this.user, repeatPassword: "" };
          cy.signup(user);
          cy.errorAssertions(["repeatPassword"]);
        });
      });

      context("Invalid name input scenarios", function () {
        // it("should show error for typing number in name field", function () {
        //     const user = { ...this.user, name: userInfo.invalidNames.withNumber };
        //     cy.signup(user);
        //     // cy.wait("@signup").its("response.statusCode").should("eq", 201);
        //     cy.location("pathname").should("equal", "/signup");
        // });
        it("should show error for typing special character in name field", function () {
          const user = {
            ...this.user,
            name: userData.name.invalid.withSpecialChar,
          };
          cy.signup(user);
          cy.errorAssertions(["name"]);
        });
      });

      context("Invalid password scenarios", function () {
        it("should show error for password != repeatPassword", function () {
          const user = {
            ...this.user,
            password: userData.password.invalid.mismatch,
          };
          cy.signup(user);
          cy.errorAssertions(["repeatPassword"]);
        });
        it("should show error 'Password must be at least 8 characters'", function () {
          const user = {
            ...this.user,
            password: userData.password.invalid.lessThan8,
          };
          cy.signup(user);
          cy.errorAssertions(["password"]);
        });
        it("should show error 'Password must have capital letters'", function () {
          const user = {
            ...this.user,
            password: userData.password.invalid.missCapitalLetter,
          };
          cy.signup(user);
          cy.errorAssertions(["password"]);
        });
        it("should show error 'Password must have small letters'", function () {
          const user = {
            ...this.user,
            password: userData.password.invalid.missSmallLetter,
          };
          cy.signup(user);
          cy.errorAssertions(["password"]);
        });
        it("should show error 'Password must have numbers'", function () {
          const user = {
            ...this.user,
            password: userData.password.invalid.missNumber,
          };
          cy.signup(user);
          cy.errorAssertions(["password"]);
        });
        it("should show error 'Password must have special characters'", function () {
          const user = {
            ...this.user,
            password: userData.password.invalid.missSpecialChar,
          };
          cy.signup(user);
          cy.errorAssertions(["password"]);
        });
      });

      // context("Invalid phone input scenarios", function () {
      //     it("should ignore spaces in phone number with spaces", function () {
      //         const user = { ...this.user, phone: userData.phone.invalid.containsSpace };
      //         cy.signup(user);
      //         cy.errorAssertions([]);
      //     });
      //     it("should ignore letters in phone number", function () {
      //         const user = { ...this.user, phone: userData.phone.invalid.containsLetter };
      //         cy.signup(user);
      //         cy.errorAssertions([]);
      //     });
      //     it("should ignore special characters in phone number", function () {
      //         const user = {
      //             ...this.user,
      //             phone: userData.phone.invalid.containsSpecialChar,
      //         };
      //         cy.signup(user);
      //         cy.errorAssertions([]);
      //     });
      //     it("should return error 'Long number'", function () {
      //         const user = {
      //             ...this.user,
      //             phone: userData.phone.invalid.long,
      //         };
      //         cy.signup(user);
      //         cy.errorAssertions(["phone"]);
      //     });
      //     it("should return error 'Short number'", function () {
      //         const user = {
      //             ...this.user,
      //             phone: userData.phone.invalid.short,
      //         };
      //         cy.signup(user);
      //         cy.errorAssertions(["phone"]);
      //     });
      //     it("should return error 'Phone already exists'", function () {
      //         const user = {
      //             ...this.user,
      //             phone: userData.phone.duplicated,
      //         };
      //         cy.signup(user);
      //         cy.errorAssertions(["phone"]);
      //     });
      // });

      context("Wrong Format email scenarios", function () {
        it("should prevent signup with incorrect email 'without @'", function () {
          const user = {
            ...this.user,
            email: userData.email.invalid["without@"],
          };
          cy.signup(user);

          // cy.wait("@signup").its("response.statusCode").should("eq", 200);
          cy.errorAssertions(["email"]);
        });
        it("should prevent signup with incorrect email 'without .com'", function () {
          const user = {
            ...this.user,
            email: userData.email.invalid["without."],
          };
          cy.signup(user);
          cy.errorAssertions(["email"]);
        });
        // * It's preferable to show suggestion message which is "do you mean validEmail@gmail.com"
        it("should prevent signup with incorrect email 'with gamil'", function () {
          const user = {
            ...this.user,
            email: userData.email.invalid.withGamil,
          };
          cy.signup(user);
          cy.errorAssertions(["email"]);
        });

        it("should prevent signup with incorrect email 'email already exists'", function () {
          const user = {
            ...this.user,
            email: userData.email.duplicated,
          };
          cy.signup(user);
          cy.errorAssertions([], true);
        });
      });

      context("Invalid username scenarios", function () {
        it("should show error 'username must has small letter only'", function () {
          const user = {
            ...this.user,
            username: userData.username.invalid.containsCapitalLetter,
          };
          cy.signup(user);
          cy.errorAssertions(["username"]);
        });
        it("should show error 'username must has small letter only'", function () {
          const user = {
            ...this.user,
            username: userData.username.invalid.containsSpace,
          };
          cy.signup(user);
          cy.errorAssertions(["username"]);
        });
        it("should show error 'username must has small letter only'", function () {
          const user = {
            ...this.user,
            username: userData.username.invalid.startsWithNumber,
          };
          cy.signup(user);
          cy.errorAssertions(["username"]);
        });
        it("should show error 'username must has small letter only'", function () {
          const user = {
            ...this.user,
            username: userData.username.invalid.startsWithSpecialChar,
          };
          cy.signup(user);
          cy.errorAssertions(["username"]);
        });
        it("should show error 'username already exists'", function () {
          const user = {
            ...this.user,
            username: userData.username.duplicated,
          };
          cy.signup(user);
          cy.errorAssertions([], true);
        });
      });
    });

    context("OAuth entry points", function () {
      it("links Google sign up to the configured backend route", function () {
        cy.getBySel("google-button")
          .find("a")
          .should("have.attr", "href", "http://localhost:4000/api/auth/oauth/google");
      });

      it("links GitHub sign up to the configured backend route", function () {
        cy.getBySel("github-button")
          .find("a")
          .should("have.attr", "href", "http://localhost:4000/api/auth/oauth/github");
      });
    });
  });
});
