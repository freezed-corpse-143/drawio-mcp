import { McpServer } from "@modelcontextprotocol/sdk/server/mcp.js";
import { StdioServerTransport } from "@modelcontextprotocol/sdk/server/stdio.js";
import { readFileSync, writeFileSync, existsSync } from "node:fs";
import { resolve } from "node:path";
import {
  parseDrawioXML,
  buildDrawioXML,
  validateDiagram,
  Diagram,
  Cell,
  Page,
} from "./drawio-parser.js";
import { z } from "zod";
const server = new McpServer({
  name: "drawio-mcp-server",
  version: "1.0.0",
});

// === Tool: read_drawio ===

server.tool(
  "read_drawio",
  "Deserialize a .drawio file into compact JSON. Returns cells with id, type, value, style, geometry — no raw XML.",
  {
    path: z.string().describe("Absolute path to the .drawio file"),
  },
  async ({ path }) => {
    const absPath = resolve(path);
    if (!existsSync(absPath)) {
      return {
        content: [
          { type: "text", text: JSON.stringify({ error: `File not found: ${absPath}` }) },
        ],
      };
    }

    try {
      const xml = readFileSync(absPath, "utf-8");
      const diagram = parseDrawioXML(xml);

      // Generate a summary for quick overview
      const summary = diagram.pages.map((p) => ({
        page: p.name,
        cellCount: p.cells.length,
        vertices: p.cells.filter((c) => c.type === "vertex").length,
        edges: p.cells.filter((c) => c.type === "edge").length,
      }));

      return {
        content: [
          {
            type: "text",
            text: JSON.stringify({ diagram, summary }, null, 2),
          },
        ],
      };
    } catch (e: any) {
      return {
        content: [
          { type: "text", text: JSON.stringify({ error: `Parse failed: ${e.message}` }) },
        ],
      };
    }
  }
);

// === Tool: write_drawio ===

server.tool(
  "write_drawio",
  "Write a Diagram JSON back to a .drawio file. Validates all cells before writing.",
  {
    path: z.string().describe("Absolute path to the output .drawio file"),
    diagram: z
      .string()
      .describe("Diagram JSON string (the 'diagram' object from read_drawio output)"),
  },
  async ({ path, diagram: diagramStr }) => {
    const absPath = resolve(path);

    let diagram: Diagram;
    try {
      diagram = JSON.parse(diagramStr) as Diagram;
    } catch {
      return {
        content: [
          {
            type: "text",
            text: JSON.stringify({ error: "Invalid JSON for diagram parameter" }),
          },
        ],
      };
    }

    // Validate
    const errors = validateDiagram(diagram);
    if (errors.length > 0) {
      return {
        content: [
          {
            type: "text",
            text: JSON.stringify({ error: "Validation failed", errors }, null, 2),
          },
        ],
      };
    }

    try {
      const xml = buildDrawioXML(diagram);
      writeFileSync(absPath, xml, "utf-8");
      return {
        content: [
          {
            type: "text",
            text: JSON.stringify({
              ok: true,
              path: absPath,
              cellsWritten: diagram.pages.reduce((sum, p) => sum + p.cells.length, 0),
            }),
          },
        ],
      };
    } catch (e: any) {
      return {
        content: [
          { type: "text", text: JSON.stringify({ error: `Write failed: ${e.message}` }) },
        ],
      };
    }
  }
);

// === Tool: add_cells ===

