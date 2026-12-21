// Panel specs run in Node without a DOM, so they never load the real @spica/ui-kit
// (jest.config.cjs maps the package here). Specs that need one of its functions mock it.
export const createTheme = (): void => undefined;
