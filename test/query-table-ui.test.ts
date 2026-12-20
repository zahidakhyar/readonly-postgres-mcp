import { RESOURCE_MIME_TYPE } from "@modelcontextprotocol/ext-apps/server";
import { Client } from "@modelcontextprotocol/client";
import { InMemoryTransport, McpServer } from "@modelcontextprotocol/server";
import { describe, expect, it } from "vitest";
import { QUERY_TABLE_URI } from "../src/query-table-ui";
import { registerTools } from "../src/tools";

async function connectClient(): Promise<Client> {
	const server = new McpServer({ name: "test", version: "0.0.0" });
	registerTools(server, { HD_ANALYTICS: { connectionString: "postgres://e" } });
	const [clientTransport, serverTransport] = InMemoryTransport.createLinkedPair();
	await server.connect(serverTransport);
	const client = new Client({ name: "test-client", version: "0.0.0" });
	await client.connect(clientTransport);
	return client;
}

describe("query table UI", () => {
	it("links execute_sql_readonly to the table resource", async () => {
		const client = await connectClient();
		const { tools } = await client.listTools();
		const tool = tools.find((t) => t.name === "execute_sql_readonly");
		expect(tool?._meta).toMatchObject({ ui: { resourceUri: QUERY_TABLE_URI } });
	});

	it("leaves the other tools without a UI", async () => {
		const client = await connectClient();
		const { tools } = await client.listTools();
		const withUi = tools.filter((t) => t._meta?.ui).map((t) => t.name);
		expect(withUi).toEqual(["execute_sql_readonly"]);
	});

	it("serves the table HTML as an MCP App resource", async () => {
		const client = await connectClient();
		const { contents } = await client.readResource({ uri: QUERY_TABLE_URI });
		expect(contents).toHaveLength(1);
		expect(contents[0]).toMatchObject({ uri: QUERY_TABLE_URI, mimeType: RESOURCE_MIME_TYPE });
		expect((contents[0] as { text: string }).text).toContain('"ui/initialize"');
	});
});
