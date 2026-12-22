import { readFileSync } from "node:fs";
/** People and models read the same instructions. */
export const RUBRIC = readFileSync(new URL("./RUBRIC.md", import.meta.url), "utf8");
