import {
  McpServer,
  ResourceTemplate,
} from "@modelcontextprotocol/sdk/server/mcp.js";
import { StdioServerTransport } from "@modelcontextprotocol/sdk/server/stdio.js";
import { Client } from "@modelcontextprotocol/sdk/client/index.js";
import { StdioClientTransport } from "@modelcontextprotocol/sdk/client/stdio.js";
import { z } from "zod";
import { readFileSync } from "fs";
import { join, dirname } from "path";
import { fileURLToPath } from "url";

// ============================================
// MULTI-SERVER INTEGRATION EXAMPLE
// ============================================

// Get directory path for ES modules
const __filename = fileURLToPath(import.meta.url);
const __dirname = dirname(__filename);

// Server configuration interface
interface ServerConfig {
  name: string;
  command: string;
  args: string[];
  enabled: boolean;
  env?: Record<string, string>;
}

// In-process API adapter configuration (non-MCP external processes)
interface ApiToolParamConfig {
  in: "query" | "path" | "body"; // currently only supporting query
  type: "string" | "number" | "boolean"; // basic scalar types
  required?: boolean;
  default?: any;
  as?: string; // name to use in outgoing request
}

interface ApiToolConfig {
  name: string;
  description?: string;
  method: "GET" | "POST";
  path: string; // relative path appended to baseUrl
  params?: Record<string, ApiToolParamConfig>; // input parameters definition
  injectEnv?: Record<string, string>; // map of ENV_VAR -> outgoing query param name
}

interface ApiConfig {
  name: string;
  baseUrl: string;
  tools: ApiToolConfig[];
}

// ============================================
// OAUTH PROVIDER CONFIG & TOKEN CACHE
// ============================================

interface OAuthProviderConfig {
  name: string; // e.g. 'google'
  clientId: string;
  clientSecret: string;
  refreshToken?: string; // existing refresh token (user obtained externally)
  tokenEndpoint: string; // e.g. https://oauth2.googleapis.com/token
  scopes?: string[]; // informational only
}

const oauthProviders: Record<string, OAuthProviderConfig> = {};
const oauthTokenCache: Record<string, { accessToken: string; expiry: number }> =
  {};

async function refreshAccessToken(providerName: string) {
  const cfg = oauthProviders[providerName];
  if (!cfg) throw new Error(`OAuth provider '${providerName}' not configured`);
  if (!cfg.refreshToken) {
    throw new Error(
      `No refreshToken set for '${providerName}'. Acquire one via web consent (loopback) or device code flow and add it to mcp_servers.json.`
    );
  }
  const form = new URLSearchParams();
  form.append("client_id", cfg.clientId);
  form.append("client_secret", cfg.clientSecret);
  form.append("refresh_token", cfg.refreshToken);
  form.append("grant_type", "refresh_token");
  const resp = await fetch(cfg.tokenEndpoint, {
    method: "POST",
    headers: { "Content-Type": "application/x-www-form-urlencoded" },
    body: form.toString(),
  });
  if (!resp.ok) {
    const txt = await resp.text();
    throw new Error(`Token refresh failed (${resp.status}): ${txt}`);
  }
  const json: any = await resp.json();
  const accessToken = json.access_token;
  const expiresIn = json.expires_in || 3600;
  if (!accessToken)
    throw new Error(`No access_token in response: ${JSON.stringify(json)}`);
  oauthTokenCache[providerName] = {
    accessToken,
    expiry: Date.now() + expiresIn * 1000 - 5000, // 5s safety margin
  };
  return { accessToken, expiresIn };
}

function getValidAccessToken(providerName: string) {
  const cached = oauthTokenCache[providerName];
  if (cached && cached.expiry > Date.now()) return cached.accessToken;
  return undefined;
}

// Store connected MCP clients
const connectedServers = new Map<string, Client>();

// Connect to an external MCP server
async function connectToMCPServer(
  name: string,
  command: string,
  args: string[],
  env?: Record<string, string>
): Promise<Client> {
  console.error(`[Hub] Connecting to ${name}...`);

  const mergedEnv = env
    ? Object.fromEntries(
        Object.entries({ ...process.env, ...env })
          .filter(([_, v]) => v !== undefined)
          .map(([k, v]) => [k, v as string])
      )
    : undefined;

  const transport = new StdioClientTransport({
    command,
    args,
    env: mergedEnv,
  });

  const client = new Client(
    {
      name: `context-hub-client-${name}`,
      version: "0.1.0",
    },
    {
      capabilities: {
        roots: { listChanged: true },
      },
    }
  );

  try {
    await client.connect(transport);
    connectedServers.set(name, client);
    console.error(`[Hub] Connected to ${name}`);
    return client;
  } catch (error) {
    console.error(`[Hub] Failed to connect to ${name}:`, error);
    throw error;
  }
}

