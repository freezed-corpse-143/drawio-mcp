# drawio-mcp-server

MCP (Model Context Protocol) server for programmatic draw.io file operations. Parse, create, validate, and manipulate `.drawio` diagrams — designed for use with Claude Code and other MCP-compatible AI tools.

## Features

- **Read** .drawio files into compact JSON (no raw XML noise)
- **Write** Diagram JSON back to valid .drawio XML files
- **CRUD** operations for cells (vertices, edges) with validation
- **Validate** diagram integrity — duplicate IDs, missing edge endpoints, geometry checks
- **6 MCP tools** with Zod-typed parameters

## Quick Start

```bash
npm install
npm run build
npm start          # starts on stdio
```

## MCP Configuration

### Claude Code (`.mcp.json` in project root)

```json
{
  "mcpServers": {
    "drawio": {
      "command": "node",
      "args": ["dist/index.js"]
    }
  }
}
```

Or in `~/.claude/claude_desktop_config.json` with an absolute path.

## Tools Reference

### `read_drawio`

Parse a .drawio file into structured JSON.

```
path: string   # Absolute path to .drawio file
```

Returns `{ diagram, summary }` — diagram contains pages with cells; summary gives per-page vertex/edge counts.

### `write_drawio`

Write a Diagram JSON to a new .drawio file. Validates all cells before writing.

```
path: string     # Output file path
diagram: string  # JSON string of Diagram object
```

### `add_cells`

Insert new cells into an existing .drawio file.

```
path: string      # Target .drawio file
cells: string     # JSON array of Cell objects
page?: string     # Page ID (default: first page)
```

### `update_cells`

Update existing cells by ID (partial merge — only provided fields change).

```
path: string      # Target .drawio file
updates: string   # JSON array of {id, ...fields}
page?: string     # Page ID
```

### `delete_cells`

Remove cells by ID. Also removes edges referencing deleted cells.

```
path: string      # Target .drawio file
ids: string       # JSON array of cell IDs
page?: string     # Page ID
```

### `validate_drawio`

Validate a diagram structure — accepts either a .drawio file path or a Diagram JSON string.

```
source: string    # File path (.drawio) or JSON string
```

### `list_pages`

List all pages in a .drawio file with cell counts.

```
path: string      # Target .drawio file
```

## Data Model

```typescript
interface Diagram { pages: Page[] }
interface Page { name: string; id: string; cells: Cell[] }
interface Cell {
  id: string
  type: "vertex" | "edge" | "layer"
  value: string
  parent: string
  style: string
  geometry?: { x?: number; y?: number; w?: number; h?: number; sourcePoint?: Point; targetPoint?: Point }
  source?: string   // edge only
  target?: string   // edge only
}
```

## Development

```bash
npm run build     # TypeScript → dist/
npm run dev       # build + start
npx vitest run    # run tests
```

## License

MIT
