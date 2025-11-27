# Multi-Server Integration Guide

## Overview

The `multi-server.ts` file demonstrates how to connect your MCP server to other MCP servers and use their tools/resources. This enables **server composition** - your server becomes an aggregator/orchestrator.

## Architecture

```
┌─────────────────────────────────────┐
│   Your MCP Server (Hub)             │
│   - Aggregates other servers        │
│   - Exposes unified interface       │
└──────┬──────────────┬───────────────┘
       │              │
       │              │
       ▼              ▼
┌──────────────┐  ┌──────────────┐
│ Filesystem   │  │  Memory      │
│ MCP Server   │  │  MCP Server  │
└──────────────┘  └──────────────┘
```

## Quick Start

### 1. Install External MCP Servers

```bash
# Install filesystem server (example)
npm install -g @modelcontextprotocol/server-filesystem

# Install memory server (example)
npm install -g @modelcontextprotocol/server-memory

# Or install locally in your project
npm install @modelcontextprotocol/server-filesystem @modelcontextprotocol/server-memory
```

### 2. Configure Connections

Edit `src/multi-server.ts` in the `initializeConnections()` function:

```typescript
async function initializeConnections() {
  // Connect to filesystem server
  await connectToMCPServer("filesystem", "npx", [
    "-y",
    "@modelcontextprotocol/server-filesystem",
    "/Users/your-username/Documents",
  ]);

  // Connect to memory server
  await connectToMCPServer("memory", "npx", [
    "-y",
    "@modelcontextprotocol/server-memory",
  ]);
}
```

### 3. Build and Run

```bash
# Build with multi-server support
npm run build

# Run the aggregator server
node build/multi-server.js

# Or test with Inspector
npx @modelcontextprotocol/inspector node build/multi-server.js
```

## Available Tools

Your hub server now exposes these tools to interact with connected servers:

### 1. `list_servers`

List all connected MCP servers.

```json
{}
```

**Response:**

```json
{
  "servers": [
    { "name": "filesystem", "connected": true },
    { "name": "memory", "connected": true }
  ]
}
```

---

### 2. `list_remote_tools`

List tools available from a connected server.

```json
{
  "serverName": "filesystem"
}
```

**Response:**

```json
{
  "serverName": "filesystem",
  "tools": [
    { "name": "read_file", "description": "Read file contents" },
    { "name": "write_file", "description": "Write to a file" },
    { "name": "list_directory", "description": "List directory contents" }
  ]
}
```

---

### 3. `call_remote_tool`

Execute a tool from a connected server.

```json
{
  "serverName": "filesystem",
  "toolName": "read_file",
  "arguments": {
    "path": "/Users/your-username/Documents/test.txt"
  }
}
```

**Response:**

```json
{
  "serverName": "filesystem",
  "toolName": "read_file",
  "result": [
    {
      "type": "text",
      "text": "File contents here..."
    }
  ]
}
```

---

### 4. `list_remote_resources`

List resources from a connected server.

```json
{
  "serverName": "filesystem"
}
```

---

### 5. `read_remote_resource`

Read a resource from a connected server.

```json
{
  "serverName": "filesystem",
  "uri": "file:///Users/your-username/Documents/test.txt"
}
```

## Real-World Examples

### Example 1: Read File from Filesystem Server

```typescript
// In your AI workflow:
// 1. List tools from filesystem server
const tools = await callTool("list_remote_tools", {
  serverName: "filesystem",
});

// 2. Read a file
const fileContent = await callTool("call_remote_tool", {
  serverName: "filesystem",
  toolName: "read_file",
  arguments: { path: "/path/to/file.txt" },
});
```

### Example 2: Store Data in Memory Server

```typescript
// Store data
await callTool("call_remote_tool", {
  serverName: "memory",
  toolName: "store_memory",
  arguments: {
    key: "user_preference",
    value: "dark_mode",
  },
});

// Retrieve data later
const data = await callTool("call_remote_tool", {
  serverName: "memory",
  toolName: "recall_memory",
  arguments: { key: "user_preference" },
});
```

### Example 3: Chain Multiple Servers

```typescript
// Read file from filesystem
const code = await callTool("call_remote_tool", {
  serverName: "filesystem",
  toolName: "read_file",
  arguments: { path: "/project/src/index.ts" },
});

// Store it in memory for analysis
await callTool("call_remote_tool", {
  serverName: "memory",
  toolName: "store_memory",
  arguments: {
    key: "current_code",
    value: code,
  },
});

// Use your hub's own tool to analyze it
const review = await callTool("review_code", {
  code: code,
});
```

## Connecting to Popular MCP Servers

### Filesystem Server

```typescript
await connectToMCPServer("filesystem", "npx", [
  "-y",
  "@modelcontextprotocol/server-filesystem",
  "/allowed/path",
]);
```

**Tools:**

- `read_file` - Read file contents
- `write_file` - Write to files
- `create_directory` - Create directories
- `list_directory` - List directory contents
- `move_file` - Move/rename files
- `search_files` - Search for files

---

### Memory Server

```typescript
await connectToMCPServer("memory", "npx", [
  "-y",
  "@modelcontextprotocol/server-memory",
]);
```

**Tools:**

- `store_memory` - Store key-value pairs
- `recall_memory` - Retrieve stored values
- `list_memories` - List all stored keys

---

### GitHub Server

```bash
# Install
npm install -g @modelcontextprotocol/server-github

# Set token
export GITHUB_PERSONAL_ACCESS_TOKEN=your_token
```