// ============================================
// CREATE OUR MCP SERVER
// ============================================

const server = new McpServer({
  name: "context-hub-aggregator",
  version: "0.1.0",
});

// ============================================
// TOOL: List Connected Servers
// ============================================

server.registerTool(
  "list_servers",
  {
    title: "List Connected Servers",
    description: "List all connected MCP servers",
    inputSchema: z.object({}),
    outputSchema: z.object({
      servers: z.array(
        z.object({
          name: z.string(),
          connected: z.boolean(),
        })
      ),
    }),
  },
  async () => {
    const servers = Array.from(connectedServers.entries()).map(
      ([name, client]) => ({
        name,
        connected: true,
      })
    );

    const output = { servers };
    return {
      content: [{ type: "text", text: JSON.stringify(output, null, 2) }],
      structuredContent: output,
    };
  }
);

// ============================================
// TOOL: List Tools from Connected Servers
// ============================================

server.registerTool(
  "list_remote_tools",
  {
    title: "List Remote Tools",
    description: "List all tools from a connected MCP server with full schemas",
    inputSchema: z.object({
      serverName: z
        .string()
        .describe("Name of the connected server (e.g., 'filesystem')"),
    }),
    outputSchema: z.object({
      serverName: z.string(),
      tools: z.array(
        z.object({
          name: z.string(),
          description: z.string().optional(),
          inputSchema: z.any(),
        })
      ),
    }),
  },
  async ({ serverName }: { serverName: string }) => {
    const client = connectedServers.get(serverName);
    if (!client) {
      throw new Error(`Server '${serverName}' not connected`);
    }

    const toolsList = await client.listTools();

    const output = {
      serverName,
      tools: toolsList.tools.map((tool) => ({
        name: tool.name,
        description: tool.description,
        inputSchema: tool.inputSchema, // Full JSON schema
      })),
    };

    return {
      content: [{ type: "text", text: JSON.stringify(output, null, 2) }],
      structuredContent: output,
    };
  }
);

// ============================================
// TOOL: Call Remote Tool
// ============================================

server.registerTool(
  "call_remote_tool",
  {
    title: "Call Remote Tool",
    description: "Call a tool from a connected MCP server",
    inputSchema: z.object({
      serverName: z.string().describe("Name of the connected server"),
      toolName: z.string().describe("Name of the tool to call"),
      arguments: z.record(z.any()).describe("Arguments for the tool"),
    }),
    outputSchema: z.object({
      serverName: z.string(),
      toolName: z.string(),
      result: z.any(),
    }),
  },
  async ({
    serverName,
    toolName,
    arguments: toolArgs,
  }: {
    serverName: string;
    toolName: string;
    arguments: Record<string, any>;
  }) => {
    const client = connectedServers.get(serverName);
    if (!client) {
      throw new Error(`Server '${serverName}' not connected`);
    }

    console.error(
      `[Hub] Calling ${toolName} on ${serverName} with args:`,
      toolArgs
    );

    const result = await client.callTool({
      name: toolName,
      arguments: toolArgs,
    });

    const output = {
      serverName,
      toolName,
      result: result.content,
    };

    return {
      content: [
        { type: "text", text: JSON.stringify(result.content, null, 2) },
      ],
      structuredContent: output,
    };
  }
);

// ============================================
// TOOL: List Remote Resources
// ============================================

server.registerTool(
  "list_remote_resources",
  {
    title: "List Remote Resources",
    description: "List all resources from a connected MCP server",
    inputSchema: z.object({
      serverName: z.string().describe("Name of the connected server"),
    }),
    outputSchema: z.object({
      serverName: z.string(),
      resources: z.array(
        z.object({
          uri: z.string(),
          name: z.string().optional(),
          description: z.string().optional(),
        })
      ),
    }),
  },
  async ({ serverName }: { serverName: string }) => {
    const client = connectedServers.get(serverName);
    if (!client) {
      throw new Error(`Server '${serverName}' not connected`);
    }

    const resourcesList = await client.listResources();

    const output = {
      serverName,
      resources: resourcesList.resources.map((resource) => ({
        uri: resource.uri,
        name: resource.name,
        description: resource.description,
      })),
    };

    return {
      content: [{ type: "text", text: JSON.stringify(output, null, 2) }],
      structuredContent: output,
    };
  }
);

