import { RESOURCE_MIME_TYPE } from "@modelcontextprotocol/ext-apps/server";
import { Client } from "@modelcontextprotocol/client";
import { InMemoryTransport, McpServer } from "@modelcontextprotocol/server";
import { describe, expect, it } from "vitest";
import { QUERY_TABLE_URI, TABLE_HELPERS_JS } from "../src/query-table-ui";
import { registerTools } from "../src/tools";

type TableHelpers = {
	isNumericValue: (value: unknown) => boolean;
	compareValues: (a: unknown, b: unknown) => number;
	toCsv: (columns: string[], rows: Record<string, unknown>[]) => string;
};

const { isNumericValue, compareValues, toCsv } = new Function(
	`${TABLE_HELPERS_JS}; return { isNumericValue, compareValues, toCsv };`,
)() as TableHelpers;

async function connectClient(): Promise<Client> {
	const server = new McpServer({ name: "test", version: "0.0.0" });
	registerTools(server, { HD_ANALYTICS: { connectionString: "postgres://e" } });
	const [clientTransport, serverTransport] = InMemoryTransport.createLinkedPair();
	await server.connect(serverTransport);
	const client = new Client({ name: "test-client", version: "0.0.0" });
	await client.connect(clientTransport);
	return client;
}

describe("compareValues", () => {
	it("sorts numeric strings from pg int8 and numeric by value", () => {
		const sorted = ["1.5", "1.25", "-10", "-5", "100"].sort(compareValues);
		expect(sorted).toEqual(["-10", "-5", "1.25", "1.5", "100"]);
	});

	it("orders int8 strings beyond 2^53 exactly", () => {
		const sorted = ["9007199254740993", "9007199254740992"].sort(compareValues);
		expect(sorted).toEqual(["9007199254740992", "9007199254740993"]);
	});

	it("puts nulls last and compares text naturally", () => {
		expect([null, "b10", "b2"].sort(compareValues)).toEqual(["b2", "b10", null]);
	});
});

describe("toCsv", () => {
	it("writes a header row and CRLF-separated rows", () => {
		const csv = toCsv(["id", "name"], [{ id: 1, name: "ani" }, { id: "2", name: "budi" }]);
		expect(csv).toBe("id,name\r\n1,ani\r\n2,budi");
	});

	it("quotes fields with commas, quotes or line breaks", () => {
		const csv = toCsv(["note"], [{ note: 'a,b' }, { note: 'say "hi"' }, { note: "x\ny" }]);
		expect(csv).toBe('note\r\n"a,b"\r\n"say ""hi"""\r\n"x\ny"');
	});

	it("writes NULL as empty and objects as JSON", () => {
		const csv = toCsv(["a", "b"], [{ a: null, b: { k: 1 } }]);
		expect(csv).toBe('a,b\r\n,"{""k"":1}"');
	});

	it("prefixes text that a spreadsheet would run as a formula, but not negative numbers", () => {
		const csv = toCsv(["v"], [{ v: "=HYPERLINK(1)" }, { v: "@cmd" }, { v: "+1x" }, { v: "-10" }, { v: -5 }]);
		expect(csv).toBe("v\r\n'=HYPERLINK(1)\r\n'@cmd\r\n'+1x\r\n-10\r\n-5");
	});
});

describe("isNumericValue", () => {
	it("accepts numbers and pg numeric strings, rejects text", () => {
		expect([3, "-12.50", "42", "1e3", "abc", "", "12a"].map(isNumericValue)).toEqual([
			true,
			true,
			true,
			true,
			false,
			false,
			false,
		]);
	});
});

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
		const html = (contents[0] as { text: string }).text;
		expect(html).toContain('"ui/initialize"');
		expect(html).toContain(TABLE_HELPERS_JS);
	});
});
