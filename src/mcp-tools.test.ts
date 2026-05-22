import { describe, it, expect, beforeAll, afterAll } from "vitest";
import { spawn, ChildProcess } from "node:child_process";
import { resolve } from "node:path";
import { existsSync, mkdirSync, unlinkSync, readFileSync } from "node:fs";

const FIXTURES = resolve(__dirname, "__tests__", "fixtures");
const TMP = resolve(FIXTURES, "tmp");
const SAMPLE = resolve(FIXTURES, "sample.drawio");

// JSON-RPC client for the MCP server
let proc: ChildProcess;
let requestId = 0;
const pending = new Map<number, { resolve: (v: any) => void; reject: (e: Error) => void }>();
let buffer = "";

function call(method: string, params: Record<string, unknown>): Promise<any> {
  const id = ++requestId;
  const msg = JSON.stringify({ jsonrpc: "2.0", method, params, id }) + "\n";
  return new Promise((resolve, reject) => {
    pending.set(id, { resolve, reject });
    proc.stdin!.write(msg);
  });
}

beforeAll(async () => {
  // Ensure tmp dir
  if (!existsSync(TMP)) mkdirSync(TMP, { recursive: true });

  proc = spawn("node", [resolve(__dirname, "..", "dist", "index.js")], {
    stdio: ["pipe", "pipe", "pipe"],
  });

  // Collect response lines
  proc.stdout!.on("data", (chunk: Buffer) => {
    buffer += chunk.toString();
    const lines = buffer.split("\n");
    buffer = lines.pop() ?? "";
    for (const line of lines) {
      if (!line.trim()) continue;
      try {
        const msg = JSON.parse(line);
        if (msg.id !== undefined && pending.has(msg.id)) {
          pending.get(msg.id)!.resolve(msg);
          pending.delete(msg.id);
        }
      } catch {
        // skip parse errors (stderr-like output)
      }
    }
  });

  proc.stderr!.on("data", () => {
    // suppress server log output in tests
  });

  // Initialize
  await call("initialize", {
    protocolVersion: "2025-03-26",
    capabilities: {},
    clientInfo: { name: "vitest", version: "1.0" },
  });
  // Send initialized notification
  proc.stdin!.write(
    JSON.stringify({ jsonrpc: "2.0", method: "notifications/initialized", params: {} }) + "\n"
  );

  // Give the server a moment
  await new Promise((r) => setTimeout(r, 100));
}, 15000);

afterAll(() => {
  proc?.kill();
  // Cleanup tmp files
  if (existsSync(TMP)) {
    try {
      const files = [resolve(TMP, "roundtrip.drawio"), resolve(TMP, "write_test.drawio"), resolve(TMP, "add_cells_test.drawio")];
      for (const f of files) {
        if (existsSync(f)) unlinkSync(f);
      }
    } catch { /* ignore */ }
  }
});

// ── Tools tests ─────────────────────────────────────────────

