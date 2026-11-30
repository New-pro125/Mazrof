import userData from "../../fixtures/users.json";

describe("Home Page", () => {
  beforeEach(() => {
    cy.viewport(1280, 720);
    cy.loginByApi(userData.email.valid, userData.password.valid);
    cy.seedDirectChat();
    cy.visit("/");
  });

  context("Side Bar", () => {
    it("shows the sidebar and opens personal settings", () => {
      cy.getBySel("sidebar").should("be.visible");
      cy.getBySel("sidebar-logoPicture").should("be.visible");
      cy.getBySel("sidebar-logoName").should("be.visible");
      cy.getBySel("sidebar-searchbar").should("be.visible");
      cy.getBySel("sidebar-menuButton").should("be.visible").click();
      cy.getBySel("sidebar-settings").should("exist").click({ force: true });
      cy.get('section[aria-label="Devices"]').should("be.visible");
    });
  });

  context("New Chat Button", () => {
    it("reveals the creation menu on sidebar hover", () => {
      cy.getBySel("newChatButton").should("not.be.visible");
      cy.getBySel("sidebar").trigger("mouseover");
      cy.getBySel("newChatButton").should("exist").click({ force: true });
      cy.getBySel("newChatButton-channel").should("exist");
      cy.getBySel("newChatButton-group").should("exist");
      cy.getBySel("newChatButton-message").should("exist");
    });
  });

  context("Chat List", () => {
    it("renders the seeded chat row and its details", () => {
      cy.getBySel("chatList-chat")
        .first()
        .should("be.visible")
        .within(() => {
          cy.getBySel("chatList-chat-avatar").should("be.visible");
          cy.getBySel("chatList-chat-name").should("contain.text", "Cypress Peer");
          cy.getBySel("chatList-chat-lastMessage").should("exist");
          cy.getBySel("chatList-chat-lastSeen").should("exist");
          cy.getBySel("chatList-chat-lastMessageStatus").should("exist");
        });
    });

    context("Validate chat layout", () => {
      beforeEach(() => {
        cy.getBySel("chatList-chat").first().should("be.visible").click();
      });

      it("shows the current chat controls", () => {
        cy.getBySel("chatList-chatRoom-name").should("exist");
        cy.getBySel("chatList-chatRoom-inputMessage").should("exist");
        cy.getBySel("chatList-chatRoom-attachFile").should("exist");
        cy.getBySel("chatList-chatRoom-emojiButton").should("exist");
        cy.getBySel("chatList-chatRoom-videoCallIcon").should("exist");
        cy.getBySel("chatList-chatRoom-voiceCallIcon").should("exist");
      });

      it("updates the message input and reveals the send control", () => {
        cy.getBySel("chatList-chatRoom-inputMessage")
          .should("exist")
          .type("This is a message", { force: true });
        cy.getBySel("chatList-chatRoom-inputMessage").should("have.value", "This is a message");
        cy.get("[data-testid=sendMsIcon]").should("exist");
      });
    });
  });
});
