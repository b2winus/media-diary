import { getLanguage } from "obsidian";
import { en, Key } from "./lang/en";
import { ko } from "./lang/ko";
import { zh } from "./lang/zh";
import { ja } from "./lang/ja";
import { fr } from "./lang/fr";
import { es } from "./lang/es";

export type { Key };
export type Lang = "en" | "ko" | "zh" | "ja" | "fr" | "es";
export type LangSetting = "auto" | Lang;

const dictionaries: Record<Lang, Record<Key, string>> = { en, ko, zh, ja, fr, es };

/** 각 언어를 그 언어로 쓴 이름 (설정 목록에 표시) */
export const LANG_NAMES: Record<Lang, string> = {
	en: "English",
	ko: "한국어",
	zh: "中文（简体）",
	ja: "日本語",
	fr: "Français",
	es: "Español",
};

/** 지원하는 화면 언어 */
export const MEDIA_LANGS: Lang[] = ["ko", "en", "zh", "ja", "fr", "es"];

let current: Lang = "en";

/** Obsidian's display language, mapped to one Media Diary supports (English otherwise). Traditional Chinese uses the Simplified strings for now. */
export function detectObsidianLanguage(): Lang {
	const code = getLanguage().toLowerCase();
	for (const lang of MEDIA_LANGS) if (code === lang || code.startsWith(`${lang}-`)) return lang;
	return "en";
}

export function setLanguage(setting: LangSetting): void {
	current = setting === "auto" ? detectObsidianLanguage() : setting;
}

export function getLang(): Lang {
	return current;
}

export function t(key: Key, vars?: Record<string, string | number>): string {
	let s = dictionaries[current][key] ?? en[key] ?? key;
	if (vars) {
		for (const [k, v] of Object.entries(vars)) s = s.split(`{${k}}`).join(String(v));
	}
	return s;
}

/** 지정한 언어의 문구 (지금 화면 언어와 상관없이) */
export function tFor(lang: Lang, key: Key, vars?: Record<string, string | number>): string {
	let s = dictionaries[lang][key] ?? en[key] ?? key;
	if (vars) {
		for (const [k, v] of Object.entries(vars)) s = s.split(`{${k}}`).join(String(v));
	}
	return s;
}

/** 모든 언어의 문구 (중복 없이). 저장된 값이 어느 언어로 쓰였든 알아보기 위해 쓴다. */
export function allLabels(key: Key): string[] {
	const out: string[] = [];
	for (const lang of MEDIA_LANGS) {
		const v = dictionaries[lang][key];
		if (v && !out.includes(v)) out.push(v);
	}
	return out;
}

/** 변수 이름이 사전에 있는지 확인하고 번역한다 (없으면 원래 값). */
export function tMaybe(key: string): string {
	return key in en ? t(key as Key) : "";
}
