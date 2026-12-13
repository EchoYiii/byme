const fs = require("fs");
const path = require("path");

const targetPath = path.join(
  __dirname,
  "node_modules",
  "app-builder-lib",
  "out",
  "targets",
  "nsis",
  "NsisTarget.js"
);

const originalSnippet = [
  "        else {",
  '            await (0, wine_1.execWine)(installerPath, null, [], { env: { __COMPAT_LAYER: "RunAsInvoker" } });',
  "        }",
].join("\n");

const patchedSnippet = [
  "        else if (isWin) {",
  "            await nsisUtil_1.UninstallerReader.exec(installerPath, uninstallerPath);",
  "        }",
  "        else {",
  '            await (0, wine_1.execWine)(installerPath, null, [], { env: { __COMPAT_LAYER: "RunAsInvoker" } });',
  "        }",
].join("\n");

const file = fs.readFileSync(targetPath, "utf8");

if (file.includes(patchedSnippet)) {
  console.log("electron-builder NSIS patch already applied.");
  process.exit(0);
}

if (!file.includes(originalSnippet)) {
  throw new Error("Could not find the expected NSIS snippet to patch.");
}

fs.writeFileSync(targetPath, file.replace(originalSnippet, patchedSnippet));
console.log("Applied electron-builder NSIS patch.");
