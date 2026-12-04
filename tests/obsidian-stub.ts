// In-memory stand-in for the Obsidian API: enough of the vault, metadata cache, workspace and UI
// classes for Media Diary's plugin code to run under Node.
import YAML from "yaml";
export { default as moment } from "moment";

export const notices: string[] = [];
export let obsidianLang = "ko";
export function setObsidianLang(l: string) { obsidianLang = l; }
export function getLanguage() { return obsidianLang; }
export function parseYaml(s: string): unknown { return YAML.parse(s); }
export function stringifyYaml(o: unknown): string { return YAML.stringify(o); }
export function setIcon() {}
export const normalizePath = (p: string) => p.replace(/\/+/g, "/").replace(/^\/|\/$/g, "");
export async function requestUrl() { throw new Error("no network in tests"); }
export function requireApiVersion() { return true; }

export class TAbstractFile { path = ""; name = ""; parent: TFolder | null = null; }
export class TFolder extends TAbstractFile {}
export class TFile extends TAbstractFile {
	get basename() { return this.name.replace(/\.[^.]+$/, ""); }
	get extension() { return this.name.split(".").pop() ?? ""; }
}

function frontmatterOf(text: string): Record<string, unknown> | undefined {
	const m = text.match(/^---\n([\s\S]*?)\n---/);
	if (!m) return undefined;
	try { return (YAML.parse(m[1]) ?? {}) as Record<string, unknown>; } catch { return undefined; }
}

export class MemoryVault {
	files = new Map<string, string>();
	folders = new Set<string>([""]);
	configDir = ".obsidian";
	private node(path: string): TAbstractFile | null {
		if (this.files.has(path)) { const f = new TFile(); f.path = path; f.name = path.split("/").pop()!; const parent = path.split("/").slice(0, -1).join("/"); const pf = new TFolder(); pf.path = parent || "/"; f.parent = pf; return f; }
		if (path && this.folders.has(path)) { const d = new TFolder(); d.path = path; d.name = path.split("/").pop()!; return d; }
		return null;
	}
	getAbstractFileByPath(p: string) { return this.node(normalizePath(p)); }
	getMarkdownFiles() { return [...this.files.keys()].filter((p) => p.endsWith(".md")).map((p) => this.node(p) as TFile); }
	async create(path: string, data: string) { path = normalizePath(path); if (this.files.has(path)) throw new Error("exists " + path); this.files.set(path, data); return this.node(path) as TFile; }
	async createFolder(path: string) { this.folders.add(normalizePath(path)); }
	async read(f: TFile) { return this.files.get(f.path)!; }
	async cachedRead(f: TFile) { return this.files.get(f.path)!; }
	async process(f: TFile, fn: (s: string) => string) { const next = fn(this.files.get(f.path)!); this.files.set(f.path, next); return next; }
	adapter = { exists: async (p: string) => this.files.has(p), read: async (p: string) => this.files.get(p)! };
}

export class App {
	vault = new MemoryVault();
	opened: string[] = [];
	ribbonItems: { id: string; title: string; buttonEl: unknown }[] = [];
	workspace = {
		leftRibbon: { items: this.ribbonItems },
		getLeaf: () => ({ openFile: async (f: TFile) => { this.opened.push(f.path); } }),
		getActiveViewOfType: () => null,
	};
	metadataCache = { getFileCache: (f: TFile) => ({ frontmatter: frontmatterOf(this.vault.files.get(f.path) ?? "") }) };
	fileManager = {
		processFrontMatter: async (f: TFile, fn: (fm: Record<string, unknown>) => void) => {
			const text = this.vault.files.get(f.path)!;
			const m = text.match(/^---\n([\s\S]*?)\n---/);
			const fm = (m ? YAML.parse(m[1]) : {}) ?? {};
			fn(fm);
			const body = m ? text.slice(m[0].length) : "\n" + text;
			this.vault.files.set(f.path, `---\n${YAML.stringify(fm).trimEnd()}\n---${body}`);
		},
		renameFile: async (f: TFile, to: string) => { const v = this.vault.files.get(f.path)!; this.vault.files.delete(f.path); this.vault.files.set(normalizePath(to), v); },
	};
}

export class Notice { constructor(m: string) { notices.push(m); } }
export const commands = new Map<string, string>();
export class Plugin {
	app: App; manifest = { id: "media-diary", name: "Media Diary" }; data: unknown = null;
	registerEvent() {}
	register() {}
	constructor(app: App) { this.app = app; }
	addCommand(c: { id: string; name: string }) { commands.set(c.id, c.name); return c; }
	removeCommand(id: string) { commands.delete(id); }
	addRibbonIcon(_icon: string, title: string) {
		const attrs: Record<string, string> = { "aria-label": title };
		const el = { attrs, setAttr(k: string, v: string) { attrs[k] = v; } };
		this.app.ribbonItems.push({ id: `${this.manifest.id}:${title}`, title, buttonEl: el });
		return el;
	}
	addSettingTab() {}
	async loadData() { return this.data; }
	async saveData(d: unknown) { this.data = JSON.parse(JSON.stringify(d)); }
}
export class PluginSettingTab { constructor(..._a: unknown[]) {} }
export class Modal { app: unknown; scope = { register() {} }; constructor(app: unknown) { this.app = app; } open() {} close() {} }
export class SuggestModal<T> extends Modal { setPlaceholder(_s: string) {} }
export class FuzzySuggestModal<T> extends SuggestModal<T> {}
export class AbstractInputSuggest<T> { constructor(..._a: unknown[]) {} }
export class Setting {} export class ButtonComponent {} export class DropdownComponent {} export class TextComponent {} export class TextAreaComponent {}
export class MarkdownView {}
export type RequestUrlResponse = { status: number; text: string };
