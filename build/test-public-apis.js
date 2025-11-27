import { Client } from "@modelcontextprotocol/sdk/client/index.js";
import { StdioClientTransport } from "@modelcontextprotocol/sdk/client/stdio.js";
import axios from "axios";
async function run() {
    const transport = new StdioClientTransport({
        command: "node",
        args: ["build/multi-server.js"],
        env: process.env,
    });
    const client = new Client({ name: "public-api-tester", version: "0.1.0" }, { capabilities: { roots: { listChanged: true } } });
    await client.connect(transport);
    const toolsResp = await client.listTools();
    console.log("Tools registered:\n", toolsResp.tools.map((t) => t.name).join(", "));
    async function call(name, args) {
        try {
            const r = await client.callTool({ name, arguments: args });
            const c = r.content?.[0];
            console.log(`\n>>> ${name} result:`);
            console.log(c?.type === "text" ? c.text : JSON.stringify(r, null, 2));
        }
        catch (e) {
            console.error(`Error calling ${name}:`, e.message);
        }
    }
    // Random cat fact
    await call("random_cat_fact", {});
    // Open Meteo forecast for NYC approximate coordinates
    await call("open_meteo_forecast", { lat: 40.7128, lon: -74.006 });
    transport.close?.();
}
run().catch((e) => {
    console.error(e);
    process.exit(1);
});
async function testRandomCatFact() {
    try {
        const response = await axios.get("https://catfact.ninja/fact");
        console.log("Random Cat Fact:", response.data.fact);
    }
    catch (error) {
        console.error("Error fetching random cat fact:", error);
    }
}
async function testOpenMeteoForecast() {
    try {
        const response = await axios.get("https://api.open-meteo.com/v1/forecast", {
            params: {
                latitude: "40.7128",
                longitude: "-74.0060",
                hourly: "temperature_2m",
            },
        });
        console.log("Open Meteo Forecast:", response.data);
    }
    catch (error) {
        console.error("Error fetching open meteo forecast:", error);
    }
}
async function runTests() {
    console.log("Testing Random Cat Fact API...");
    await testRandomCatFact();
    console.log("Testing Open Meteo Forecast API...");
    await testOpenMeteoForecast();
}
runTests();
