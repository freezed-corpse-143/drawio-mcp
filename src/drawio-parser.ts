import { XMLParser, XMLBuilder } from "fast-xml-parser";

// === Types ===

export interface Geometry {
  x?: number;
  y?: number;
  w?: number;
  h?: number;
  sourcePoint?: { x: number; y: number };
  targetPoint?: { x: number; y: number };
}

export interface Cell {
  id: string;
  type: "vertex" | "edge" | "layer" | "root";
  value: string;
  parent: string;
  style: string;
  geometry?: Geometry;
  source?: string;
  target?: string;
}

export interface Page {
  name: string;
  id: string;
  cells: Cell[];
}

export interface Diagram {
  pages: Page[];
}

// === XML → Diagram ===

const parser = new XMLParser({
  ignoreAttributes: false,
  attributeNamePrefix: "",
  textNodeName: "_text",
  isArray: (name) =>
    ["diagram", "mxCell", "mxPoint", "mxGeometry"].includes(name),
});

export function parseDrawioXML(xml: string): Diagram {
  const doc = parser.parse(xml);
  // Handle <?xml declaration being parsed as a node
  const mxfile = doc.mxfile ?? doc;
  if (!mxfile?.diagram) return { pages: [] };

  const pages: Page[] = [];

  const diagrams = Array.isArray(mxfile.diagram)
    ? mxfile.diagram
    : [mxfile.diagram];

  for (const diag of diagrams) {
    const model = diag.mxGraphModel;
    // root is an object { mxCell: [...] }, not an array
    const rawCells = model?.root?.mxCell;
    if (!rawCells || !Array.isArray(rawCells)) continue;
    const cells: Cell[] = [];

    for (const raw of rawCells) {
      const geomArr = raw.mxGeometry;
      const geometry: Geometry | undefined = geomArr?.[0]
        ? parseGeometry(geomArr[0])
        : undefined;

      const cell: Cell = {
        id: raw.id,
        type: classifyCell(raw),
        value: raw.value ?? "",
        parent: raw.parent ?? "0",
        style: raw.style ?? "",
        source: raw.source,
        target: raw.target,
      };

      if (geometry && (geometry.x !== undefined || geometry.sourcePoint)) {
        cell.geometry = geometry;
      }

      // Skip pure container cells (root/layer with no interesting data)
      if (cell.type === "root" || (cell.type === "layer" && !cell.value)) {
        continue;
      }

      cells.push(cell);
    }

    pages.push({
      name: diag.name ?? "Page-1",
      id: diag.id ?? "page1",
      cells,
    });
  }

  return { pages };
}

function classifyCell(raw: any): Cell["type"] {
  if (raw.id === "0") return "root";
  if (raw.edge === "1") return "edge";
  if (raw.vertex === "1") return "vertex";
  // parent="0" cells without vertex/edge are typically layer cells
  if (raw.parent === "0") return "layer";
  return "vertex";
}

function parseGeometry(raw: any): Geometry {
  const geom: Geometry = {};
  if (raw.x !== undefined) geom.x = Number(raw.x);
  if (raw.y !== undefined) geom.y = Number(raw.y);
  if (raw.width !== undefined) geom.w = Number(raw.width);
  if (raw.height !== undefined) geom.h = Number(raw.height);

  if (raw.mxPoint) {
    const points = Array.isArray(raw.mxPoint) ? raw.mxPoint : [raw.mxPoint];
    for (const pt of points) {
      if (pt.as === "sourcePoint") {
        geom.sourcePoint = { x: Number(pt.x), y: Number(pt.y) };
      } else if (pt.as === "targetPoint") {
        geom.targetPoint = { x: Number(pt.x), y: Number(pt.y) };
      }
    }
  }

  return geom;
}

// === Diagram → XML ===

const builder = new XMLBuilder({
  ignoreAttributes: false,
  attributeNamePrefix: "",
  format: true,
  suppressEmptyNode: true,
  processEntities: false,
});

