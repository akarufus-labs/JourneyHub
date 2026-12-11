import fs from "fs";
import path from "path";
import { fileURLToPath } from "url";

// Minimal .env loader (no dependency): lets local secrets like
// ANTHROPIC_API_KEY reach the server without baking them into the service
// definition. Real environment variables always win over .env entries.
//
// import.meta.dirname is NOT available under tsx — derive the directory from
// import.meta.url instead. This module lives in server/ (dev) or is bundled
// into dist/ (prod); either way the project root is one level up.
const moduleDir = path.dirname(fileURLToPath(import.meta.url));
export const envPath = path.resolve(moduleDir, "..", ".env");

try {
  const content = fs.readFileSync(envPath, "utf-8");
  for (const line of content.split("\n")) {
    const match = line.match(/^\s*([A-Za-z_][A-Za-z0-9_]*)\s*=\s*(.*?)\s*$/);
    if (match && process.env[match[1]] === undefined) {
      process.env[match[1]] = match[2].replace(/^(["'])(.*)\1$/, "$2");
    }
  }
} catch (error: any) {
  if (error?.code !== "ENOENT") {
    // A missing .env is fine; anything else should be visible
    console.error(`Failed to load ${envPath}:`, error);
  }
}
