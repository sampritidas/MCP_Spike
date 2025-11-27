#!/usr/bin/env node
/**
 * Google Custom Search MCP Server
 * Provides tools to search using Google Custom Search API
 */
import { McpServer } from "@modelcontextprotocol/sdk/server/mcp.js";
import { StdioServerTransport } from "@modelcontextprotocol/sdk/server/stdio.js";
import { z } from "zod";
const API_KEY = process.env.GOOGLE_API_KEY;
const SEARCH_ENGINE_ID = process.env.GOOGLE_SEARCH_ENGINE_ID;
const server = new McpServer({
    name: "google-search-server",
    version: "1.0.0",
});
// Tool: Search Google
server.registerTool("google_search", {
    title: "Google Search",
    description: "Search the web using Google Custom Search API",
    inputSchema: z.object({
        query: z.string().describe("The search query"),
        num: z
            .number()
            .min(1)
            .max(10)
            .optional()
            .describe("Number of results (1-10, default: 5)"),
    }),
}, async ({ query, num = 5 }) => {
    if (!API_KEY || !SEARCH_ENGINE_ID) {
        return {
            content: [
                {
                    type: "text",
                    text: "Google API credentials not configured. Please set GOOGLE_API_KEY and GOOGLE_SEARCH_ENGINE_ID environment variables.",
                },
            ],
        };
    }
    try {
        const url = new URL("https://www.googleapis.com/customsearch/v1");
        url.searchParams.append("key", API_KEY);
        url.searchParams.append("cx", SEARCH_ENGINE_ID);
        url.searchParams.append("q", query);
        url.searchParams.append("num", num.toString());
        const response = await fetch(url.toString());
        if (!response.ok) {
            throw new Error(`Google API error: ${response.statusText}`);
        }
        const data = await response.json();
        const results = data.items?.map((item) => ({
            title: item.title,
            link: item.link,
            snippet: item.snippet,
        })) || [];
        return {
            content: [
                {
                    type: "text",
                    text: JSON.stringify({
                        searchInfo: {
                            totalResults: data.searchInformation?.totalResults || "0",
                            searchTime: data.searchInformation?.searchTime || 0,
                        },
                        results,
                    }, null, 2),
                },
            ],
        };
    }
    catch (error) {
        return {
            content: [
                {
                    type: "text",
                    text: `Error performing Google search: ${error instanceof Error ? error.message : String(error)}`,
                },
            ],
        };
    }
});
// Tool: Get page content
server.registerTool("fetch_url", {
    title: "Fetch URL",
    description: "Fetch content from a URL",
    inputSchema: z.object({
        url: z.string().url().describe("The URL to fetch"),
    }),
}, async ({ url }) => {
    try {
        const response = await fetch(url);
        if (!response.ok) {
            throw new Error(`HTTP error! status: ${response.status}`);
        }
        const text = await response.text();
        return {
            content: [
                {
                    type: "text",
                    text: text.substring(0, 5000), // Limit to 5000 chars
                },
            ],
        };
    }
    catch (error) {
        return {
            content: [
                {
                    type: "text",
                    text: `Error fetching URL: ${error instanceof Error ? error.message : String(error)}`,
                },
            ],
        };
    }
});
// Start the server
const transport = new StdioServerTransport();
await server.connect(transport);
console.error("Google Search MCP Server running on stdio");
