export const assetUrl = (base: string | URL, path: string) =>
  `${String(base).replace(/\/?$/, "/")}${path}`;
