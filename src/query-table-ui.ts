export const QUERY_TABLE_URI = "ui://readonly-postgres-mcp/query-table.html";
export const UI_PROTOCOL_VERSION = "2026-01-26";

export const TABLE_HELPERS_JS = String.raw`
function isNumericValue(value) {
	if (typeof value === "number" || typeof value === "bigint") return true;
	return typeof value === "string" && /^-?\d+(\.\d+)?(e[+-]?\d+)?$/i.test(value);
}

function compareValues(a, b) {
	if (a === b) return 0;
	if (a === null || a === undefined) return 1;
	if (b === null || b === undefined) return -1;
	if (isNumericValue(a) && isNumericValue(b)) {
		const x = Number(a);
		const y = Number(b);
		if (x !== y) return x < y ? -1 : 1;
		const integer = /^-?\d+$/;
		if (!integer.test(String(a)) || !integer.test(String(b))) return 0;
		const bx = BigInt(String(a));
		const by = BigInt(String(b));
		return bx === by ? 0 : bx < by ? -1 : 1;
	}
	return String(a).localeCompare(String(b), undefined, { numeric: true });
}

function csvField(value) {
	if (value === null || value === undefined) return "";
	let text = typeof value === "object" ? JSON.stringify(value) : String(value);
	if (/^[=+\-@\t\r]/.test(text) && !isNumericValue(value)) text = "'" + text;
	return /[",\r\n]/.test(text) ? '"' + text.replace(/"/g, '""') + '"' : text;
}

function toCsv(columns, rows) {
	const lines = [columns.map(csvField).join(",")];
	for (const row of rows) lines.push(columns.map((column) => csvField(row[column])).join(","));
	return lines.join("\r\n");
}
`;

