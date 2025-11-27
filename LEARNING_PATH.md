# MCP Server Learning Path

Your server is working! Now let's build on it with progressively complex features.

## 🎯 Level 1: Enhance Existing Features

### 1.1 Add More Tools

**Exercise**: Create tools that do meaningful work

```typescript
// File operations tool
server.registerTool(
  "read_file",
  {
    title: "Read File",
    description: "Read contents of a file from disk",
    inputSchema: z.object({
      path: z.string().describe("Absolute file path"),
    }),
    outputSchema: z.object({
      content: z.string(),
      size: z.number(),
    }),
  },
  async ({ path }: { path: string }) => {
    const fs = await import("fs/promises");
    const content = await fs.readFile(path, "utf-8");
    const stats = await fs.stat(path);
    const output = { content, size: stats.size };
    return {
      content: [{ type: "text", text: JSON.stringify(output) }],
      structuredContent: output,
    };
  }
);

// HTTP fetch tool
server.registerTool(
  "fetch_url",
  {
    title: "Fetch URL",
    description: "Fetch content from a URL",
    inputSchema: z.object({
      url: z.string().url(),
      method: z.enum(["GET", "POST"]).optional().default("GET"),
    }),
    outputSchema: z.object({
      status: z.number(),
      body: z.string(),
    }),
  },
  async ({ url, method }: { url: string; method?: string }) => {
    const response = await fetch(url, { method: method || "GET" });
    const body = await response.text();
    const output = { status: response.status, body };
    return {
      content: [{ type: "text", text: JSON.stringify(output) }],
      structuredContent: output,
    };
  }
);

// Date/time tool
server.registerTool(
  "current_time",
  {
    title: "Current Time",
    description: "Get current time in various formats",
    inputSchema: z.object({
      timezone: z.string().optional().default("UTC"),
      format: z.enum(["iso", "unix", "human"]).optional().default("iso"),
    }),
    outputSchema: z.object({
      time: z.string(),
      timezone: z.string(),
    }),
  },
  async ({ timezone, format }: { timezone?: string; format?: string }) => {
    const now = new Date();
    let timeStr: string;

    switch (format) {
      case "unix":
        timeStr = Math.floor(now.getTime() / 1000).toString();
        break;
      case "human":
        timeStr = now.toLocaleString("en-US", { timeZone: timezone || "UTC" });
        break;
      default:
        timeStr = now.toISOString();
    }

    const output = { time: timeStr, timezone: timezone || "UTC" };
    return {
      content: [{ type: "text", text: JSON.stringify(output) }],
      structuredContent: output,
    };
  }
);
```

**Learning Goals**:

- Understanding async operations in tools
- Error handling in tool implementations
- Using external Node.js APIs (fs, fetch)

---

### 1.2 Create Dynamic Resources

**Exercise**: Build resources that read from real data sources

```typescript
// File system resource
server.registerResource(
  "file",
  new ResourceTemplate("file://{path}", { list: undefined }),
  {
    title: "File Content",
    description: "Read file contents as a resource",
    mimeType: "text/plain",
  },
  async (uri, variables) => {
    const fs = await import("fs/promises");
    const filePath = variables.path as string;
    const content = await fs.readFile(filePath, "utf-8");
    return {
      contents: [
        {
          uri: uri.href,
          text: content,
          mimeType: "text/plain",
        },
      ],
    };
  }
);

// Project structure resource
server.registerResource(
  "project_structure",
  "project://structure",
  {
    title: "Project Structure",
    description: "Current project's directory tree",
    mimeType: "text/plain",
  },
  async (uri) => {
    const fs = await import("fs/promises");
    const path = await import("path");

    async function getTree(dir: string, prefix = ""): Promise<string> {
      const entries = await fs.readdir(dir, { withFileTypes: true });
      let tree = "";

      for (const entry of entries) {
        if (entry.name.startsWith(".")) continue; // Skip hidden
        tree += `${prefix}${entry.isDirectory() ? "📁" : "📄"} ${entry.name}\n`;

        if (entry.isDirectory()) {
          const subPath = path.join(dir, entry.name);
          tree += await getTree(subPath, prefix + "  ");
        }
      }
      return tree;
    }

    const structure = await getTree(process.cwd());
    return {
      contents: [
        {
          uri: uri.href,
          text: structure,
          mimeType: "text/plain",
        },
      ],
    };
  }
);

// Environment variables resource
server.registerResource(
  "env",
  new ResourceTemplate("env://{variable}", { list: undefined }),
  {
    title: "Environment Variable",
    description: "Read environment variables",
  },
  async (uri, variables) => {
    const varName = variables.variable as string;
    const value = process.env[varName] || "(not set)";
    return {
      contents: [
        {
          uri: uri.href,
          text: `${varName}=${value}`,
        },
      ],
    };
  }
);
```

