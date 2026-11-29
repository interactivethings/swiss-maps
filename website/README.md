# swiss-maps website

## Getting started

This repository is a pnpm workspace, so use pnpm (not npm or yarn). With Nix, `nix develop` in the repository root provides Node.js and pnpm.

```sh
pnpm install                              # in the repository root
cd website
cp -rL node_modules/swiss-maps public/    # map data used by the API routes
pnpm dev
```

The copy step is needed because the API routes read the map files from `public/swiss-maps/`, which is git-ignored and only created by `pnpm build`. Without it the app loads but shows no maps. Repeat it after updating the `swiss-maps` dependency.
