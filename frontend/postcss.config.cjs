// Mantine's preset gives CSS modules `light-dark()`, `rem()`, and `@mixin smaller-than/larger-than`.
// Breakpoints are the plan §12.9 bands, as min-widths. Keep in sync with `breakpoints` in
// src/app/theme.ts (a unit test compares them).
//   xs   0–575   phone          sm  576–767   large phone
//   md 768–1023  tablet portr.  lg 1024–1279  tablet landscape / small laptop
//   xl 1280–1599 13–15" laptop (primary)      xxl ≥1600 large screens
module.exports = {
  plugins: {
    'postcss-preset-mantine': {},
    'postcss-simple-vars': {
      variables: {
        'mantine-breakpoint-xs': '0em',
        'mantine-breakpoint-sm': '36em',
        'mantine-breakpoint-md': '48em',
        'mantine-breakpoint-lg': '64em',
        'mantine-breakpoint-xl': '80em',
        'mantine-breakpoint-xxl': '100em',
      },
    },
  },
};
