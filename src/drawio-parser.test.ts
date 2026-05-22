import { describe, it, expect } from "vitest";
import { readFileSync } from "node:fs";
import { resolve } from "node:path";
import {
  parseDrawioXML,
  buildDrawioXML,
  validateDiagram,
  Diagram,
  Cell,
} from "./drawio-parser.js";

const fixture = (name: string) =>
  resolve(__dirname, "__tests__", "fixtures", name);

// ── parseDrawioXML ──────────────────────────────────────────

describe("parseDrawioXML", () => {
  it("parses a valid .drawio file into a Diagram", () => {
    const xml = readFileSync(fixture("sample.drawio"), "utf-8");
    const diagram = parseDrawioXML(xml);

    expect(diagram.pages).toHaveLength(1);
    const page = diagram.pages[0];
    expect(page.name).toBe("Page-1");
    expect(page.id).toBe("p1");
    expect(page.cells.length).toBeGreaterThanOrEqual(3);

    const vertices = page.cells.filter((c) => c.type === "vertex");
    const edges = page.cells.filter((c) => c.type === "edge");
    expect(vertices).toHaveLength(2);
    expect(edges).toHaveLength(1);
  });

  it("returns empty pages for invalid XML", () => {
    const diagram = parseDrawioXML("not xml");
    expect(diagram.pages).toHaveLength(0);
  });

  it("extracts geometry from vertex cells", () => {
    const xml = readFileSync(fixture("sample.drawio"), "utf-8");
    const diagram = parseDrawioXML(xml);

    const v1 = diagram.pages[0].cells.find((c) => c.id === "v1");
    expect(v1?.geometry).toBeDefined();
    expect(v1!.geometry!.x).toBe(100);
    expect(v1!.geometry!.y).toBe(100);
    expect(v1!.geometry!.w).toBe(120);
    expect(v1!.geometry!.h).toBe(60);
  });

  it("extracts edge source and target", () => {
    const xml = readFileSync(fixture("sample.drawio"), "utf-8");
    const diagram = parseDrawioXML(xml);

    const e1 = diagram.pages[0].cells.find((c) => c.id === "e1");
    expect(e1?.type).toBe("edge");
    expect(e1?.source).toBe("v1");
    expect(e1?.target).toBe("v2");
  });
});

// ── buildDrawioXML ──────────────────────────────────────────

describe("buildDrawioXML", () => {
  it("roundtrips a Diagram through XML unchanged", () => {
    const xml = readFileSync(fixture("sample.drawio"), "utf-8");
    const diagram = parseDrawioXML(xml);
    const rebuilt = buildDrawioXML(diagram);
    const reparsed = parseDrawioXML(rebuilt);

    expect(reparsed.pages).toHaveLength(1);
    // Same cell count (excluding layer cells from org)
    const origCells = diagram.pages[0].cells;
    const rebuiltCells = reparsed.pages[0].cells;
    expect(rebuiltCells.length).toBe(origCells.length);
  });

  it("produces valid XML parseable by the parser", () => {
    const diagram: Diagram = {
      pages: [
        {
          name: "Test",
          id: "t1",
          cells: [
            {
              id: "n1",
              type: "vertex",
              value: "Node",
              parent: "1",
              style: "rounded=1;",
              geometry: { x: 10, y: 20, w: 100, h: 50 },
            },
          ],
        },
      ],
    };

    const xml = buildDrawioXML(diagram);
    const reparsed = parseDrawioXML(xml);
    expect(reparsed.pages).toHaveLength(1);
    expect(reparsed.pages[0].cells.length).toBeGreaterThanOrEqual(1);
    const n1 = reparsed.pages[0].cells.find((c) => c.id === "n1");
    expect(n1).toBeDefined();
    expect(n1!.value).toBe("Node");
  });
});

// ── validateDiagram ─────────────────────────────────────────

