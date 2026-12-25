import { defineConfig, globalIgnores } from "eslint/config";
import nextVitals from "eslint-config-next/core-web-vitals";
import nextTs from "eslint-config-next/typescript";

const eslintConfig = defineConfig([
  ...nextVitals,
  ...nextTs,
  {
    rules: {
      "no-restricted-syntax": [
        "error",
        {
          selector: "JSXOpeningElement[name.name=/^[a-z]/] > JSXAttribute[name.name='title']",
          message: "Use {...tip(…)}: the site shows its own hover text, not the browser's.",
        },
        {
          selector: "JSXOpeningElement[name.name='button']:has(> JSXAttribute[name.name='disabled']):not(:has(> JSXSpreadAttribute))",
          message: "Say why it is greyed out, with {...tip(…)}, or use a control from components/ui.",
        },
      ],
    },
  },
  // Override default ignores of eslint-config-next.
  globalIgnores([
    // Default ignores of eslint-config-next:
    ".next/**",
    "out/**",
    "build/**",
    "next-env.d.ts",
    // the report `vitest --coverage` writes, which git ignores too
    "coverage/**",
  ]),
]);

export default eslintConfig;
