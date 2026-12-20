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
	color-scheme: light;
	--bg: var(--color-background-primary, #ffffff);
	--bg-alt: var(--color-background-secondary, #f6f6f4);
	--text: var(--color-text-primary, #1f1f1e);
	--muted: var(--color-text-secondary, #6b6b68);
	--border: var(--color-border-tertiary, #e4e4e0);
	--danger: var(--color-text-danger, #b42318);
	--ring: var(--color-ring-primary, #2563eb);
	--radius: var(--border-radius-lg, 12px);
	--radius-sm: var(--border-radius-md, 8px);
	--sans: var(--font-sans, ui-sans-serif, system-ui, -apple-system, sans-serif);
	--mono: var(--font-mono, ui-monospace, SFMono-Regular, Menlo, monospace);
	--ease-out: cubic-bezier(0.16, 1, 0.3, 1);
}
:root[data-theme="dark"] {
	color-scheme: dark;
	--bg: var(--color-background-primary, #262624);
	--bg-alt: var(--color-background-secondary, #30302e);
	--text: var(--color-text-primary, #f0efea);
	--muted: var(--color-text-secondary, #a6a59f);
	--border: var(--color-border-tertiary, #3e3e3a);
	--danger: var(--color-text-danger, #f97066);
}
* { box-sizing: border-box; }
html, body { margin: 0; background: transparent; color: var(--text); font: 14px/1.5 var(--sans); }
::selection { background: color-mix(in srgb, var(--ring) 28%, transparent); }
.card { border: 1px solid var(--border); border-radius: var(--radius); background: var(--bg); overflow: hidden; }
.head { display: flex; align-items: center; gap: 8px; min-height: 52px; padding: 10px 12px 10px 16px; border-bottom: 1px solid var(--border); }
.title { font-weight: 600; }
.meta { color: var(--muted); font-size: 13px; font-variant-numeric: tabular-nums; }
.icon { width: 14px; height: 14px; flex: none; fill: none; stroke: currentColor; stroke-width: 2; stroke-linecap: round; stroke-linejoin: round; }
.download { display: inline-flex; align-items: center; gap: 6px; margin-left: auto; min-height: 32px; padding: 0 12px; border: 1px solid var(--border); border-radius: var(--radius-sm); background: var(--bg); color: var(--text); font: 500 13px/1 var(--sans); white-space: nowrap; cursor: pointer; transition: background-color 150ms var(--ease-out); }
.download:hover { background: var(--bg-alt); }
.download:active { background: var(--border); }
.download:focus-visible { outline: 2px solid var(--ring); outline-offset: 2px; }
.download[hidden] { display: none; }
.scroll { max-height: 420px; overflow: auto; scrollbar-width: thin; scrollbar-color: var(--border) transparent; }
table { border-collapse: collapse; width: 100%; font-variant-numeric: tabular-nums; }
th, td { padding: 8px 12px; text-align: left; white-space: nowrap; }
th:first-child, td:first-child { padding-left: 16px; }
th:last-child, td:last-child { padding-right: 16px; }
td { border-bottom: 1px solid var(--border); font-family: var(--mono); font-size: 13px; max-width: 360px; overflow: hidden; text-overflow: ellipsis; }
td.num { text-align: right; }
tbody tr { transition: background-color 120ms var(--ease-out); }
tbody tr:hover { background: var(--bg-alt); }
tbody tr:last-child td { border-bottom: 0; }
th { position: sticky; top: 0; z-index: 1; padding: 0; background: var(--bg); box-shadow: inset 0 -1px 0 var(--border); }
th button { all: unset; box-sizing: border-box; display: flex; gap: 4px; align-items: center; width: 100%; min-height: 40px; padding: 0 12px; color: var(--muted); font: 500 13px/1.2 var(--sans); cursor: pointer; transition: color 150ms var(--ease-out); }
th:first-child button { padding-left: 16px; }
th:last-child button { padding-right: 16px; }
th.num button { flex-direction: row-reverse; justify-content: flex-start; }
th button:hover, th[aria-sort="ascending"] button, th[aria-sort="descending"] button { color: var(--text); }
th button:focus-visible { outline: 2px solid var(--ring); outline-offset: -2px; }
th .icon { opacity: 0; transition: opacity 150ms var(--ease-out); }
th button:hover .icon, th button:focus-visible .icon { opacity: 0.6; }
th[aria-sort="ascending"] .icon, th[aria-sort="descending"] .icon { opacity: 1; }
.null { color: var(--muted); font-style: italic; }
.empty, .error { padding: 20px 16px; }
.empty { color: var(--muted); }
.error { color: var(--danger); font-family: var(--mono); font-size: 13px; white-space: pre-wrap; }
.skeleton { display: grid; gap: 14px; padding: 18px 16px; }
.skeleton span { height: 10px; border-radius: 999px; background: var(--bg-alt); animation: pulse 1.4s ease-in-out infinite; }
.skeleton span:nth-child(2) { width: 82%; }
.skeleton span:nth-child(3) { width: 64%; }
@keyframes pulse { 50% { opacity: 0.45; } }
@media (prefers-reduced-motion: reduce) {
	.skeleton span { animation: none; }
	* { transition: none !important; }
}
</style>
</head>
<body>
<div class="card">
	<div class="head">
		<span class="title">Query result</span>
		<span class="meta" id="meta">Waiting for result…</span>
		<button type="button" class="download" id="download" hidden>
			<svg class="icon" viewBox="0 0 24 24" aria-hidden="true"><path d="M12 15V3"/><path d="M21 15v4a2 2 0 0 1-2 2H5a2 2 0 0 1-2-2v-4"/><path d="m7 10 5 5 5-5"/></svg>
			<span id="download-label">Download CSV</span>
		</button>
	</div>
	<div id="body"><div class="skeleton" aria-hidden="true"><span></span><span></span><span></span></div></div>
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
	const downloadLabelEl = document.getElementById("download-label");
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

	const SVG_NS = "http://www.w3.org/2000/svg";
	const SORT_ICONS = {
		none: ["m7 15 5 5 5-5", "m7 9 5-5 5 5"],
		ascending: ["m5 12 7-7 7 7", "M12 19V5"],
		descending: ["M12 5v14", "m19 12-7 7-7-7"],
	};

	const icon = (paths) => {
		const svg = document.createElementNS(SVG_NS, "svg");
		svg.setAttribute("class", "icon");
		svg.setAttribute("viewBox", "0 0 24 24");
		svg.setAttribute("aria-hidden", "true");
		for (const d of paths) {
			const path = document.createElementNS(SVG_NS, "path");
			path.setAttribute("d", d);
			svg.append(path);
		}
		return svg;
	};

	const formatCell = (value) => {
		if (value === null || value === undefined) return { text: "NULL", isNull: true };
		if (typeof value === "object") return { text: JSON.stringify(value), isNull: false };
		return { text: String(value), isNull: false };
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
		bodyEl.querySelectorAll("th button")[state.columns.indexOf(key)].focus();
	};

	const renderTable = () => {
		const table = document.createElement("table");
		const headRow = table.createTHead().insertRow();
		const numericColumns = new Set(
			state.columns.filter((column) => state.rows.every((row) => row[column] === null || row[column] === undefined || isNumericValue(row[column]))),
		);
		for (const column of state.columns) {
			const th = document.createElement("th");
			th.scope = "col";
			if (numericColumns.has(column)) th.className = "num";
			const sort = state.sortKey === column ? (state.sortDir === 1 ? "ascending" : "descending") : "none";
			th.setAttribute("aria-sort", sort);
			const button = document.createElement("button");
			button.type = "button";
			button.append(document.createTextNode(column), icon(SORT_ICONS[sort]));
			button.addEventListener("click", () => toggleSort(column));
			th.append(button);
			headRow.append(th);
		}
		const tbody = table.createTBody();
		for (const row of sortedRows()) {
			const tr = tbody.insertRow();
			for (const column of state.columns) {
				const { text, isNull } = formatCell(row[column]);
				const td = tr.insertCell();
				td.textContent = text;
				td.title = text;
				const classes = [numericColumns.has(column) ? "num" : "", isNull ? "null" : ""].filter(Boolean);
				if (classes.length) td.className = classes.join(" ");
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
		downloadLabelEl.textContent = text;
		setTimeout(() => { downloadLabelEl.textContent = DOWNLOAD_LABEL; }, DOWNLOAD_FEEDBACK_MS);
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
