import assert from "node:assert/strict";
import { describe, it } from "node:test";
import { chooseAgentOutboundDidId, chooseRequestedOutboundDidId } from "./outbound-utils";

describe("outbound caller ID selection", () => {
  it("an agent with one assignment gets that DID selected", () => {
    assert.equal(chooseAgentOutboundDidId(["did-agent"], "did-other", "did-default"), "did-agent");
  });

  it("an agent with no assignments leaves caller ID selection to the server default", () => {
    assert.equal(chooseAgentOutboundDidId([], "", "did-default"), null);
  });

  it("an unassigned requested DID is rejected for an agent", () => {
    assert.equal(chooseRequestedOutboundDidId("did-other", ["did-agent"], false), null);
  });

  it("an assigned DID is allowed for its agent", () => {
    assert.equal(chooseRequestedOutboundDidId("did-agent", ["did-agent"], false), "did-agent");
  });

  it("admins can request any existing DID", () => {
    assert.equal(chooseRequestedOutboundDidId("did-other", [], true), "did-other");
  });
});