**Learning Goals**:

- Resource templates with variables
- Static vs dynamic resources
- MIME types and content negotiation

---

### 1.3 Advanced Prompts

**Exercise**: Create prompts with complex templates

```typescript
// Git commit message prompt
server.registerPrompt(
  "git_commit",
  {
    title: "Git Commit Message",
    description: "Generate conventional commit message from changes",
    argsSchema: {
      type: z.enum(["feat", "fix", "docs", "refactor", "test"]),
      scope: z.string().optional(),
      changes: z.string(),
    },
  },
  ({
    type,
    scope,
    changes,
  }: {
    type: string;
    scope?: string;
    changes: string;
  }) => ({
    messages: [
      {
        role: "user",
        content: {
          type: "text",
          text: `Generate a conventional commit message with:
Type: ${type}
${scope ? `Scope: ${scope}` : ""}
Changes: ${changes}

Follow the format: ${type}${scope ? `(${scope})` : ""}: <description>

<detailed explanation if needed>`,
        },
      },
    ],
  })
);

// Documentation generator prompt
server.registerPrompt(
  "generate_docs",
  {
    title: "Generate Documentation",
    description: "Generate documentation for code",
    argsSchema: {
      code: z.string(),
      style: z.enum(["JSDoc", "TSDoc", "Markdown"]).optional().default("JSDoc"),
    },
  },
  ({ code, style }: { code: string; style?: string }) => ({
    messages: [
      {
        role: "user",
        content: {
          type: "text",
          text: `Generate ${style || "JSDoc"} documentation for this code:

\`\`\`typescript
${code}
\`\`\`

Include:
- Brief description
- Parameter descriptions
- Return value description
- Usage examples
- Any important notes or warnings`,
        },
      },
    ],
  })
);
```

**Learning Goals**:

- Multi-parameter prompts
- Optional vs required arguments
- Prompt composition patterns

---

## 🚀 Level 2: Stateful Server Features

### 2.1 Add Server State

**Exercise**: Maintain state across tool calls

```typescript
// In-memory key-value store
const store = new Map<string, any>();

server.registerTool(
  "store_set",
  {
    title: "Store Value",
    description: "Store a value with a key",
    inputSchema: z.object({
      key: z.string(),
      value: z.any(),
    }),
    outputSchema: z.object({ success: z.boolean() }),
  },
  async ({ key, value }: { key: string; value: any }) => {
    store.set(key, value);
    const output = { success: true };
    return {
      content: [{ type: "text", text: JSON.stringify(output) }],
      structuredContent: output,
    };
  }
);

server.registerTool(
  "store_get",
  {
    title: "Get Value",
    description: "Retrieve a stored value",
    inputSchema: z.object({ key: z.string() }),
    outputSchema: z.object({
      key: z.string(),
      value: z.any(),
      found: z.boolean(),
    }),
  },
  async ({ key }: { key: string }) => {
    const found = store.has(key);
    const value = store.get(key);
    const output = { key, value, found };
    return {
      content: [{ type: "text", text: JSON.stringify(output) }],
      structuredContent: output,
    };
  }
);

server.registerTool(
  "store_list",
  {
    title: "List Keys",
    description: "List all stored keys",
    inputSchema: z.object({}),
    outputSchema: z.object({
      keys: z.array(z.string()),
      count: z.number(),
    }),
  },
  async () => {
    const keys = Array.from(store.keys());
    const output = { keys, count: keys.length };
    return {
      content: [{ type: "text", text: JSON.stringify(output) }],
      structuredContent: output,
    };
  }
);
```

**Learning Goals**:

- Persistent state management
- Tool composition (one tool's output feeds another)
- Session vs global state

---

### 2.2 Add Notifications

**Exercise**: Send progress updates during long operations

```typescript
server.registerTool(
  "long_operation",
  {
    title: "Long Operation",
    description: "Simulate a long-running task with progress",
    inputSchema: z.object({
      steps: z.number().min(1).max(10),
    }),
    outputSchema: z.object({
      completed: z.boolean(),
      totalSteps: z.number(),
    }),
  },
  async ({ steps }: { steps: number }) => {
    for (let i = 1; i <= steps; i++) {
      // Send progress notification
      await server.server.sendLoggingMessage({
        level: "info",
        data: `Progress: ${i}/${steps} steps completed`,
      });

      // Simulate work
      await new Promise((resolve) => setTimeout(resolve, 1000));
    }

    const output = { completed: true, totalSteps: steps };
    return {
      content: [{ type: "text", text: JSON.stringify(output) }],
      structuredContent: output,
    };
  }
);
```

**Learning Goals**:

- Logging and notifications
- Long-running operations
- User feedback patterns

---

## 🔥 Level 3: Advanced Integration

### 3.1 Database Integration

**Exercise**: Connect to SQLite database

```bash
npm install better-sqlite3
npm install -D @types/better-sqlite3
```

```typescript
import Database from "better-sqlite3";