describe("MCP Tools", () => {
  // ── list_pages ──

  it("list_pages returns pages with counts", async () => {
    const res = await call("tools/call", {
      name: "list_pages",
      arguments: { path: SAMPLE },
    });

    const data = JSON.parse(res.result.content[0].text);
    expect(data.pages).toHaveLength(1);
    expect(data.pages[0].name).toBe("Page-1");
    expect(data.pages[0].vertices).toBe(2);
    expect(data.pages[0].edges).toBe(1);
  });

  // ── read_drawio ──

  it("read_drawio returns diagram and summary", async () => {
    const res = await call("tools/call", {
      name: "read_drawio",
      arguments: { path: SAMPLE },
    });

    const data = JSON.parse(res.result.content[0].text);
    expect(data.diagram.pages).toHaveLength(1);
    expect(data.summary).toBeDefined();
    expect(data.summary[0].vertices).toBe(2);
  });

  it("read_drawio returns error for missing file", async () => {
    const res = await call("tools/call", {
      name: "read_drawio",
      arguments: { path: "/nonexistent/file.drawio" },
    });

    const data = JSON.parse(res.result.content[0].text);
    expect(data.error).toContain("File not found");
  });

  // ── validate_drawio (file) ──

  it("validate_drawio passes for valid file", async () => {
    const res = await call("tools/call", {
      name: "validate_drawio",
      arguments: { source: SAMPLE },
    });

    const data = JSON.parse(res.result.content[0].text);
    expect(data.ok).toBe(true);
  });

  // ── validate_drawio (JSON) ──

  it("validate_drawio detects invalid JSON — missing id", async () => {
    const diagram = { pages: [{ name: "P1", id: "p1", cells: [{ type: "vertex", value: "Bad", parent: "1", style: "" }] }] };
    const res = await call("tools/call", {
      name: "validate_drawio",
      arguments: { source: JSON.stringify(diagram) },
    });

    const data = JSON.parse(res.result.content[0].text);
    expect(data.ok).toBeUndefined();
    expect(data.errors).toBeDefined();
    expect(data.errors.some((e: any) => e.field === "id")).toBe(true);
  });

  it("validate_drawio detects duplicate IDs", async () => {
    const diagram = {
      pages: [{
        name: "P1", id: "p1",
        cells: [
          { id: "a", type: "vertex", value: "One", parent: "1", style: "" },
          { id: "a", type: "vertex", value: "Two", parent: "1", style: "" },
        ],
      }],
    };
    const res = await call("tools/call", {
      name: "validate_drawio",
      arguments: { source: JSON.stringify(diagram) },
    });

    const data = JSON.parse(res.result.content[0].text);
    expect(data.errors.some((e: any) => e.message.includes("Duplicate"))).toBe(true);
  });

  it("validate_drawio detects edge without source", async () => {
    const diagram = {
      pages: [{
        name: "P1", id: "p1",
        cells: [{ id: "e1", type: "edge", value: "", parent: "1", style: "" }],
      }],
    };
    const res = await call("tools/call", {
      name: "validate_drawio",
      arguments: { source: JSON.stringify(diagram) },
    });

    const data = JSON.parse(res.result.content[0].text);
    expect(data.errors.some((e: any) => e.field === "source")).toBe(true);
  });

  // ── write_drawio ──

  it("write_drawio creates a new file", async () => {
    const diagram = {
      pages: [{
        name: "TestWrite", id: "tw1",
        cells: [
          { id: "n1", type: "vertex", value: "Written", parent: "1", style: "rounded=1;fillColor=#ccccff;", geometry: { x: 100, y: 100, w: 180, h: 60 } },
          { id: "n2", type: "vertex", value: "Second", parent: "1", style: "rounded=1;fillColor=#ffcccc;", geometry: { x: 100, y: 250, w: 120, h: 50 } },
        ],
      }],
    };
    const outPath = resolve(TMP, "write_test.drawio");

    const res = await call("tools/call", {
      name: "write_drawio",
      arguments: { path: outPath, diagram: JSON.stringify(diagram) },
    });

    const data = JSON.parse(res.result.content[0].text);
    expect(data.ok).toBe(true);
    expect(data.cellsWritten).toBe(2);
    expect(existsSync(outPath)).toBe(true);
  });

  it("write_drawio rejects invalid diagram", async () => {
    const bad = {
      pages: [{ name: "Bad", id: "b1", cells: [{ id: "b1", type: "edge", value: "", parent: "1", style: "" }] }],
    };
    const outPath = resolve(TMP, "write_bad.drawio");

    const res = await call("tools/call", {
      name: "write_drawio",
      arguments: { path: outPath, diagram: JSON.stringify(bad) },
    });

    const data = JSON.parse(res.result.content[0].text);
    expect(data.error).toContain("Validation failed");
  });

  // ── add_cells ──

  it("add_cells inserts new cells", async () => {
    const srcPath = resolve(TMP, "add_cells_test.drawio");
    // Start with a copy of the write output
    readFileSync(SAMPLE); // ensure we have the fixture

    // Write a base file first
    const diagram = {
      pages: [{ name: "AddTest", id: "at1", cells: [{ id: "base1", type: "vertex", value: "Base", parent: "1", style: "", geometry: { x: 0, y: 0, w: 50, h: 50 } }] }],
    };

    await call("tools/call", {
      name: "write_drawio",
      arguments: { path: srcPath, diagram: JSON.stringify(diagram) },
    });

    // Now add cells
    const res = await call("tools/call", {
      name: "add_cells",
      arguments: {
        path: srcPath,
        cells: JSON.stringify([
          { id: "new1", type: "vertex", value: "Added", parent: "1", style: "rounded=1;fillColor=#ffaaaa;", geometry: { x: 100, y: 0, w: 80, h: 40 } },
        ]),
      },
    });

    const data = JSON.parse(res.result.content[0].text);
    expect(data.ok).toBe(true);
    expect(data.added).toBe(1);
    expect(data.total).toBe(2);
  });

  it("add_cells rejects duplicate cell IDs", async () => {
    const srcPath = resolve(TMP, "add_cells_test.drawio");
    const res = await call("tools/call", {
      name: "add_cells",
      arguments: {
        path: srcPath,
        cells: JSON.stringify([{ id: "base1", type: "vertex", value: "Dup", parent: "1", style: "" }]),
      },
    });

    const data = JSON.parse(res.result.content[0].text);
    expect(data.error).toContain("already exists");
  });

  // ── update_cells ──

  it("update_cells modifies existing cells", async () => {
    const srcPath = resolve(TMP, "add_cells_test.drawio");
    const res = await call("tools/call", {
      name: "update_cells",
      arguments: {
        path: srcPath,
        updates: JSON.stringify([
          { id: "base1", value: "Updated!", style: "fillColor=#aaffaa;" },
        ]),
      },
    });

    const data = JSON.parse(res.result.content[0].text);
    expect(data.ok).toBe(true);
    expect(data.updated).toContain("base1");
  });

  it("update_cells errors on non-existent cell", async () => {
    const srcPath = resolve(TMP, "add_cells_test.drawio");
    const res = await call("tools/call", {
      name: "update_cells",
      arguments: {
        path: srcPath,
        updates: JSON.stringify([{ id: "no-such-cell", value: "Ghost" }]),
      },
    });

    const data = JSON.parse(res.result.content[0].text);
    expect(data.error).toContain("Cell not found");
  });

  // ── delete_cells ──

  it("delete_cells removes cells and returns removed count", async () => {
    const srcPath = resolve(TMP, "add_cells_test.drawio");
    const res = await call("tools/call", {
      name: "delete_cells",
      arguments: {
        path: srcPath,
        ids: JSON.stringify(["new1"]),
      },
    });

    const data = JSON.parse(res.result.content[0].text);
    expect(data.ok).toBe(true);
    expect(data.removed).toBe(1);
    expect(data.remaining).toBe(1);
  });

  // ── missing file errors ──

  it("returns error for missing file across tools", async () => {
    const res = await call("tools/call", {
      name: "list_pages",
      arguments: { path: "/nonexistent/test.drawio" },
    });
    const data = JSON.parse(res.result.content[0].text);
    expect(data.error).toContain("File not found");
  });
});
