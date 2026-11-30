import { promises as fs } from "fs";
import * as path from "path";

import Cors from "cors";
import { either } from "fp-ts";
import { enableMapSet, produce } from "immer";
import * as t from "io-ts";
import * as mapshaper from "mapshaper";
import { NextApiRequest, NextApiResponse } from "next";

import { defaultOptions, Shape } from "@/shared";

/**
 * Difference from `generate` api
 * - suppport svg styling (the default is fill all with black)
 */

enableMapSet();

function initMiddleware(middleware: $FixMe) {
  return (req: NextApiRequest, res: NextApiResponse) =>
    new Promise((resolve, reject) => {
      middleware(req, res, (result: unknown) => {
        if (result instanceof Error) {
          return reject(result);
        }
        return resolve(result);
      });
    });
}

const cors = initMiddleware(
  Cors({
    methods: ["GET", "POST", "OPTIONS"],
  }),
);

const Query = t.type({
  format: t.union([t.undefined, t.literal("topojson"), t.literal("svg")]),
  year: t.union([t.undefined, t.string]),
  shapes: t.union([t.undefined, t.string]),
  simplify: t.union([t.undefined, t.string]),
  download: t.union([t.undefined, t.string]),
  // "somerc" is accepted as an alias of "cartesian" (it is what the docs used to list)
  projection: t.union([t.undefined, t.literal("wgs84"), t.literal("cartesian"), t.literal("somerc")]),
  width: t.union([t.undefined, t.string]),
  height: t.union([t.undefined, t.string]),
});

/** Parses a pixel dimension; undefined if absent, null if invalid. */
function parseDimension(value: string | undefined): number | undefined | null {
  if (value === undefined || value === "") return undefined;
  const n = Number(value);
  return Number.isInteger(n) && n > 0 ? n : null;
}

export default async function handler(req: NextApiRequest, res: NextApiResponse) {
  try {
    await cors(req, res);

    const query = either.getOrElseW<unknown, undefined>(() => undefined)(Query.decode(req.query));

    if (!query) {
      res.statusCode = 200;
      res.setHeader("Content-Type", "text/plain");
      res.end("Failed to decode query");
      return;
    }

    if (!query.shapes) {
      res.setHeader("Content-Type", "text/plain");
      res.status(204).send("0");
      return;
    }

    const options = produce(defaultOptions, (draft) => {
      if (query.year) {
        draft.year = query.year;
      }
      if (query.format) {
        draft.format = query.format;
      }
      if (query.shapes) {
        draft.shapes = new Set<Shape>(query.shapes.split(",") as $FixMe);
      }
    });
    const { format, year, shapes } = options;

    // "cartesian" projects to Swiss oblique Mercator (somerc) and, with width/height,
    // scales coordinates to pixels (y pointing down) so they can be drawn as-is.
    // SVG is always projected: it needs flat x/y coordinates, not longitude/latitude.
    // TopoJSON defaults to WGS 84.
    const projection =
      format === "svg" || query.projection === "somerc" || query.projection === "cartesian" ? "cartesian" : "wgs84";

    const width = parseDimension(query.width);
    const height = parseDimension(query.height);
    if (width === null || height === null) {
      res.setHeader("Content-Type", "text/plain");
      res.status(400).send("width and height must be positive integers");
      return;
    }

    // SVG is always in pixels. WGS 84 TopoJSON stays in degrees, so width/height don't apply.
    const sizeOptions =
      format === "svg" || projection === "cartesian"
        ? [width && `width=${width}`, height && `height=${height}`].filter(Boolean).join(" ")
        : "";

    const input = await (async () => {
      const props = [...shapes].flatMap((shape) => {
        return ["shp", "dbf", "prj"].map(
          async (ext) =>
            [
              `${shape}.${ext}`,
              await fs.readFile(path.join(process.cwd(), "public/swiss-maps", year, `${shape}.${ext}`)),
            ] as const,
        );
      });
      return Object.fromEntries(await Promise.all(props));
    })();

    const inputFiles = [...shapes].map((shape) => `${shape}.shp`).join(" ");

    // SVG: identify each feature by its official BFS number, as a data-* attribute
    // named after the number type, e.g. <path data-ktnr="1"> for Zürich.
    // Districts and municipalities also carry the KTNR of their canton.
    // Names are left out on purpose (multilingual, e.g. "Bern / Berne").
    const svgIdFields: Partial<Record<Shape, string>> = {
      cantons: "KTNR",
      districts: "BZNR",
      municipalities: "GDENR",
      lakes: "SEENR",
    };
    const svgIdCommands: string[] = [];
    const svgDataFields = new Set<string>();
    if (format === "svg") {
      for (const shape of shapes) {
        const field = svgIdFields[shape];
        if (!field) continue;
        svgIdCommands.push(`-each '${field}=id' target=${shape}`);
        svgDataFields.add(field);
        if (shape === "districts" || shape === "municipalities") {
          svgDataFields.add("KTNR");
        }
      }
    }
    // Mapshaper aborts if a listed field exists in none of the layers, so only list what was added.
    const svgDataOption = svgDataFields.size > 0 ? ` svg-data=${[...svgDataFields].join(",")}` : "";

    const commands = [
      `-i ${inputFiles} combine-files string-fields=*`,
      query.simplify ? `-simplify ${query.simplify} keep-shapes` : "",
      "-clean",
      `-proj ${projection === "wgs84" ? "wgs84" : "somerc"}`,
      // svg coloring, otherwise is all bblack
      shapes.has("cantons") ? `-style fill='#e6e6e6' stroke='#999' target='cantons'` : "",
      shapes.has("lakes") ? `-style fill='#a1d0f7' target='lakes'` : "",
      ...svgIdCommands,
      `-o output.${format} format=${format} target=*${sizeOptions ? ` ${sizeOptions}` : ""}${svgDataOption}`,
    ].join("\n");

    console.log("### Mapshaper commands ###");
    console.log(commands);

    const output = await mapshaper.applyCommands(commands, input);

    switch (format) {
      case "topojson": {
        if (query.download !== undefined) {
          res.setHeader("Content-Disposition", `attachment; filename="swiss-maps.json"`);
        }

        res.setHeader("Content-Type", "application/json");
        res.status(200).send(output["output.topojson"]);
        break;
      }

      case "svg": {
        res.setHeader("Content-Type", "image/svg+xml");

        if (query.download !== undefined) {
          res.setHeader("Content-Disposition", `attachment; filename="swiss-maps.svg"`);
        }
        res.status(200).send(output["output.svg"]);
        break;
      }
      default:
        res.status(500).json({ message: "Unsupported format" });
        break;
    }
  } catch (e) {
    console.error(e);
    res.status(500).json({ message: "Internal error" });
  }
}
