import { copyFile, mkdir, readdir } from "node:fs/promises";

const source = new URL("../../public/assets/world-globe/", import.meta.url);
const output = new URL("./dist/assets/", import.meta.url);
await mkdir(output, { recursive: true });
for (const directory of ["data/", "textures/"]) {
  const sourceDirectory = new URL(directory, source);
  const outputDirectory = new URL(directory, output);
  await mkdir(outputDirectory, { recursive: true });
  for (const name of await readdir(sourceDirectory)) {
    await copyFile(new URL(name, sourceDirectory), new URL(name, outputDirectory));
  }
}
await copyFile(new URL("assets-manifest.json", source), new URL("assets-manifest.json", output));
await copyFile(new URL("ATTRIBUTION.md", source), new URL("ATTRIBUTION.md", output));
