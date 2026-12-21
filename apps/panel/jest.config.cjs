module.exports = {
  transform: {
    "^.+\\.m?tsx?$": ["ts-jest", {useESM: true, diagnostics: false}]
  },
  extensionsToTreatAsEsm: [".ts", ".tsx"],
  testEnvironment: "node",
  testMatch: ["<rootDir>/src/**/*.spec.ts"],
  moduleNameMapper: {
    "\\.(css|scss)$": "identity-obj-proxy",
    "^src/(.*)$": "<rootDir>/src/$1",
    "^@spica/ui-kit$": "<rootDir>/src/testing/uiKitStub.ts"
  }
};