// ============================================
// TOOL: Read Remote Resource
// ============================================

server.registerTool(
  "read_remote_resource",
  {
    title: "Read Remote Resource",
    description: "Read a resource from a connected MCP server",
    inputSchema: z.object({
      serverName: z.string().describe("Name of the connected server"),
      uri: z.string().describe("URI of the resource to read"),
    }),
    outputSchema: z.object({
      serverName: z.string(),
      uri: z.string(),
      content: z.any(),
    }),
  },
  async ({ serverName, uri }: { serverName: string; uri: string }) => {
    const client = connectedServers.get(serverName);
    if (!client) {
      throw new Error(`Server '${serverName}' not connected`);
    }

    const result = await client.readResource({ uri });

    const output = {
      serverName,
      uri,
      content: result.contents,
    };

    return {
      content: [{ type: "text", text: JSON.stringify(output, null, 2) }],
      structuredContent: output,
    };
  }
);

// ============================================
// EXAMPLE: Connect to Filesystem Server
// ============================================

// Uncomment to auto-connect to filesystem server on startup
// Note: Install the filesystem server first:
// npm install -g @modelcontextprotocol/server-filesystem

async function initializeConnections() {
  try {
    // Load server configuration from mcp_servers.json
    const configPath = join(__dirname, "..", "mcp_servers.json");
    console.error(`[Hub] Loading config from: ${configPath}`);

    const configData = readFileSync(configPath, "utf-8");
    const config = JSON.parse(configData) as {
      servers: ServerConfig[];
      apis?: ApiConfig[];
      oauthProviders?: OAuthProviderConfig[];
    };

    console.error(`[Hub] Found ${config.servers.length} server(s) in config`);

    // Register OAuth providers (no network calls yet)
    if (config.oauthProviders && config.oauthProviders.length) {
      for (const p of config.oauthProviders) {
        // Expand ${ENV_VAR} placeholders for sensitive values
        const expand = (val?: string) => {
          if (!val) return val;
          const m = /^\${([A-Z0-9_]+)}$/.exec(val);
          if (m) {
            const envVal = process.env[m[1]];
            if (!envVal) {
              console.error(
                `[Hub] Warning: env var ${m[1]} not set for provider ${p.name}`
              );
            }
            return envVal || "";
          }
          return val;
        };
        oauthProviders[p.name] = {
          ...p,
          clientId: expand(p.clientId) || p.clientId,
          clientSecret: expand(p.clientSecret) || p.clientSecret,
          refreshToken: expand(p.refreshToken) || p.refreshToken,
        };
        console.error(`[Hub] Registered OAuth provider '${p.name}'`);
      }
    }

    // Connect to enabled servers
    for (const serverConfig of config.servers) {
      if (serverConfig.enabled) {
        console.error(
          `[Hub] Connecting to enabled server: ${serverConfig.name}`
        );
        try {
          await connectToMCPServer(
            serverConfig.name,
            serverConfig.command,
            serverConfig.args,
            serverConfig.env
          );
        } catch (error) {
          console.error(
            `[Hub] Failed to connect to ${serverConfig.name}:`,
            error
          );
        }
      } else {
        console.error(`[Hub] Skipping disabled server: ${serverConfig.name}`);
      }
    }

    console.error(`[Hub] Initialized with ${connectedServers.size} server(s)`);
  } catch (error) {
    console.error("[Hub] Error during initialization:", error);
  }
}

// ============================================
// INITIALIZE IN-PROCESS API ADAPTERS
// ============================================

function zodForParamConfig(params?: Record<string, ApiToolParamConfig>) {
  const shape: Record<string, any> = {};
  if (!params) return z.object({});
  for (const [key, cfg] of Object.entries(params)) {
    let base: any;
    switch (cfg.type) {
      case "number":
        base = z.number();
        break;
      case "boolean":
        base = z.boolean();
        break;
      default:
        base = z.string();
    }
    if (!cfg.required) {
      base = base.optional();
    }
    shape[key] = base.describe(
      `${cfg.in} param${cfg.as ? ` as ${cfg.as}` : ""}`
    );
  }
  return z.object(shape);
}