server.tool(
  "add_cells",
  "Add one or more cells to an existing .drawio file. Validates each cell before insertion.",
  {
    path: z.string().describe("Absolute path to the .drawio file to modify"),
    cells: z
      .string()
      .describe("JSON array of Cell objects to add"),
    page: z.string().optional().describe("Page ID to add cells to (default: first page)"),
  },
  async ({ path, cells: cellsStr, page }) => {
    const absPath = resolve(path);
    if (!existsSync(absPath)) {
      return {
        content: [
          { type: "text", text: JSON.stringify({ error: `File not found: ${absPath}` }) },
        ],
      };
    }

    let newCells: Cell[];
    try {
      newCells = JSON.parse(cellsStr) as Cell[];
      if (!Array.isArray(newCells)) {
        throw new Error("cells must be a JSON array");
      }
    } catch (e: any) {
      return {
        content: [
          { type: "text", text: JSON.stringify({ error: `Invalid cells JSON: ${e.message}` }) },
        ],
      };
    }

    // Read existing
    const xml = readFileSync(absPath, "utf-8");
    const diagram = parseDrawioXML(xml);

    // Find target page
    const targetPage = page
      ? diagram.pages.find((p) => p.id === page)
      : diagram.pages[0];

    if (!targetPage) {
      return {
        content: [
          { type: "text", text: JSON.stringify({ error: `Page not found: ${page || "(first)"}` }) },
        ],
      };
    }

    // Validate new cells individually
    for (const cell of newCells) {
      if (!cell.id) {
        return {
          content: [
            { type: "text", text: JSON.stringify({ error: "Each cell must have an id" }) },
          ],
        };
      }
      if (targetPage.cells.some((c) => c.id === cell.id)) {
        return {
          content: [
            { type: "text", text: JSON.stringify({ error: `Cell ID already exists: ${cell.id}` }) },
          ],
        };
      }
    }

    targetPage.cells.push(...newCells);

    // Full validate
    const errors = validateDiagram(diagram);
    if (errors.length > 0) {
      return {
        content: [
          {
            type: "text",
            text: JSON.stringify({ error: "Validation failed after adding cells", errors }, null, 2),
          },
        ],
      };
    }

    try {
      const newXml = buildDrawioXML(diagram);
      writeFileSync(absPath, newXml, "utf-8");
      return {
        content: [
          {
            type: "text",
            text: JSON.stringify({
              ok: true,
              path: absPath,
              added: newCells.length,
              total: targetPage.cells.length,
            }),
          },
        ],
      };
    } catch (e: any) {
      return {
        content: [
          { type: "text", text: JSON.stringify({ error: `Write failed: ${e.message}` }) },
        ],
      };
    }
  }
);

// === Tool: update_cells ===

server.tool(
  "update_cells",
  "Update existing cells in a .drawio file by ID. Only provided fields are updated (partial update).",
  {
    path: z.string().describe("Absolute path to the .drawio file"),
    updates: z
      .string()
      .describe('JSON array of {id: string, ...partialFields} objects — only specified fields are updated'),
    page: z.string().optional().describe("Page ID (default: first page)"),
  },
  async ({ path, updates: updatesStr, page }) => {
    const absPath = resolve(path);
    if (!existsSync(absPath)) {
      return {
        content: [
          { type: "text", text: JSON.stringify({ error: `File not found: ${absPath}` }) },
        ],
      };
    }

    let updates: Array<{ id: string;[key: string]: any }>;
    try {
      updates = JSON.parse(updatesStr);
      if (!Array.isArray(updates)) throw new Error("updates must be a JSON array");
    } catch (e: any) {
      return {
        content: [
          { type: "text", text: JSON.stringify({ error: `Invalid updates JSON: ${e.message}` }) },
        ],
      };
    }

    const xml = readFileSync(absPath, "utf-8");
    const diagram = parseDrawioXML(xml);
    const targetPage = page
      ? diagram.pages.find((p) => p.id === page)
      : diagram.pages[0];

    if (!targetPage) {
      return {
        content: [
          { type: "text", text: JSON.stringify({ error: `Page not found: ${page || "(first)"}` }) },
        ],
      };
    }

    const updated: string[] = [];
    for (const update of updates) {
      const cell = targetPage.cells.find((c) => c.id === update.id);
      if (!cell) {
        return {
          content: [
            { type: "text", text: JSON.stringify({ error: `Cell not found: ${update.id}` }) },
          ],
        };
      }

      const { id, ...fields } = update;
      if (fields.geometry && typeof fields.geometry === "object") {
        // Merge geometry instead of replace
        if (!cell.geometry) cell.geometry = {};
        Object.assign(cell.geometry, fields.geometry);
        delete fields.geometry;
      }
      Object.assign(cell, fields);
      updated.push(id);
    }

    const errors = validateDiagram(diagram);
    if (errors.length > 0) {
      return {
        content: [
          {
            type: "text",
            text: JSON.stringify({ error: "Validation failed after update", errors }, null, 2),
          },
        ],
      };
    }

    const newXml = buildDrawioXML(diagram);
    writeFileSync(absPath, newXml, "utf-8");
    return {
      content: [
        { type: "text", text: JSON.stringify({ ok: true, updated, path: absPath }) },
      ],
    };
  }
);

// === Tool: delete_cells ===

