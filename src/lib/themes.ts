// The website's colours for pictures that are drawn without its stylesheet:
// the README badge and the share image. They repeat the tokens of globals.css,
// and themes.test.ts fails if the two drift apart.
export const THEMES = {
  light: {
    page: "#ffffff",
    ink: "#000000",
    ink2: "#454545",
    ink3: "#6b6b6b",
    you: "#e23a16",
    agents: "#007d66",
    quiet: "#c9c9c9",
    longest: "#8c8c8c",
    /** The line token, flattened onto the page. */
    border: "#dbdbdb",
  },
  dark: {
    page: "#0a0a0a",
    ink: "#ffffff",
    ink2: "#bdbdbd",
    ink3: "#949494",
    you: "#ff5a36",
    agents: "#1fa392",
    quiet: "#4a4a4a",
    longest: "#8c8c8c",
    border: "#3b3b3b",
  },
} as const;
