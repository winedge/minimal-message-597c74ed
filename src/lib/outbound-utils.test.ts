import { describe, expect, test } from "bun:test";
import { chooseAgentOutboundDidId, chooseRequestedOutboundDidId } from "./outbound-utils";

describe("outbound caller ID selection", () => {
  test("an agent with one assignment gets that DID selected", () => {
    expect(chooseAgentOutboundDidId(["did-agent"], "did-other", "did-default")).toBe("did-agent");
  });

  test("an agent with no assignments leaves caller ID selection to the server default", () => {
    expect(chooseAgentOutboundDidId([], "", "did-default")).toBeNull();
  });

  test("an unassigned requested DID is rejected for an agent", () => {
    expect(chooseRequestedOutboundDidId("did-other", ["did-agent"], false)).toBeNull();
  });

  test("an assigned DID is allowed for its agent", () => {
    expect(chooseRequestedOutboundDidId("did-agent", ["did-agent"], false)).toBe("did-agent");
  });

  test("admins can request any existing DID", () => {
    expect(chooseRequestedOutboundDidId("did-other", [], true)).toBe("did-other");
  });
});