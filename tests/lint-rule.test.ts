import { ESLint } from "eslint";
import { describe, expect, it } from "vitest";

const aliasCode = 'import { x } from "@/lib/llm/client";\nexport const y = x;\n';

async function lint(filePath: string, code = aliasCode) {
  const eslint = new ESLint({ cwd: process.cwd() });
  const [result] = await eslint.lintText(code, { filePath });
  return result.messages.filter((m) => m.ruleId === "no-restricted-imports");
}

describe("lib/llm import restriction", () => {
  it("flags imports from client components", async () => {
    expect(await lint("app/components/Foo.tsx")).toHaveLength(1);
    expect(await lint("app/page.tsx")).toHaveLength(1);
    expect(await lint("lib/plan/capacity.ts")).toHaveLength(1);
  });

  it("flags relative imports of lib/llm", async () => {
    const rel = 'import { x } from "../llm/client";\nexport const y = x;\n';
    expect(await lint("lib/plan/capacity.ts", rel)).toHaveLength(1);
    const rel2 = 'import { x } from "../../lib/llm/client";\nexport const y = x;\n';
    expect(await lint("app/components/Foo.tsx", rel2)).toHaveLength(1);
    // Components live in a folder each, one level deeper.
    const rel3 = 'import { x } from "../../../lib/llm/client";\nexport const y = x;\n';
    expect(await lint("app/components/Foo/Foo.tsx", rel3)).toHaveLength(1);
    expect(await lint("app/components/Foo/Foo.tsx")).toHaveLength(1);
  });

  it("allows imports from api routes, lib/llm and evals", async () => {
    expect(await lint("app/api/pipeline/extract/route.ts")).toHaveLength(0);
    expect(await lint("lib/llm/extract.ts")).toHaveLength(0);
    expect(await lint("evals/scoring.ts")).toHaveLength(0);
  });
});
