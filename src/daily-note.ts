import { App, TFile, moment, normalizePath } from "obsidian";

/** Obsidian 기본 데일리 노트 플러그인의 설정 (.obsidian/daily-notes.json) */
export interface DailyNoteConfig {
	folder: string;
	format: string;
	template: string;
}

export const DEFAULT_DAILY_CONFIG: DailyNoteConfig = { folder: "", format: "YYYY-MM-DD", template: "" };

export function parseDailyConfig(text: string | null): DailyNoteConfig {
	if (!text) return { ...DEFAULT_DAILY_CONFIG };
	try {
		const raw = JSON.parse(text) as Partial<Record<keyof DailyNoteConfig, unknown>>;
		const str = (v: unknown, d: string) => (typeof v === "string" && v.trim() ? v.trim() : d);
		return {
			folder: str(raw.folder, "").replace(/^\/+|\/+$/g, ""),
			format: str(raw.format, DEFAULT_DAILY_CONFIG.format),
			template: str(raw.template, ""),
		};
	} catch {
		return { ...DEFAULT_DAILY_CONFIG };
	}
}

/** YYYY-MM-DD 날짜의 데일리 노트 경로 */
export function dailyNotePath(config: DailyNoteConfig, date: string): string {
	const name = moment(date, "YYYY-MM-DD").format(config.format);
	return normalizePath(config.folder ? `${config.folder}/${name}.md` : `${name}.md`);
}

/** 데일리 노트 템플릿의 {{date}}, {{date:형식}}, {{time}}, {{title}}을 채운다 (Obsidian 기본 템플릿과 같은 규칙). */
export function fillDailyTemplate(template: string, config: DailyNoteConfig, date: string, title: string): string {
	const day = moment(date, "YYYY-MM-DD");
	return template
		.replace(/\{\{\s*date(?::([^}]+))?\s*\}\}/g, (_m, fmt?: string) => day.format(fmt?.trim() || config.format))
		.replace(/\{\{\s*time(?::([^}]+))?\s*\}\}/g, (_m, fmt?: string) => moment().format(fmt?.trim() || "HH:mm"))
		.replace(/\{\{\s*title\s*\}\}/g, title);
}

export async function readDailyConfig(app: App): Promise<DailyNoteConfig> {
	const path = normalizePath(`${app.vault.configDir}/daily-notes.json`);
	try {
		if (!(await app.vault.adapter.exists(path))) return { ...DEFAULT_DAILY_CONFIG };
		return parseDailyConfig(await app.vault.adapter.read(path));
	} catch {
		return { ...DEFAULT_DAILY_CONFIG };
	}
}

/** 데일리 노트를 찾고, 없으면 데일리 노트 템플릿으로 만든다. */
export async function getOrCreateDailyNote(app: App, config: DailyNoteConfig, date: string): Promise<TFile> {
	const path = dailyNotePath(config, date);
	const existing = app.vault.getAbstractFileByPath(path);
	if (existing instanceof TFile) return existing;

	let content = "";
	if (config.template) {
		const tpath = normalizePath(config.template.endsWith(".md") ? config.template : `${config.template}.md`);
		const tfile = app.vault.getAbstractFileByPath(tpath);
		if (tfile instanceof TFile) {
			const title = path.split("/").pop()?.replace(/\.md$/, "") ?? date;
			content = fillDailyTemplate(await app.vault.cachedRead(tfile), config, date, title);
		}
	}
	const folder = path.split("/").slice(0, -1).join("/");
	if (folder && !app.vault.getAbstractFileByPath(folder)) await app.vault.createFolder(folder);
	return app.vault.create(path, content);
}
