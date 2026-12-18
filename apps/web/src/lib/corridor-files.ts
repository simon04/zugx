// The Bildfahrplan sheets of all countries (packages/netz/data/corridors, data/<country>/corridors;
// ids are unique: "101", "si-10") and one index per country, of the countries whose data may be
// shown. One glob for every page (Bildfahrplan, Kursbuch, Planung): its map of ~1,100 files is
// then one shared chunk instead of a copy in each page's.
import type { Corridor, CorridorIndex } from "@zugx/netz";
import type { CorridorFile } from "@zugx/netz/format";
import { usableFiles } from "./country.ts";

export const corridorFiles = usableFiles(
  import.meta.glob<{ default: Corridor | CorridorFile }>(
    "../../../../packages/netz/data/**/corridors/*.toml",
  ),
);

export const corridorIndexFiles = usableFiles(
  import.meta.glob<{ default: CorridorIndex }>(
    "../../../../packages/netz/data/**/corridors/index.toml",
  ),
);