describe("validateDiagram", () => {
  it("returns no errors for a valid diagram", () => {
    const xml = readFileSync(fixture("sample.drawio"), "utf-8");
    const diagram = parseDrawioXML(xml);
    const errors = validateDiagram(diagram);
    expect(errors).toHaveLength(0);
  });

  it("detects duplicate cell IDs", () => {
    const diagram: Diagram = {
      pages: [
        {
          name: "P1",
          id: "p1",
          cells: [
            { id: "a", type: "vertex", value: "One", parent: "1", style: "" },
            { id: "a", type: "vertex", value: "Two", parent: "1", style: "" },
          ],
        },
      ],
    };
    const errors = validateDiagram(diagram);
    expect(errors.some((e) => e.field === "id" && e.message.includes("Duplicate"))).toBe(true);
  });

  it("detects missing edge source", () => {
    const diagram: Diagram = {
      pages: [
        {
          name: "P1",
          id: "p1",
          cells: [
            { id: "e1", type: "edge", value: "", parent: "1", style: "" },
          ],
        },
      ],
    };
    const errors = validateDiagram(diagram);
    expect(errors.some((e) => e.field === "source")).toBe(true);
  });

  it("detects missing edge target", () => {
    const diagram: Diagram = {
      pages: [
        {
          name: "P1",
          id: "p1",
          cells: [
            { id: "e1", type: "edge", value: "", parent: "1", style: "", source: "a" },
          ],
        },
      ],
    };
    const errors = validateDiagram(diagram);
    expect(errors.some((e) => e.field === "target")).toBe(true);
  });

  it("detects missing cell id", () => {
    const diagram: Diagram = {
      pages: [
        {
          name: "P1",
          id: "p1",
          cells: [
            { id: "", type: "vertex", value: "Bad", parent: "1", style: "" },
          ],
        },
      ],
    };
    const errors = validateDiagram(diagram);
    expect(errors.some((e) => e.field === "id")).toBe(true);
  });

  it("detects invalid cell type", () => {
    const diagram: Diagram = {
      pages: [
        {
          name: "P1",
          id: "p1",
          cells: [
            { id: "x", type: "bogus" as any, value: "", parent: "1", style: "" },
          ],
        },
      ],
    };
    const errors = validateDiagram(diagram);
    expect(errors.some((e) => e.field === "type")).toBe(true);
  });

  it("detects missing parent", () => {
    const diagram: Diagram = {
      pages: [
        {
          name: "P1",
          id: "p1",
          cells: [
            { id: "x", type: "vertex", value: "", parent: "", style: "" },
          ],
        },
      ],
    };
    const errors = validateDiagram(diagram);
    expect(errors.some((e) => e.field === "parent")).toBe(true);
  });

  it("detects non-positive geometry dimensions", () => {
    const diagram: Diagram = {
      pages: [
        {
          name: "P1",
          id: "p1",
          cells: [
            {
              id: "x",
              type: "vertex",
              value: "",
              parent: "1",
              style: "",
              geometry: { w: 0, h: -5 },
            },
          ],
        },
      ],
    };
    const errors = validateDiagram(diagram);
    expect(errors.some((e) => e.field === "geometry.w")).toBe(true);
    expect(errors.some((e) => e.field === "geometry.h")).toBe(true);
  });
});

// ── buildDrawioXML edge cases ────────────────────────────────

describe("buildDrawioXML edge cases", () => {
  it("handles diagram with no pages", () => {
    const xml = buildDrawioXML({ pages: [] });
    expect(xml).toContain("<?xml");
    expect(xml).toContain("<mxfile");
  });

  it("writes edge with source/target attributes", () => {
    const diagram: Diagram = {
      pages: [
        {
          name: "P1",
          id: "p1",
          cells: [
            { id: "a", type: "vertex", value: "A", parent: "1", style: "" },
            { id: "b", type: "vertex", value: "B", parent: "1", style: "" },
            { id: "e", type: "edge", value: "", parent: "1", style: "endArrow=classic;", source: "a", target: "b" },
          ],
        },
      ],
    };
    const xml = buildDrawioXML(diagram);
    expect(xml).toContain('source="a"');
    expect(xml).toContain('target="b"');
    expect(xml).toContain('edge="1"');
  });
});
