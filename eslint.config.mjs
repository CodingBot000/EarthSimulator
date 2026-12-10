import eslint from "typescript-eslint";

export default [
  { ignores: ["**/dist/**", "public/**", "vendor/**"] },
  ...eslint.configs.recommended,
];