```typescript
await connectToMCPServer("github", "npx", [
  "-y",
  "@modelcontextprotocol/server-github",
]);
```

**Tools:**

- `create_or_update_file` - Manage files in repos
- `search_repositories` - Search GitHub
- `create_issue` - Create issues
- `create_pull_request` - Create PRs

---

### Git Server

```typescript
await connectToMCPServer("git", "npx", [
  "-y",
  "@modelcontextprotocol/server-git",
  "/path/to/repo",
]);
```

**Tools:**

- `git_status` - Check status
- `git_log` - View history
- `git_diff` - See changes
- `git_commit` - Make commits

---

### Brave Search

```bash
export BRAVE_API_KEY=your_key
```

```typescript
await connectToMCPServer("brave-search", "npx", [
  "-y",
  "@modelcontextprotocol/server-brave-search",
]);
```

**Tools:**

- `brave_web_search` - Search the web
- `brave_local_search` - Local business search

---

## Advanced Patterns

### Pattern 1: Tool Orchestration

Create a meta-tool that coordinates multiple remote tools:

```typescript
server.registerTool(
  "analyze_project",
  {
    title: "Analyze Project",
    description: "Read project files and generate analysis",
    inputSchema: z.object({
      projectPath: z.string(),
    }),
    outputSchema: z.object({
      analysis: z.string(),
    }),
  },
  async ({ projectPath }) => {
    // 1. List files
    const filesClient = connectedServers.get("filesystem");
    const files = await filesClient.callTool({
      name: "list_directory",
      arguments: { path: projectPath },
    });

    // 2. Read each file
    const contents = [];
    for (const file of files) {
      const content = await filesClient.callTool({
        name: "read_file",
        arguments: { path: file.path },
      });
      contents.push(content);
    }

    // 3. Analyze (your logic here)
    const analysis = `Found ${files.length} files...`;

    return {
      content: [{ type: "text", text: analysis }],
      structuredContent: { analysis },
    };
  }
);
```

### Pattern 2: Conditional Server Selection

```typescript
server.registerTool(
  "smart_search",
  {
    title: "Smart Search",
    description: "Search locally first, then web if not found",
    inputSchema: z.object({
      query: z.string(),
    }),
    outputSchema: z.object({
      results: z.any(),
    }),
  },
  async ({ query }) => {
    // Try local filesystem first
    const fsClient = connectedServers.get("filesystem");
    if (fsClient) {
      const localResults = await fsClient.callTool({
        name: "search_files",
        arguments: { pattern: query },
      });

      if (localResults.length > 0) {
        return {
          content: localResults,
          structuredContent: { results: localResults },
        };
      }
    }

    // Fall back to web search
    const braveClient = connectedServers.get("brave-search");
    if (braveClient) {
      const webResults = await braveClient.callTool({
        name: "brave_web_search",
        arguments: { query },
      });
      return {
        content: webResults,
        structuredContent: { results: webResults },
      };
    }

    throw new Error("No search servers available");
  }
);
```

### Pattern 3: Caching Remote Calls

```typescript
const toolCallCache = new Map<string, { result: any; timestamp: number }>();
const CACHE_TTL = 5 * 60 * 1000; // 5 minutes

server.registerTool(
  "cached_remote_call",
  {
    title: "Cached Remote Call",
    description: "Call remote tool with caching",
    inputSchema: z.object({
      serverName: z.string(),
      toolName: z.string(),
      arguments: z.record(z.any()),
    }),
    outputSchema: z.object({ result: z.any(), fromCache: z.boolean() }),
  },
  async ({ serverName, toolName, arguments: args }) => {
    const cacheKey = `${serverName}:${toolName}:${JSON.stringify(args)}`;
    const cached = toolCallCache.get(cacheKey);

    if (cached && Date.now() - cached.timestamp < CACHE_TTL) {
      return {
        content: cached.result,
        structuredContent: { result: cached.result, fromCache: true },
      };
    }

    const client = connectedServers.get(serverName);
    const result = await client.callTool({ name: toolName, arguments: args });

    toolCallCache.set(cacheKey, {
      result: result.content,
      timestamp: Date.now(),
    });

    return {
      content: result.content,
      structuredContent: { result: result.content, fromCache: false },
    };
  }
);
```

## Testing in Inspector

1. Start your hub server:

```bash
npx @modelcontextprotocol/inspector node build/multi-server.js
```

2. Test the flow:

   - Call `list_servers` - see what's connected
   - Call `list_remote_tools` with `{"serverName": "filesystem"}`
   - Call `call_remote_tool` to execute a remote tool

3. Watch the terminal for connection logs:

```
[Hub] Connecting to filesystem...
[Hub] Connected to filesystem
[Hub] Initialized with 1 server(s)
```

## Troubleshooting

### Server won't connect

- Check the command/path is correct
- Ensure the server binary is installed
- Check environment variables (API keys, etc.)
- Look for errors in terminal output

### Tool call fails

- Verify tool name with `list_remote_tools`
- Check argument schema matches
- Ensure required permissions/config exist

### Performance issues

- Implement caching (see Pattern 3)
- Connect on-demand instead of at startup
- Use connection pooling for multiple clients

## Next Steps

1. **Add your own servers** - Connect to custom MCP servers you build
2. **Build orchestration tools** - Create meta-tools that coordinate multiple servers
3. **Implement smart routing** - Route requests to appropriate servers automatically
4. **Add monitoring** - Track tool usage, latency, errors across servers

Check `/Users/sampritidas/workspace/TypeScript/MCP_Spike/LEARNING_PATH.md` Section 3.3 for more advanced patterns!
