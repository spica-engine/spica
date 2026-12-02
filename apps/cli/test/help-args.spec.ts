import {joinHelpCommandWords} from "../src/help-args";

describe("joinHelpCommandWords", () => {
  it("joins the words after help into a single command name", () => {
    expect(joinHelpCommandWords(["help", "project", "start"])).toEqual(["help", "project start"]);
  });

  it("keeps trailing flags as separate arguments", () => {
    expect(joinHelpCommandWords(["help", "project", "start", "--no-color"])).toEqual([
      "help",
      "project start",
      "--no-color"
    ]);
  });

  it.each([
    [["help"]],
    [["help", "plan"]],
    [["project", "start", "--help"]],
    [["plan", "help", "extra"]]
  ])("leaves %j unchanged", argv => {
    expect(joinHelpCommandWords(argv)).toEqual(argv);
  });
});