export const QUERY_TABLE_HTML = `<!DOCTYPE html>
<html lang="en">
<head>
<meta charset="utf-8">
<meta name="viewport" content="width=device-width, initial-scale=1">
<title>Query result</title>
<style>
:root {
	color-scheme: light dark;
	--bg: var(--color-background-primary, #ffffff);
	--bg-alt: var(--color-background-secondary, #f6f6f4);
	--text: var(--color-text-primary, #1f1f1e);
	--muted: var(--color-text-secondary, #6b6b68);
	--border: var(--color-border-tertiary, #e4e4e0);
	--danger: var(--color-text-danger, #b42318);
	--ring: var(--color-ring-primary, #2563eb);
	--radius: var(--border-radius-lg, 12px);
	--sans: var(--font-sans, ui-sans-serif, system-ui, -apple-system, sans-serif);
	--mono: var(--font-mono, ui-monospace, SFMono-Regular, Menlo, monospace);
}
:root[data-theme="dark"] {
	--bg: var(--color-background-primary, #262624);
	--bg-alt: var(--color-background-secondary, #30302e);
	--text: var(--color-text-primary, #f0efea);
	--muted: var(--color-text-secondary, #a6a59f);
	--border: var(--color-border-tertiary, #3e3e3a);
	--danger: var(--color-text-danger, #f97066);
}
* { box-sizing: border-box; }
html, body { margin: 0; background: transparent; color: var(--text); font: 14px/1.5 var(--sans); }
.card { border: 1px solid var(--border); border-radius: var(--radius); background: var(--bg); overflow: hidden; }
.head { display: flex; align-items: baseline; gap: 8px; padding: 12px 16px; border-bottom: 1px solid var(--border); }
.title { font-weight: 600; }
.meta { color: var(--muted); font-size: 13px; }
.download { margin-left: auto; align-self: center; min-height: 32px; padding: 4px 12px; border: 1px solid var(--border); border-radius: var(--border-radius-md, 8px); background: var(--bg); color: var(--text); font: 500 13px/1 var(--sans); cursor: pointer; }
.download:hover { background: var(--bg-alt); }
.download:focus-visible { outline: 2px solid var(--ring); outline-offset: 2px; }
.download[hidden] { display: none; }
.scroll { max-height: 420px; overflow: auto; }
table { border-collapse: collapse; width: 100%; font-variant-numeric: tabular-nums; }
th, td { padding: 8px 16px; text-align: left; white-space: nowrap; border-bottom: 1px solid var(--border); }
td { font-family: var(--mono); font-size: 13px; max-width: 360px; overflow: hidden; text-overflow: ellipsis; }
td.num { text-align: right; }
tbody tr:nth-child(even) { background: var(--bg-alt); }
tbody tr:last-child td { border-bottom: 0; }
th { position: sticky; top: 0; background: var(--bg); padding: 0; z-index: 1; }
th button { all: unset; box-sizing: border-box; display: flex; gap: 6px; align-items: center; width: 100%; min-height: 36px; padding: 8px 16px; font-weight: 600; cursor: pointer; }
th.num button { justify-content: flex-end; }
th button:focus-visible { outline: 2px solid var(--ring); outline-offset: -2px; }
.arrow { color: var(--muted); font-size: 11px; }
.null { color: var(--muted); font-style: italic; }
.empty, .error { padding: 16px; }
.error { color: var(--danger); white-space: pre-wrap; }
</style>
</head>
<body>
<div class="card">
	<div class="head"><span class="title">Query result</span><span class="meta" id="meta">Waiting for result…</span><button type="button" class="download" id="download" hidden>Download CSV</button></div>
	<div id="body"></div>
</div>
<script>
(() => {
	const PROTOCOL_VERSION = "${UI_PROTOCOL_VERSION}";
	const INIT_ID = 1;
	const DOWNLOAD_LABEL = "Download CSV";
	const DOWNLOAD_FEEDBACK_MS = 2500;
	const state = { rows: [], columns: [], sortKey: null, sortDir: 1, canDownload: false, nextId: INIT_ID + 1 };
	const pendingDownloads = new Set();
	const downloadEl = document.getElementById("download");
	const metaEl = document.getElementById("meta");
	const bodyEl = document.getElementById("body");

	const post = (message) => window.parent.postMessage({ jsonrpc: "2.0", ...message }, "*");

	const applyContext = (context) => {
		if (!context) return;
		if (context.theme) document.documentElement.dataset.theme = context.theme;
		const variables = context.styles && context.styles.variables;
		if (variables) {
			for (const [key, value] of Object.entries(variables)) {
				if (value) document.documentElement.style.setProperty(key, value);
			}
		}
	};

	const reportSize = () => {
		post({ method: "ui/notifications/size-changed", params: { height: document.documentElement.scrollHeight } });
	};

	const formatCell = (value) => {
		if (value === null || value === undefined) return { text: "NULL", className: "null" };
		if (isNumericValue(value)) return { text: String(value), className: "num" };
		if (typeof value === "object") return { text: JSON.stringify(value), className: "" };
		return { text: String(value), className: "" };
	};

	${TABLE_HELPERS_JS}

	const sortedRows = () => {
		if (state.sortKey === null) return state.rows;
		const key = state.sortKey;
		return [...state.rows].sort((a, b) => {
			const result = compareValues(a[key], b[key]);
			const bothPresent = a[key] !== null && a[key] !== undefined && b[key] !== null && b[key] !== undefined;
			return bothPresent ? result * state.sortDir : result;
		});
	};

	const toggleSort = (key) => {
		state.sortDir = state.sortKey === key ? -state.sortDir : 1;
		state.sortKey = key;
		renderTable();
	};

	const renderTable = () => {
		const table = document.createElement("table");
		const headRow = table.createTHead().insertRow();
		for (const column of state.columns) {
			const th = document.createElement("th");
			th.scope = "col";
			if (state.rows.every((row) => row[column] === null || row[column] === undefined || isNumericValue(row[column]))) th.className = "num";
			const isSorted = state.sortKey === column;
			th.setAttribute("aria-sort", isSorted ? (state.sortDir === 1 ? "ascending" : "descending") : "none");
			const button = document.createElement("button");
			button.type = "button";
			button.textContent = column;
			const arrow = document.createElement("span");
			arrow.className = "arrow";
			arrow.setAttribute("aria-hidden", "true");
			arrow.textContent = isSorted ? (state.sortDir === 1 ? "▲" : "▼") : "";
			button.append(arrow);
			button.addEventListener("click", () => toggleSort(column));
			th.append(button);
			headRow.append(th);
		}
		const tbody = table.createTBody();
		for (const row of sortedRows()) {
			const tr = tbody.insertRow();
			for (const column of state.columns) {
				const { text, className } = formatCell(row[column]);
				const td = tr.insertCell();
				td.textContent = text;
				td.title = text;
				if (className) td.className = className;
			}
		}
		const scroll = document.createElement("div");
		scroll.className = "scroll";
		scroll.append(table);
		bodyEl.replaceChildren(scroll);
	};

	const showMessage = (className, text) => {
		const div = document.createElement("div");
		div.className = className;
		div.textContent = text;
		bodyEl.replaceChildren(div);
	};

	const renderResult = (result) => {
		if (!result) return;
		if (result.isError) {
			metaEl.textContent = "Query failed";
			const text = (result.content || []).map((part) => part.text || "").join("\\n");
			showMessage("error", text || "Unknown error");
			return;
		}
		const data = result.structuredContent || {};
		const rows = Array.isArray(data.rows) ? data.rows : [];
		state.rows = rows;
		state.columns = rows.length ? Object.keys(rows[0]) : [];
		state.sortKey = null;
		state.sortDir = 1;
		const count = typeof data.rowCount === "number" ? data.rowCount : rows.length;
		metaEl.textContent = count === 1 ? "1 row" : count + " rows";
		downloadEl.hidden = !(state.canDownload && rows.length > 0);
		if (rows.length === 0) showMessage("empty", "No rows returned.");
		else renderTable();
	};

	const flashDownloadLabel = (text) => {
		downloadEl.textContent = text;
		setTimeout(() => { downloadEl.textContent = DOWNLOAD_LABEL; }, DOWNLOAD_FEEDBACK_MS);
	};

	const requestDownload = () => {
		const id = state.nextId++;
		pendingDownloads.add(id);
		post({
			id,
			method: "ui/download-file",
			params: {
				contents: [{
					type: "resource",
					resource: { uri: "file:///query-result.csv", mimeType: "text/csv", text: toCsv(state.columns, sortedRows()) },
				}],
			},
		});
	};

	downloadEl.addEventListener("click", requestDownload);

	window.addEventListener("message", (event) => {
		if (event.source !== window.parent) return;
		const message = event.data;
		if (!message || message.jsonrpc !== "2.0") return;
		if (message.id === INIT_ID && message.result) {
			applyContext(message.result.hostContext);
			state.canDownload = Boolean(message.result.hostCapabilities && message.result.hostCapabilities.downloadFile);
			downloadEl.hidden = !(state.canDownload && state.rows.length > 0);
			post({ method: "ui/notifications/initialized", params: {} });
			new ResizeObserver(reportSize).observe(document.body);
			return;
		}
		if (message.method === undefined && pendingDownloads.has(message.id)) {
			pendingDownloads.delete(message.id);
			if (message.error || (message.result && message.result.isError)) flashDownloadLabel("Download cancelled");
			return;
		}
		if (message.method === "ui/notifications/tool-result") renderResult(message.params);
		if (message.method === "ui/notifications/host-context-changed") applyContext(message.params);
		if (message.method === "ui/resource-teardown" && message.id !== undefined) post({ id: message.id, result: {} });
	});

	if (window.matchMedia("(prefers-color-scheme: dark)").matches) document.documentElement.dataset.theme = "dark";
	post({
		id: INIT_ID,
		method: "ui/initialize",
		params: {
			appInfo: { name: "readonly-postgres-mcp-query-table", version: "0.0.1" },
			appCapabilities: {},
			protocolVersion: PROTOCOL_VERSION,
		},
	});
})();
</script>
</body>
</html>
`;
