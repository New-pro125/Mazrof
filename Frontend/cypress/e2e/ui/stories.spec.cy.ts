import storiesData from "../../fixtures/stories.json";

type Story = {
  id: string;
  userId: string;
  caption: string | null;
  mediaKey: string | null;
  createdAt: string;
  expiresAt: string;
};

type StoryOwner = {
  id: string;
  username: string;
  displayName: string | null;
  avatarUrl: string | null;
};

type StoryFeedGroup = {
  owner: StoryOwner;
  stories: Story[];
};

type ResolvedStoryMedia = {
  objectKey: string;
  downloadUrl: string;
  contentType: string;
  expiresAt: string;
};

type StubOptions = {
  viewerId: string;
  groups: StoryFeedGroup[];
  myStories: Story[];
};

const email = "task9-cypress@example.com";
const password = "Task9Cypress@12345";
const expiresAt = new Date(Date.now() + 60 * 60 * 1000).toISOString();

/** Keep fixture timestamps inside the viewer's one-day window so expiry timers stay realistic. */
function freshStory<T extends Story>(story: T): T {
  return { ...story, expiresAt };
}

/**
 * Stories data is fetched by server-side `backendFetch`, which browser-level
 * intercepts cannot see. Stub the Next server-action responses instead: the
 * same JSON contracts are asserted through the rendered UI.
 */
function flight<T>(data: T): string {
  return `0:["$@1",["development",null]]\n1:${JSON.stringify({ ok: true, data })}\n`;
}

function stubStoryActions({ viewerId, groups, myStories }: StubOptions) {
  let feedActionId: string | null = null;
  let mineActionId: string | null = null;
  let created = 0;

  return cy
    .intercept("POST", /\/stories(?:\/.*)?$/, (req) => {
      const body = typeof req.body === "string" ? req.body : String(req.body ?? "[]");
      const actionId = String(req.headers["next-action"] ?? "");

      if (body === "[]") {
        if (!feedActionId) {
          feedActionId = actionId;
        } else if (!mineActionId && actionId !== feedActionId) {
          mineActionId = actionId;
        }
        req.reply({
          statusCode: 200,
          headers: { "content-type": "text/x-component" },
          body: flight(actionId === feedActionId ? groups : myStories),
        });
        return;
      }

      if (body.includes('"objectKey"')) {
        req.reply({
          statusCode: 200,
          headers: { "content-type": "text/x-component" },
          body: flight({ ...(storiesData.resolvedMedia as ResolvedStoryMedia), expiresAt }),
        });
        return;
      }

      if (body.includes('"caption"')) {
        created += 1;
        const caption = /"caption":"([^"]*)"/.exec(body)?.[1] ?? storiesData.createdStory.caption;
        const story: Story = {
          id: `${storiesData.createdStory.id}-${created}`,
          userId: viewerId,
          caption,
          mediaKey: null,
          createdAt: "2026-12-01T00:15:00.000Z",
          expiresAt,
        };
        myStories.push(story);
        req.reply({
          statusCode: 200,
          headers: { "content-type": "text/x-component" },
          body: flight(story),
        });
        return;
      }

      const id = /"id":"([^"]+)"/.exec(body)?.[1];
      if (id) {
        const index = myStories.findIndex((candidate) => candidate.id === id);
        if (index !== -1) myStories.splice(index, 1);
      }
      req.reply({
        statusCode: 200,
        headers: { "content-type": "text/x-component" },
        body: flight(null),
      });
    })
    .as("storyActions");
}

function groupsForViewer(viewerId: string): StoryFeedGroup[] {
  const own: Story = freshStory({ ...storiesData.ownStory, userId: viewerId });
  return [
    {
      owner: {
        id: viewerId,
        username: "cypress-story-tester",
        displayName: storiesData.viewerDisplayName,
        avatarUrl: null,
      },
      stories: [own],
    },
    {
      owner: storiesData.peer as StoryOwner,
      stories: (storiesData.peerStories as Story[]).map(freshStory),
    },
  ];
}

describe("Stories", () => {
  let viewerId = "";

  beforeEach(() => {
    cy.request({
      method: "POST",
      url: "http://localhost:4000/api/auth/register",
      body: {
        email,
        displayName: storiesData.viewerDisplayName,
        password,
      },
      failOnStatusCode: false,
    });
    cy.loginByApi(email, password).then((user) => {
      viewerId = user.id;
    });
  });

  it("shows the empty feed and the create CTA when nobody has stories", () => {
    stubStoryActions({ viewerId, groups: [], myStories: [] });

    cy.visit("/stories");

    cy.getBySel("story-empty").should("contain.text", "No stories to watch yet");
    cy.getBySel("story-create").should("be.visible").and("contain.text", "Create story");
    cy.getBySel("story-ring").should("not.exist");
    cy.getBySel("story-manage").should("not.exist");
  });

  it("filters the viewer's own group and plays a peer's text and media stories", () => {
    const myStories: Story[] = [freshStory({ ...storiesData.ownStory, userId: viewerId })];
    stubStoryActions({ viewerId, groups: groupsForViewer(viewerId), myStories });

    cy.visit("/stories");

    cy.getBySel("story-ring")
      .should("have.length", 1)
      .and("contain.text", storiesData.peer.displayName);
    cy.getBySel("story-feed").should("not.contain.text", storiesData.viewerDisplayName);
    cy.getBySel("story-view").should("be.visible");
    cy.getBySel("story-manage").should("be.visible");

    cy.getBySel("story-ring").click();
    cy.location("pathname").should("eq", "/stories/view");
    cy.getBySel("story-viewer").should("contain.text", storiesData.peer.displayName);
    cy.getBySel("story-text").should("contain.text", storiesData.peerStories[0].caption);
    cy.getBySel("story-progress").should("exist");

    cy.getBySel("story-next").click();
    cy.getBySel("story-image").should("have.attr", "src", storiesData.resolvedMedia.downloadUrl);
    cy.getBySel("story-viewer").should("contain.text", storiesData.peerStories[1].caption);

    cy.getBySel("story-previous").click();
    cy.getBySel("story-text").should("contain.text", storiesData.peerStories[0].caption);

    cy.getBySel("story-close").click();
    cy.location("pathname").should("eq", "/stories");
  });

  it("creates a text story and removes it from the manage list", () => {
    const myStories: Story[] = [];
    stubStoryActions({ viewerId, groups: [], myStories });

    cy.visit("/stories");
    cy.getBySel("story-create").click();
    cy.location("pathname").should("eq", "/stories/create");

    cy.getBySel("story-caption").type(storiesData.createdStory.caption);
    cy.getBySel("story-submit").click();
    cy.location("pathname").should("eq", "/stories");

    cy.getBySel("story-view").should("be.visible");
    cy.getBySel("story-create").should("contain.text", "Add to story");
    cy.getBySel("story-manage").click();
    cy.getBySel("my-story-item")
      .should("have.length", 1)
      .and("contain.text", storiesData.createdStory.caption);

    cy.getBySel("story-delete").click();
    cy.getBySel("story-delete-confirm").click();
    cy.getBySel("my-stories-list").should("contain.text", "No active stories right now.");
    cy.getBySel("my-story-item").should("not.exist");
  });
});
