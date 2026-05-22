# drawio-mcp-server

MCP server for programmatic draw.io file operations — read, write, validate, and manipulate .drawio diagrams via the Model Context Protocol.

## Architecture

```
MCP Client (Claude Code)
  │  JSON-RPC over stdio
  ▼
index.ts (MCP server — 6 tools)
  │
  ▼
drawio-parser.ts (core logic)
  ├── parseDrawioXML()   XML → Diagram JSON
  ├── buildDrawioXML()   Diagram JSON → XML
  └── validateDiagram()  structural validation
```

- **Transport**: stdio (file descriptor I/O, no network)
- **Parser**: `fast-xml-parser` for XML↔JSON roundtripping
- **Validation**: Zod for tool parameter schemas; custom structural validation for diagram integrity

## Project Structure

```
src/
  index.ts           MCP server entry point, tool definitions
  drawio-parser.ts   XML parsing, Diagram building, validation
dist/                Compiled JS output (tsc)
```

## Build & Run

```bash
npm install
npm run build        # tsc → dist/
npm start            # node dist/index.js
npm run dev          # build + start
```

## MCP Configuration (Claude Code)

Add to `~/.claude/claude_desktop_config.json` or project `.mcp.json`:

```json
{
  "mcpServers": {
    "drawio": {
      "command": "node",
      "args": ["C:/Projects/drawio-mcp/dist/index.js"]
    }
  }
}
```

## Tools

| Tool | Description |
|------|-------------|
| `read_drawio` | Parse .drawio file → Diagram JSON with summary |
| `write_drawio` | Diagram JSON → .drawio file (validates first) |
| `add_cells` | Insert cells into existing .drawio file |
| `update_cells` | Partial update of cell fields by ID |
| `delete_cells` | Remove cells by ID (cascades to edges) |
| `validate_drawio` | Validate Diagram JSON or .drawio file path |
| `list_pages` | List pages with cell counts |

## Data Model

```
Diagram { pages: Page[] }
Page { name, id, cells: Cell[] }
Cell { id, type: "vertex"|"edge"|"layer", value, parent, style, geometry?, source?, target? }
Geometry { x?, y?, w?, h?, sourcePoint?, targetPoint? }
```
