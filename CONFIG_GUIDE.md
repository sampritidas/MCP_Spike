# Dynamic MCP Server Configuration

Your hub now reads from `mcp_servers.json` to automatically connect to external MCP servers!

## How It Works

1. **Edit `mcp_servers.json`** - Add any MCP server you want
2. **Set `enabled: true`** - Only enabled servers connect
3. **Build & Run** - `npm run build` then restart Inspector
4. **Use the tools** - All tools from connected servers are available via `call_remote_tool`

## Configuration Format

```json
{
  "servers": [
    {
      "name": "server-name",
      "command": "npx",
      "args": ["-y", "@package/server-name", "...args"],
      "enabled": true
    }
  ]
}
```

## Example: Add Popular MCP Servers

### 1. Filesystem Server

```json
{
  "name": "filesystem",
  "command": "npx",
  "args": [
    "-y",
    "@modelcontextprotocol/server-filesystem",
    "/Users/sampritidas/Documents"
  ],
  "enabled": true
}
```

**Install:** `npm install -g @modelcontextprotocol/server-filesystem`

**Tools:** `read_file`, `write_file`, `create_directory`, `list_directory`, `search_files`

---

### 2. Memory Server (Knowledge Graph)

```json
{
  "name": "memory",
  "command": "npx",
  "args": ["-y", "@modelcontextprotocol/server-memory"],
  "enabled": true
}
```

**Install:** `npm install -g @modelcontextprotocol/server-memory`

**Tools:** `create_entities`, `create_relations`, `search_nodes`, `read_graph`

---

### 3. Everything Demo Server

```json
{
  "name": "everything",
  "command": "npx",
  "args": ["-y", "@modelcontextprotocol/server-everything"],
  "enabled": true
}
```

**Install:** `npm install -g @modelcontextprotocol/server-everything`

**Tools:** `add`, `longRunningOperation`, `sampleLLM`

---

### 4. GitHub Server

```json
{
  "name": "github",
  "command": "npx",
  "args": ["-y", "@modelcontextprotocol/server-github"],
  "enabled": true
}
```

**Setup:**

```bash
npm install -g @modelcontextprotocol/server-github
export GITHUB_PERSONAL_ACCESS_TOKEN=your_token_here
```

**Tools:** `create_or_update_file`, `search_repositories`, `create_issue`, `create_pull_request`

---

### 5. Brave Search

```json
{
  "name": "brave-search",
  "command": "npx",
  "args": ["-y", "@modelcontextprotocol/server-brave-search"],
  "enabled": true
}
```

**Setup:**

```bash
npm install -g @modelcontextprotocol/server-brave-search
export BRAVE_API_KEY=your_api_key_here
```

**Tools:** `brave_web_search`, `brave_local_search`

---

## Step 2: Adding Your Own API Integrations

Want to add **Google API, Microsoft API, or any REST API**? Here's how:

### Add a Custom Tool to Your Hub

Edit `src/multi-server.ts` and add a tool that calls an external API:

```typescript
server.registerTool(
  "google_search",
  {
    title: "Google Custom Search",
    description: "Search using Google Custom Search API",
    inputSchema: z.object({
      query: z.string(),
      num: z.number().optional().default(10),
    }),
    outputSchema: z.object({
      results: z.array(z.any()),
    }),
  },
  async ({ query, num }: { query: string; num?: number }) => {
    // Call Google Custom Search API
    const apiKey = process.env.GOOGLE_API_KEY;
    const searchEngineId = process.env.GOOGLE_SEARCH_ENGINE_ID;

    const url = `https://www.googleapis.com/customsearch/v1?key=${apiKey}&cx=${searchEngineId}&q=${encodeURIComponent(
      query
    )}&num=${num}`;

    const response = await fetch(url);
    const data = await response.json();

    const output = {
      results: data.items || [],
    };

    return {
      content: [
        {
          type: "text",
          text: JSON.stringify(output, null, 2),
        },
      ],
      structuredContent: output,
    };
  }
);
```

### Set Environment Variables

```bash
export GOOGLE_API_KEY=your_google_api_key
export GOOGLE_SEARCH_ENGINE_ID=your_search_engine_id
```

## Testing Your Setup

1. **Enable a server** in `mcp_servers.json` (set `enabled: true`)
2. **Install the server**: `npm install -g @package/server-name`
3. **Rebuild**: `npm run build`
4. **Restart Inspector**: Kill ports and run Inspector
5. **Call `list_servers`** - Should show your enabled servers
6. **Call `list_remote_tools`** with `{"serverName": "everything"}` - See available tools
7. **Call `call_remote_tool`** - Execute tools from the external server!

## Next Steps

- Try enabling `everything` server (already in config)
- Add your own API integrations as custom tools
- Mix local tools (weather, echo) with remote tools (filesystem, memory)
- Build complex workflows that chain multiple servers together
