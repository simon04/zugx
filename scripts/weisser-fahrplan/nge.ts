// NetzModel-JSON von `weiss pesp` (model-heute.json, model-weiss.json) → Netzgrafik-Editor-Link
// und NGE-JSON. Aufruf: node scripts/weisser-fahrplan/nge.ts <model.json> [<model.json> …]
// Schreibt neben jede Eingabe <name>.nge.json und <name>.link.txt und gibt die Links aus.
import { deflateRawSync } from "node:zlib";
import { readFileSync, writeFileSync } from "node:fs";
import { toNge } from "../../packages/netz/src/nge.ts";
import type { NetzModel } from "../../packages/netz/src/types.ts";

const NGE_APP = "https://openrailassociation.github.io/netzgrafik-editor-frontend/";

for (const file of process.argv.slice(2)) {
  const model = JSON.parse(readFileSync(file, "utf8")) as NetzModel & { title?: string };
  const dto = toNge(model);
  Object.assign(dto.freeFloatingTexts[0]!, {
    title: `Weißer Fahrplan: ${model.title ?? ""}`,
    text: `Experiment aus docs/weisser-fahrplan-ergebnisse.md: Fahr- und Haltezeiten wie heute (Netzgrafik ${model.day}), nur die Minuten der Linien verschoben. Keine Fahrplanvorschlag; Kapazität nur grob geprüft.`,
    width: 640,
  });
  const data = JSON.stringify(dto);
  const base = file.replace(/\.json$/, "");
  writeFileSync(`${base}.nge.json`, `${data}\n`);
  const url = `${NGE_APP}#netzgrafik=${deflateRawSync(data).toString("base64url")}`;
  writeFileSync(`${base}.link.txt`, `${url}\n`);
  console.log(`${file}: ${url.length} Zeichen`);
}
