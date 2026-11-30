import { describe, expect, it } from "vitest";
// The relay script is plain JavaScript shipped inside the Claude skill; its parser is exported for testing.
import { parseArgs } from "../../skill/scripts/relay.mjs";

describe("relay.mjs argument parsing", () => {
  it("collects repeated options and handles --no- flags, = syntax and positionals", () => {
    const parsed = parseArgs([
      "ask",
      "--thread",
      "3",
      "--question",
      "Which one?",
      "--option",
      "A",
      "--option",
      "B, with comma",
      "--no-text",
      "--wait=forever",
      "--quiet",
    ]);
    const flags: Record<string, unknown> = parsed.flags;
    expect(parsed._).toEqual(["ask"]);
    expect(flags.thread).toBe("3");
    expect(flags.question).toBe("Which one?");
    expect(flags.option).toEqual(["A", "B, with comma"]);
    expect(flags.text).toBe(false);
    expect(flags.wait).toBe("forever");
    expect(flags.quiet).toBe(true);
  });

  it("camel-cases multi-word flags", () => {
    expect(parseArgs(["ask", "--expires-in", "60", "--no-ack"]).flags).toEqual({ expiresIn: "60", ack: false });
  });
});