const db = new Database(":memory:"); // or './data.db' for persistent

// Initialize schema
db.exec(`
  CREATE TABLE IF NOT EXISTS notes (
    id INTEGER PRIMARY KEY AUTOINCREMENT,
    title TEXT NOT NULL,
    content TEXT,
    created_at DATETIME DEFAULT CURRENT_TIMESTAMP
  )
`);

server.registerTool(
  "note_create",
  {
    title: "Create Note",
    description: "Create a new note",
    inputSchema: z.object({
      title: z.string(),
      content: z.string(),
    }),
    outputSchema: z.object({
      id: z.number(),
      title: z.string(),
    }),
  },
  async ({ title, content }: { title: string; content: string }) => {
    const stmt = db.prepare("INSERT INTO notes (title, content) VALUES (?, ?)");
    const info = stmt.run(title, content);
    const output = { id: info.lastInsertRowid as number, title };
    return {
      content: [{ type: "text", text: JSON.stringify(output) }],
      structuredContent: output,
    };
  }
);

server.registerTool(
  "note_list",
  {
    title: "List Notes",
    description: "List all notes",
    inputSchema: z.object({}),
    outputSchema: z.object({
      notes: z.array(
        z.object({
          id: z.number(),
          title: z.string(),
          content: z.string(),
        })
      ),
    }),
  },
  async () => {
    const stmt = db.prepare("SELECT * FROM notes ORDER BY created_at DESC");
    const notes = stmt.all();
    const output = { notes };
    return {
      content: [{ type: "text", text: JSON.stringify(output) }],
      structuredContent: output,
    };
  }
);
```

**Learning Goals**:

- External library integration
- Database operations
- CRUD patterns in MCP

---

### 3.2 API Integration

**Exercise**: Connect to external APIs

```typescript
// GitHub API integration
server.registerTool(
  "github_repo_info",
  {
    title: "GitHub Repo Info",
    description: "Get information about a GitHub repository",
    inputSchema: z.object({
      owner: z.string(),
      repo: z.string(),
    }),
    outputSchema: z.object({
      name: z.string(),
      description: z.string(),
      stars: z.number(),
      language: z.string(),
    }),
  },
  async ({ owner, repo }: { owner: string; repo: string }) => {
    const response = await fetch(
      `https://api.github.com/repos/${owner}/${repo}`,
      {
        headers: {
          "User-Agent": "MCP-Server",
          // Add 'Authorization': `token ${process.env.GITHUB_TOKEN}` for higher rate limits
        },
      }
    );

    if (!response.ok) {
      throw new Error(`GitHub API error: ${response.statusText}`);
    }

    const data = await response.json();
    const output = {
      name: data.full_name,
      description: data.description || "No description",
      stars: data.stargazers_count,
      language: data.language || "Unknown",
    };

    return {
      content: [{ type: "text", text: JSON.stringify(output) }],
      structuredContent: output,
    };
  }
);

// Weather API integration
server.registerTool(
  "weather",
  {
    title: "Get Weather",
    description: "Get current weather for a location",
    inputSchema: z.object({
      city: z.string(),
    }),
    outputSchema: z.object({
      temperature: z.number(),
      description: z.string(),
      humidity: z.number(),
    }),
  },
  async ({ city }: { city: string }) => {
    // Using OpenWeatherMap API (requires API key)
    const apiKey = process.env.OPENWEATHER_API_KEY;
    if (!apiKey) {
      throw new Error("OPENWEATHER_API_KEY not set");
    }

    const response = await fetch(
      `https://api.openweathermap.org/data/2.5/weather?q=${city}&appid=${apiKey}&units=metric`
    );

    const data = await response.json();
    const output = {
      temperature: data.main.temp,
      description: data.weather[0].description,
      humidity: data.main.humidity,
    };

    return {
      content: [{ type: "text", text: JSON.stringify(output) }],
      structuredContent: output,
    };
  }
);
```

**Learning Goals**:

- REST API integration
- Authentication handling
- Error handling for external services

---

### 3.3 Multi-Server Composition

**Exercise**: Create a server that uses another MCP server

```typescript
import { Client } from "@modelcontextprotocol/sdk/client/index.js";
import { StdioClientTransport } from "@modelcontextprotocol/sdk/client/stdio.js";