export function buildDrawioXML(diagram: Diagram): string {
  const diagramEls = diagram.pages.map((page) => {
    const cellEls = buildCells(page);
    return {
      name: page.name,
      id: page.id,
      mxGraphModel: {
        dx: "1422",
        dy: "794",
        grid: "1",
        gridSize: "10",
        guides: "1",
        tooltips: "1",
        connect: "1",
        arrows: "1",
        fold: "1",
        page: "1",
        pageScale: "1",
        pageWidth: "827",
        pageHeight: "1169",
        math: "0",
        shadow: "0",
        root: [{ mxCell: cellEls }],
      },
    };
  });

  return builder.build({
    "?xml": { version: "1.0", encoding: "UTF-8" },
    mxfile: {
      host: "app.diagrams.net",
      agent: "drawio-mcp",
      diagram: diagramEls,
    },
  });
}

function buildCells(page: Page): any[] {
  const cells: any[] = [];

  // Always add root cell
  cells.push({ id: "0" });

  // Collect unique parent IDs to create layer cells
  const parentIds = new Set<string>();
  for (const cell of page.cells) {
    parentIds.add(cell.parent);
  }

  // Ensure layer cell "1" exists
  if (!page.cells.some((c) => c.id === "1")) {
    cells.push({ id: "1", parent: "0" });
  }

  for (const cell of page.cells) {
    cells.push(cellToXML(cell));
  }

  return cells;
}

function cellToXML(cell: Cell): any {
  const el: any = {
    id: cell.id,
    value: cell.value,
    style: cell.style,
    parent: cell.parent,
  };

  if (cell.type === "edge") {
    el.edge = "1";
    if (cell.source) el.source = cell.source;
    if (cell.target) el.target = cell.target;
  } else {
    el.vertex = "1";
  }

  if (cell.geometry) {
    el.mxGeometry = [geometryToXML(cell.geometry)];
  }

  return el;
}

function geometryToXML(geom: Geometry): any {
  const g: any = { as: "geometry" };
  if (geom.x !== undefined) g.x = String(geom.x);
  if (geom.y !== undefined) g.y = String(geom.y);
  if (geom.w !== undefined) g.width = String(geom.w);
  if (geom.h !== undefined) g.height = String(geom.h);

  const points: any[] = [];
  if (geom.sourcePoint) {
    points.push({
      x: String(geom.sourcePoint.x),
      y: String(geom.sourcePoint.y),
      as: "sourcePoint",
    });
    g.relative = "1";
  }
  if (geom.targetPoint) {
    points.push({
      x: String(geom.targetPoint.x),
      y: String(geom.targetPoint.y),
      as: "targetPoint",
    });
    g.relative = "1";
  }
  if (points.length > 0) {
    g.mxPoint = points;
  }

  return g;
}

// === Validation ===

export interface ValidationError {
  cellId: string;
  field: string;
  message: string;
}

export function validateDiagram(diagram: Diagram): ValidationError[] {
  const errors: ValidationError[] = [];

  for (const page of diagram.pages) {
    const ids = new Set<string>();

    for (const cell of page.cells) {
      // Check required fields
      if (!cell.id) {
        errors.push({ cellId: "(unknown)", field: "id", message: "Cell ID is required" });
        continue;
      }

      if (!cell.type || !["vertex", "edge", "layer"].includes(cell.type)) {
        errors.push({ cellId: cell.id, field: "type", message: "Type must be vertex, edge, or layer" });
      }

      if (!cell.parent) {
        errors.push({ cellId: cell.id, field: "parent", message: "Parent is required" });
      }

      // Check duplicate IDs
      if (ids.has(cell.id)) {
        errors.push({ cellId: cell.id, field: "id", message: `Duplicate cell ID: ${cell.id}` });
      }
      ids.add(cell.id);

      // Edge validation
      if (cell.type === "edge") {
        if (!cell.source) {
          errors.push({ cellId: cell.id, field: "source", message: "Edge must have a source" });
        }
        if (!cell.target) {
          errors.push({ cellId: cell.id, field: "target", message: "Edge must have a target" });
        }
      }

      // Geometry range checks
      if (cell.geometry) {
        if (cell.geometry.w !== undefined && cell.geometry.w <= 0) {
          errors.push({ cellId: cell.id, field: "geometry.w", message: "Width must be positive" });
        }
        if (cell.geometry.h !== undefined && cell.geometry.h <= 0) {
          errors.push({ cellId: cell.id, field: "geometry.h", message: "Height must be positive" });
        }
      }
    }
  }

  return errors;
}