async function initializeApis() {
  try {
    const configPath = join(__dirname, "..", "mcp_servers.json");
    const configData = readFileSync(configPath, "utf-8");
    const config = JSON.parse(configData) as { apis?: ApiConfig[] };
    if (!config.apis || config.apis.length === 0) {
      console.error("[Hub] No in-process APIs configured");
      return;
    }
    console.error(
      `[Hub] Initializing ${config.apis.length} in-process API adapter(s)`
    );
    for (const api of config.apis) {
      for (const tool of api.tools) {
        const inputSchema = zodForParamConfig(tool.params);
        server.registerTool(
          tool.name,
          {
            title: tool.description || tool.name,
            description: `In-process API tool for ${api.name} (${tool.method} ${tool.path})`,
            inputSchema,
            outputSchema: z.object({ raw: z.any() }),
          },
          async (args: Record<string, any>) => {
            try {
              // Build URL
              const url = new URL(api.baseUrl.replace(/\/$/, "") + tool.path);
              // Query params from args
              if (tool.params) {
                for (const [paramName, cfg] of Object.entries(tool.params)) {
                  if (cfg.in !== "query") continue; // only query support now
                  const value =
                    args[paramName] !== undefined
                      ? args[paramName]
                      : cfg.default;
                  if (value === undefined && cfg.required) {
                    throw new Error(`Missing required param: ${paramName}`);
                  }
                  if (value !== undefined) {
                    url.searchParams.append(cfg.as || paramName, String(value));
                  }
                }
              }
              // Inject env vars
              if (tool.injectEnv) {
                for (const [envKey, outName] of Object.entries(
                  tool.injectEnv
                )) {
                  const v = process.env[envKey];
                  if (v) url.searchParams.append(outName, v);
                }
              }
              const response = await fetch(url.toString(), {
                method: tool.method,
              });
              const text = await response.text();
              let json: any;
              try {
                json = JSON.parse(text);
              } catch {
                json = { text }; // fallback for non-json
              }
              const output = { raw: json };
              return {
                content: [
                  {
                    type: "text",
                    text: JSON.stringify(output, null, 2).slice(0, 8000),
                  },
                ],
                structuredContent: output,
              };
            } catch (error) {
              const output = { raw: { error: (error as Error).message } };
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
          }
        );
        console.error(
          `[Hub] Registered API tool '${tool.name}' for '${api.name}'`
        );
      }
    }
  } catch (error) {
    console.error("[Hub] Error initializing APIs:", error);
  }
}

// ============================================
// ORIGINAL TOOLS (kept for compatibility)
// ============================================

server.registerTool(
  "echo",
  {
    title: "Echo Tool",
    description: "Echo back a provided message",
    inputSchema: z.object({ message: z.string() }),
    outputSchema: z.object({ echo: z.string() }),
  },
  async ({ message }: { message: string }) => {
    const output = { echo: message };
    return {
      content: [{ type: "text", text: JSON.stringify(output) }],
      structuredContent: output,
    };
  }
);

server.registerTool(
  "add_numbers",
  {
    title: "Addition Tool",
    description: "Add two numbers together",
    inputSchema: z.object({ a: z.number(), b: z.number() }),
    outputSchema: z.object({ result: z.number() }),
  },
  async ({ a, b }: { a: number; b: number }) => {
    const result = a + b;
    const output = { result };
    return {
      content: [{ type: "text", text: JSON.stringify(output) }],
      structuredContent: output,
    };
  }
);

server.registerTool(
  "get_weather",
  {
    title: "Get Weather",
    description: "Get simple weather forecast for a city (mock data for demo)",
    inputSchema: z.object({
      city: z.string().describe("City name, e.g. 'San Francisco'"),
    }),
    outputSchema: z.object({
      city: z.string(),
      temperature: z.number(),
      condition: z.string(),
      humidity: z.number(),
    }),
  },
  async ({ city }: { city: string }) => {
    // Mock weather data - in reality you'd call an API like OpenWeatherMap
    const conditions = ["Sunny", "Cloudy", "Rainy", "Partly Cloudy", "Clear"];
    const temp = Math.floor(Math.random() * 20) + 15; // 15-35°C
    const humidity = Math.floor(Math.random() * 40) + 40; // 40-80%
    const condition = conditions[Math.floor(Math.random() * conditions.length)];

    const output = {
      city,
      temperature: temp,
      condition,
      humidity,
    };

    return {
      content: [
        {
          type: "text",
          text: `Weather in ${city}: ${temp}°C, ${condition}, Humidity: ${humidity}%`,
        },
      ],
      structuredContent: output,
    };
  }
);

// Resources (dynamic greeting)
server.registerResource(
  "greeting",
  new ResourceTemplate("greeting://{name}", { list: undefined }),
  {
    title: "Greeting Resource",
    description: "Generates a greeting for a provided name",
  },
  async (uri, variables) => ({
    contents: [
      {
        uri: uri.href,
        text: `Hello, ${variables.name}! Welcome to the context-hub.`,
      },
    ],
  })
);

// Prompts
server.registerPrompt(
  "review_code",
  {
    title: "Code Review Prompt",
    description: "Generate a concise review for provided code snippet",
    argsSchema: { code: z.string() },
  },
  ({ code }: { code: string }) => ({
    messages: [
      {
        role: "user",
        content: {
          type: "text",
          text: `Please review the following code for potential issues and improvements:\n\n${code}`,
        },
      },
    ],
  })
);

// ============================================
// START SERVER
// ============================================

async function main() {
  // Initialize connections to other MCP servers
  await initializeConnections();
  // Initialize in-process API adapters
  await initializeApis();

  // Start our server
  const transport = new StdioServerTransport();
  await server.connect(transport);
  console.error(
    "[context-hub-aggregator] MCP server running over stdio with multi-server support"
  );
}

// ============================================
// OAUTH UTILITY TOOLS
// ============================================

server.registerTool(
  "oauth_refresh_token",
  {
    title: "OAuth Refresh Token",
    description:
      "Refresh and cache an access token for a configured OAuth provider",
    inputSchema: z.object({ provider: z.string() }),
    outputSchema: z.object({
      provider: z.string(),
      accessToken: z.string(),
      expiresIn: z.number(),
    }),
  },
  async ({ provider }: { provider: string }) => {
    const result = await refreshAccessToken(provider);
    const output = {
      provider,
      accessToken: result.accessToken,
      expiresIn: result.expiresIn,
    };
    return {
      content: [{ type: "text", text: JSON.stringify(output, null, 2) }],
      structuredContent: output,
    };
  }
);

server.registerTool(
  "google_drive_list_files",
  {
    title: "Google Drive List Files",
    description:
      "List first 10 files from Google Drive (requires 'google' OAuth provider with refreshToken)",
    inputSchema: z.object({}),
    outputSchema: z.object({
      files: z
        .array(z.object({ id: z.string(), name: z.string().optional() }))
        .optional(),
    }),
  },
  async () => {
    const providerName = "google";
    let token = getValidAccessToken(providerName);
    if (!token) {
      try {
        const refreshed = await refreshAccessToken(providerName);
        token = refreshed.accessToken;
      } catch (e) {
        return {
          content: [
            {
              type: "text",
              text: `Failed to obtain access token: ${
                (e as Error).message
              }. Ensure oauthProviders config has clientId, clientSecret, refreshToken.`,
            },
          ],
          structuredContent: { files: [] },
        };
      }
    }
    try {
      const resp = await fetch(
        "https://www.googleapis.com/drive/v3/files?pageSize=10",
        {
          headers: { Authorization: `Bearer ${token}` },
        }
      );
      if (!resp.ok) {
        const t = await resp.text();
        throw new Error(`Drive API error ${resp.status}: ${t}`);
      }
      const json: any = await resp.json();
      const files = (json.files || []).map((f: any) => ({
        id: f.id,
        name: f.name,
      }));
      const output = { files };
      return {
        content: [{ type: "text", text: JSON.stringify(output, null, 2) }],
        structuredContent: output,
      };
    } catch (error) {
      return {
        content: [
          {
            type: "text",
            text: `Error calling Drive API: ${(error as Error).message}`,
          },
        ],
        structuredContent: { files: [] },
      };
    }
  }
);

main().catch((err) => {
  console.error("Fatal error starting server:", err);
  process.exit(1);
});
