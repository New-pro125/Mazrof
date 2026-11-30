import userData from "../../fixtures/users.json";
import storiesData from "../../fixtures/stories.json";

describe("Stories", () => {
  beforeEach(() => {
    cy.loginByApi(userData.email.valid, userData.password.valid);
    cy.visit("/");
    cy.getBySel("sidebar-menuButton").should("be.visible").click();
    cy.getBySel("sidebar-stories").should("exist").click({ force: true });
    cy.location("pathname").should("eq", "/stories");
  });

  it("shows the empty state when there are no stories", () => {
    cy.intercept("GET", "**/api/stories", {
      statusCode: 200,
      body: { status: "success", data: { allFriendsStories: [] } },
    }).as("getStories");

    cy.get('[data-test="story-view"]').click();
    cy.wait("@getStories");
    cy.get('[data-test="story-noStories"]')
      .should("be.visible")
      .and("contain.text", "No stories to display.");
  });

  it("creates stories through stubs and displays them", () => {
    let createdStories = 0;

    cy.intercept("POST", "**/api/stories", (req) => {
      createdStories += 1;
      req.reply({
        statusCode: 201,
        body: { status: "success", data: { story: { id: createdStories } } },
      });
    }).as("createStory");

    cy.intercept("GET", "**/api/stories", (req) => {
      if (createdStories < 2) {
        req.reply({
          statusCode: 200,
          body: { status: "success", data: { allFriendsStories: [] } },
        });
        return;
      }

      req.reply({
        statusCode: 200,
        body: {
          status: "success",
          data: {
            allFriendsStories: [
              {
                username: "Cypress Peer",
                photo: null,
                stories: [
                  {
                    content: storiesData.first.text,
                    mediaType: "photo",
                    color: storiesData.first.color,
                    StoryMedia: "",
                  },
                  {
                    content: storiesData.second.text,
                    mediaType: "photo",
                    color: storiesData.second.color,
                    StoryMedia: "",
                  },
                ],
              },
            ],
          },
        },
      });
    }).as("getStories");

    cy.get('[data-test="story-create"]').click();
    cy.contains("button", "Upload Media").click();
    cy.location("pathname").should("eq", "/stories/create/write");
    cy.get('[data-test="story-text"]').type(storiesData.first.text);
    cy.get('button[data-test="story-color"][data-color="green"]').click();
    cy.get('[data-test="story-submit"]').click();
    cy.wait("@createStory");
    cy.get('[data-test="story-create"]').should("be.visible");

    cy.get('[data-test="story-create"]').click();
    cy.contains("button", "Upload Media").click();
    cy.get('[data-test="story-text"]').type(storiesData.second.text);
    cy.get('button[data-test="story-color"][data-color="yellow"]').click();
    cy.get('[data-test="story-submit"]').click();
    cy.wait("@createStory");

    cy.get("@createStory.all").should("have.length", 2);

    cy.get('[data-test="story-view"]').click();
    cy.wait("@getStories");
    cy.get('[data-test="story-noStories"]').should("not.exist");
    cy.get('[data-test="story-text"]').should("contain.text", storiesData.first.text);
    cy.get('button[aria-label="Next"]').click({ force: true });
    cy.get('[data-test="story-text"]').should("contain.text", storiesData.second.text);
    cy.get('[data-test="story-backHomeButton"]').click();
    cy.get('[data-test="story-view"]').should("be.visible");
  });
});
