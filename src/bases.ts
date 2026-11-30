import { Key, allLabels, t } from "./i18n";
import { MEDIA_TYPES } from "./types";
import { allStatusLabels } from "./status";

/**
 * Media Diary 노트를 모아 보는 .base 파일.
 * 문법: https://help.obsidian.md/bases/syntax
 *
 * 보기 다섯 개(올해 본 작품 · 별점 높은 순 · 보고 싶은 작품 · 감상 중 · 유형별 갤러리)는 Media Diary가 관리한다.
 * '보기 만들기'를 다시 실행하거나 화면 언어를 바꾸면 이 다섯 보기를 지금 언어로 다시 쓰고,
 * 사용자가 직접 추가한 보기·속성·식은 그대로 둔다.
 */

type Json = Record<string, unknown>;

export interface BaseConfig {
	filters: Json;
	formulas: Record<string, string>;
	properties: Record<string, { displayName: string }>;
	views: Json[];
}

export const MANAGED_VIEWS = ["thisYear", "topRated", "wantList", "inProgress", "gallery"] as const;

const COLUMNS: [string, Key][] = [
	["file.name", "bases.col.title"],
	["formula.type_label", "bases.col.type"],
	["stars", "bases.col.stars"],
	["my_rating", "bases.col.score"],
	["one_liner", "bases.col.oneLiner"],
	["last_watched", "bases.col.lastWatched"],
	["year", "bases.col.year"],
	["genres", "bases.col.genres"],
	["status", "bases.col.status"],
	["last_chapter", "bases.col.lastChapter"],
];

/** Bases 식 안의 문자열 */
function s(value: string): string {
	return JSON.stringify(value);
}

function statusIs(key: "want" | "doing"): string[] {
	return allStatusLabels(key).map((l) => `status == ${s(l)}`);
}

/** Media Diary가 만든 보기의 이름 (두 언어 모두). 이 이름의 보기만 새로 고칠 때 바꾼다. */
export function managedViewNames(): string[] {
	return MANAGED_VIEWS.flatMap((k) => allLabels(`bases.view.${k}` as Key));
}

/** 지금 화면 언어로 만든 기본 설정 */
export function buildBaseConfig(): BaseConfig {
	const typeLabel = MEDIA_TYPES.reduceRight(
		(rest, type) => `if(type == ${s(type)}, ${s(t(`type.${type}` as Key))}, ${rest})`,
		`""`,
	);
	// 감상 날짜 목록을 글자로 바꿔 올해 연도가 들어 있는지 본다.
	// 날짜가 날짜형으로 읽히든 글자형으로 읽히든 같은 결과가 나온다.
	const thisYear = `watched_dates.toString().contains(today().format("YYYY"))`;
	const name = (k: (typeof MANAGED_VIEWS)[number]) => t(`bases.view.${k}` as Key);

	return {
		filters: {
			and: ["source_id", { or: MEDIA_TYPES.map((type) => `type == ${s(type)}`) }],
		},
		formulas: { type_label: typeLabel },
		properties: Object.fromEntries(COLUMNS.map(([prop, key]) => [prop, { displayName: t(key) }])),
		views: [
			{
				type: "table",
				name: name("thisYear"),
				filters: { and: ["watched_dates", thisYear] },
				order: ["file.name", "formula.type_label", "stars", "one_liner", "last_watched"],
				sort: [{ property: "last_watched", direction: "DESC" }],
			},
			{
				type: "table",
				name: name("topRated"),
				filters: { and: ["my_rating"] },
				order: ["file.name", "formula.type_label", "stars", "year", "one_liner"],
				sort: [
					{ property: "my_rating", direction: "DESC" },
					{ property: "last_watched", direction: "DESC" },
				],
			},
			{
				type: "cards",
				name: name("wantList"),
				filters: { or: statusIs("want") },
				image: "note.cover",
				order: ["file.name", "formula.type_label", "year"],
			},
			{
				type: "table",
				name: name("inProgress"),
				filters: { or: statusIs("doing") },
				order: ["file.name", "formula.type_label", "last_chapter", "last_watched"],
			},
			{
				type: "cards",
				name: name("gallery"),
				groupBy: { property: "formula.type_label", direction: "ASC" },
				image: "note.cover",
				order: ["file.name", "stars", "year"],
				sort: [{ property: "last_watched", direction: "DESC" }],
			},
		],
	};
}

function isObject(v: unknown): v is Json {
	return !!v && typeof v === "object" && !Array.isArray(v);
}

/**
 * 기존 파일 설정에 새 기본 설정을 합친다.
 * - 전체 필터: Media Diary 노트만 보이도록 새 것으로
 * - 식·속성: 사용자 것을 두고, Media Diary 것만 새 값으로
 * - 보기: Media Diary 보기 다섯 개(어느 언어 이름이든)는 새 것으로 맨 앞에, 나머지 보기는 그 뒤에 그대로
 */
export function mergeBaseConfig(existing: unknown, fresh: BaseConfig): BaseConfig {
	if (!isObject(existing)) return fresh;
	const managed = new Set(managedViewNames());
	const oldViews = Array.isArray(existing["views"]) ? (existing["views"] as unknown[]).filter(isObject) : [];
	const userViews = oldViews.filter((v) => !(typeof v["name"] === "string" && managed.has(v["name"])));
	const oldFormulas = isObject(existing["formulas"]) ? (existing["formulas"] as Record<string, string>) : {};
	const oldProps = isObject(existing["properties"]) ? (existing["properties"] as BaseConfig["properties"]) : {};
	return {
		filters: fresh.filters,
		formulas: { ...oldFormulas, ...fresh.formulas },
		properties: { ...oldProps, ...fresh.properties },
		views: [...fresh.views, ...userViews],
	};
}

/** 파일 내용: 안내 주석 + YAML. stringify는 Obsidian의 stringifyYaml을 받는다. */
export function baseFileText(config: BaseConfig, stringify: (o: unknown) => string): string {
	return `# ${t("bases.comment")}\n${stringify(config)}`;
}

/** 이 보기 파일의 이름들 (두 언어). 언어를 바꿔도 같은 파일을 찾는다. */
export function baseFileNames(): string[] {
	return allLabels("bases.fileName").map((n) => `${n}.base`);
}