server.tool(
  "delete_cells",
  "Delete cells from a .drawio file by ID. Also removes edges referencing deleted cells.",
  {
    path: z.string().describe("Absolute path to the .drawio file"),
    ids: z.string().describe("JSON array of cell ID strings to delete"),
    page: z.string().optional().describe("Page ID (default: first page)"),
  },
  async ({ path, ids: idsStr, page }) => {
    const absPath = resolve(path);
    if (!existsSync(absPath)) {
      return {
        content: [
          { type: "text", text: JSON.stringify({ error: `File not found: ${absPath}` }) },
        ],
      };
    }

    let ids: string[];
    try {
      ids = JSON.parse(idsStr);
      if (!Array.isArray(ids)) throw new Error("ids must be a JSON array");
    } catch (e: any) {
      return {
        content: [
          { type: "text", text: JSON.stringify({ error: `Invalid ids JSON: ${e.message}` }) },
        ],
      };
    }

    const xml = readFileSync(absPath, "utf-8");
    const diagram = parseDrawioXML(xml);
    const targetPage = page
      ? diagram.pages.find((p) => p.id === page)
      : diagram.pages[0];

    if (!targetPage) {
      return {
        content: [
          { type: "text", text: JSON.stringify({ error: `Page not found: ${page || "(first)"}` }) },
        ],
      };
    }

    const before = targetPage.cells.length;
    const idSet = new Set(ids);

    // Remove cells by id AND remove edges referencing deleted cells
    targetPage.cells = targetPage.cells.filter(
      (c) => !idSet.has(c.id) && !(c.type === "edge" && (idSet.has(c.source!) || idSet.has(c.target!)))
    );

    const removed = before - targetPage.cells.length;

    const newXml = buildDrawioXML(diagram);
    writeFileSync(absPath, newXml, "utf-8");
    return {
      content: [
        {
          type: "text",
          text: JSON.stringify({ ok: true, removed, remaining: targetPage.cells.length, path: absPath }),
        },
      ],
    };
  }
);

// === Tool: validate_drawio ===

server.tool(
  "validate_drawio",
  "Validate a Diagram JSON or .drawio file. Returns a list of errors or ok: true.",
  {
    source: z
      .string()
      .describe("Either a Diagram JSON string or a file path ending in .drawio"),
  },
  async ({ source }) => {
    const trimmed = source.trim();

    if (trimmed.endsWith(".drawio")) {
      // It's a file path
      const absPath = resolve(trimmed);
      if (!existsSync(absPath)) {
        return {
          content: [
            { type: "text", text: JSON.stringify({ error: `File not found: ${absPath}` }) },
          ],
        };
      }
      try {
        const xml = readFileSync(absPath, "utf-8");
        const diagram = parseDrawioXML(xml);
        const errors = validateDiagram(diagram);
        return {
          content: [
            {
              type: "text",
              text: JSON.stringify(errors.length === 0 ? { ok: true, path: absPath } : { errors }, null, 2),
            },
          ],
        };
      } catch (e: any) {
        return {
          content: [
            { type: "text", text: JSON.stringify({ error: `Parse failed: ${e.message}` }) },
          ],
        };
      }
    }

    // Treat as JSON
    try {
      const diagram = JSON.parse(trimmed) as Diagram;
      const errors = validateDiagram(diagram);
      return {
        content: [
          {
            type: "text",
            text: JSON.stringify(errors.length === 0 ? { ok: true } : { errors }, null, 2),
          },
        ],
      };
    } catch (e: any) {
      return {
        content: [
          { type: "text", text: JSON.stringify({ error: `Invalid JSON: ${e.message}` }) },
        ],
      };
    }
  }
);

// === Tool: list_pages ===

server.tool(
  "list_pages",
  "List all pages in a .drawio file with cell counts.",
  {
    path: z.string().describe("Absolute path to the .drawio file"),
  },
  async ({ path }) => {
    const absPath = resolve(path);
    if (!existsSync(absPath)) {
      return {
        content: [
          { type: "text", text: JSON.stringify({ error: `File not found: ${absPath}` }) },
        ],
      };
    }

    const xml = readFileSync(absPath, "utf-8");
    const diagram = parseDrawioXML(xml);
    return {
      content: [
        {
          type: "text",
          text: JSON.stringify(
            {
              pages: diagram.pages.map((p) => ({
                name: p.name,
                id: p.id,
                cells: p.cells.length,
                vertices: p.cells.filter((c) => c.type === "vertex").length,
                edges: p.cells.filter((c) => c.type === "edge").length,
              })),
            },
            null,
            2
          ),
        },
      ],
    };
  }
);

// === Start ===

async function main() {
  const transport = new StdioServerTransport();
  await server.connect(transport);
  console.error("drawio-mcp-server running on stdio");
}

main().catch((err) => {
  console.error("Fatal:", err);
  process.exit(1);
});
