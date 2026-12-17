import { defineConfig, globalIgnores } from "eslint/config";
import nextVitals from "eslint-config-next/core-web-vitals";
import nextTs from "eslint-config-next/typescript";

// lib/llm holds the API key and SDK, so it must stay server-side.
const llmRestriction = {
  "no-restricted-imports": [
    "error",
    {
      patterns: [
        {
          group: ["@/lib/llm", "@/lib/llm/*", "**/llm", "**/llm/*"],
          message:
            "lib/llm is server-only. Import it only from app/api/**, lib/llm/** or evals/**.",
        },
      ],
    },
  ],
};

export default defineConfig([
  ...nextVitals,
  ...nextTs,
  globalIgnores([".next/**", "out/**", "build/**", "next-env.d.ts", "node_modules/**"]),
  { rules: llmRestriction },
  {
    files: ["app/api/**", "lib/llm/**", "evals/**", "tests/**"],
    rules: { "no-restricted-imports": "off" },
  },
]);