// Connect to another MCP server
const otherServerTransport = new StdioClientTransport({
  command: "node",
  args: ["path/to/other-server.js"],
});

const otherServerClient = new Client({
  name: "context-hub-client",
  version: "0.1.0",
});

await otherServerClient.connect(otherServerTransport);

// Create a tool that delegates to the other server
server.registerTool(
  "delegate_tool",
  {
    title: "Delegate Tool",
    description: "Call a tool from another MCP server",
    inputSchema: z.object({
      toolName: z.string(),
      args: z.record(z.any()),
    }),
    outputSchema: z.object({
      result: z.any(),
    }),
  },
  async ({
    toolName,
    args,
  }: {
    toolName: string;
    args: Record<string, any>;
  }) => {
    const result = await otherServerClient.callTool({
      name: toolName,
      arguments: args,
    });

    const output = { result };
    return {
      content: result.content,
      structuredContent: output,
    };
  }
);
```

**Learning Goals**:

- Server composition patterns
- Being both a server and client
- Tool orchestration

---

## 🎓 Level 4: Production Features

### 4.1 Error Handling

```typescript
// Wrap tools with error handling
function withErrorHandling<T extends (...args: any[]) => Promise<any>>(
  handler: T
): T {
  return (async (...args: any[]) => {
    try {
      return await handler(...args);
    } catch (error) {
      console.error("[Tool Error]:", error);
      return {
        content: [
          {
            type: "text",
            text: `Error: ${
              error instanceof Error ? error.message : String(error)
            }`,
          },
        ],
        isError: true,
      };
    }
  }) as T;
}

// Use it
server.registerTool(
  "safe_tool",
  {
    title: "Safe Tool",
    description: "A tool with proper error handling",
    inputSchema: z.object({ input: z.string() }),
    outputSchema: z.object({ result: z.string() }),
  },
  withErrorHandling(async ({ input }: { input: string }) => {
    // Tool logic that might throw
    if (!input) throw new Error("Input required");

    const output = { result: input.toUpperCase() };
    return {
      content: [{ type: "text", text: JSON.stringify(output) }],
      structuredContent: output,
    };
  })
);
```

---

### 4.2 Configuration & Environment

```typescript
// Load config from file or environment
interface ServerConfig {
  maxToolConcurrency: number;
  allowedPaths: string[];
  apiKeys: {
    github?: string;
    openweather?: string;
  };
}

function loadConfig(): ServerConfig {
  const configPath = process.env.CONFIG_PATH || "./config.json";
  try {
    const fs = require("fs");
    return JSON.parse(fs.readFileSync(configPath, "utf-8"));
  } catch {
    return {
      maxToolConcurrency: 5,
      allowedPaths: [process.cwd()],
      apiKeys: {},
    };
  }
}

const config = loadConfig();
```

---

### 4.3 Testing

```bash
npm install -D vitest
```

```typescript
// tests/server.test.ts
import { describe, it, expect } from "vitest";
import { McpServer } from "@modelcontextprotocol/sdk/server/mcp.js";

describe("Context Hub Server", () => {
  it("should register tools correctly", async () => {
    const server = new McpServer({
      name: "test-server",
      version: "0.1.0",
    });

    server.registerTool(
      "test_tool",
      {
        title: "Test",
        description: "Test tool",
        inputSchema: { value: z.number() },
        outputSchema: { doubled: z.number() },
      },
      async ({ value }: { value: number }) => {
        const output = { doubled: value * 2 };
        return {
          content: [{ type: "text", text: JSON.stringify(output) }],
          structuredContent: output,
        };
      }
    );

    // Add assertions
    expect(server).toBeDefined();
  });
});
```

---

## 📚 Additional Resources

### Documentation

- [MCP Specification](https://spec.modelcontextprotocol.io/)
- [TypeScript SDK](https://github.com/modelcontextprotocol/typescript-sdk)
- [Example Servers](https://github.com/modelcontextprotocol/servers)

### Patterns to Study

1. **Filesystem Server**: File operations, path handling
2. **Git Server**: Process spawning, command execution
3. **PostgreSQL Server**: Database connections, query building
4. **Brave Search**: API integration, authentication

### Next Projects

- Build a Slack/Discord bot server
- Create a code analysis server (ESLint, TypeScript compiler)
- Build a vector database integration (Pinecone, Weaviate)
- Create a custom RAG pipeline server

---

## 🎯 Challenges

1. **Tool Chaining**: Create tools that call other tools internally
2. **Caching**: Add response caching to expensive operations
3. **Rate Limiting**: Implement rate limits for API-heavy tools
4. **Streaming**: Support streaming responses for large outputs
5. **Authentication**: Add OAuth flow for user-specific tools

Start with Level 1, test each addition with the Inspector, then progress upward!
