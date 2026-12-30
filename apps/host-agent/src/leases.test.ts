import { describe, expect, it } from "bun:test";
import { LeaseStore } from "./leases.js";

describe("LeaseStore", () => {
  it("blocks a second owner until force", () => {
    const store = new LeaseStore(30_000);
    const first = store.acquire("phone", "alice", "human");
    expect(() => store.acquire("phone", "bob", "mcp")).toThrow(
      /controlled by alice/,
    );
    const taken = store.acquire("phone", "bob", "mcp", true);
    expect(taken.owner).toBe("bob");
    expect(() => store.require("phone", first.token)).toThrow();
  });
});
