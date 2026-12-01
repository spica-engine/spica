export function joinHelpCommandWords(argv: string[]): string[] {
  const [command, ...rest] = argv;
  if (command !== "help") {
    return argv;
  }
  const flagIndex = rest.findIndex(word => word.startsWith("-"));
  const words = flagIndex === -1 ? rest : rest.slice(0, flagIndex);
  const flags = flagIndex === -1 ? [] : rest.slice(flagIndex);
  return words.length > 1 ? [command, words.join(" "), ...flags] : argv;
}
