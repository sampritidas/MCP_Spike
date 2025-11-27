import { Client } from "@modelcontextprotocol/sdk/client/index.js";
import { StdioClientTransport } from "@modelcontextprotocol/sdk/client/stdio.js";
async function run() {
    // Use StdioClientTransport to spawn hub directly
    const transport = new StdioClientTransport({
        command: "node",
        args: ["build/multi-server.js"],
        env: process.env,
    });
    const client = new Client({ name: "oauth-tester", version: "0.1.0" }, { capabilities: { roots: { listChanged: true } } });
    try {
        await client.connect(transport);
        const toolsResp = await client.listTools();
        console.log("Tools available:\n", toolsResp.tools.map((t) => t.name).join(", "));
        // Attempt refresh (expected to fail with placeholder credentials)
        try {
            const refreshResult = await client.callTool({
                name: "oauth_refresh_token",
                arguments: { provider: "google" },
            });
            const refreshContent = refreshResult.content?.[0];
            console.log("oauth_refresh_token result:\n", refreshContent && refreshContent.type === "text"
                ? refreshContent.text
                : JSON.stringify(refreshResult, null, 2));
        }
        catch (e) {
            console.error("oauth_refresh_token error:", e.message);
        }
        // Attempt Drive list tool
        try {
            const driveResult = await client.callTool({
                name: "google_drive_list_files",
                arguments: {},
            });
            const driveContent = driveResult.content?.[0];
            console.log("google_drive_list_files result:\n", driveContent && driveContent.type === "text"
                ? driveContent.text
                : JSON.stringify(driveResult, null, 2));
        }
        catch (e) {
            console.error("google_drive_list_files error:", e.message);
        }
    }
    catch (err) {
        console.error("Client setup failed:", err);
    }
    finally {
        // Transport spawns its own process; close when done
        transport.close?.();
    }
}
run().catch((e) => {
    console.error("Unhandled error:", e);
    process.exit(1);
});
