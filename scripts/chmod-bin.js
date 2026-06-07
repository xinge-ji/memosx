import fs from "node:fs";

if (process.platform !== "win32") {
  fs.chmodSync("dist/index.js", 0o755);
}
