import { MediaType } from "./types";
import { asMediaType, parseStatus, StatusKey } from "./status";
import { groupOf } from "./types";

/** 결산·보기에 쓰는 다이어리 노트 한 편의 요약 */
export interface DiaryEntry {
	path: string;
	/** 링크용 이름 (확장자 없는 파일 이름) */
	basename: string;
	type: MediaType;
	title: string;
	/** 0이면 별점 없음 */
	rating: number;
	status: StatusKey | null;
	/** YYYY-MM-DD, 정렬됨 */
	watchedDates: string[];
	/** 노트를 만든 날 (YYYY-MM-DD) */
	created: string;
	genres: string[];
	oneLiner: string;
}

const DATE = /^\d{4}-\d{2}-\d{2}$/;

function asString(v: unknown): string {
	if (typeof v === "string") return v.trim();
	if (typeof v === "number") return String(v);
	return "";
}

function asList(v: unknown): string[] {
	if (Array.isArray(v)) return v.map(asString).filter(Boolean);
	const s = asString(v);
	return s ? [s] : [];
}

function asDate(v: unknown): string {
	// YAML 날짜는 문자열로 오지만, 다른 도구가 만든 노트에서는 Date 객체일 수도 있다.
	if (v instanceof Date && !isNaN(v.getTime())) return v.toISOString().slice(0, 10);
	const s = asString(v).slice(0, 10);
	return DATE.test(s) ? s : "";
}

/**
 * 프런트매터로 다이어리 노트인지 판단하고 요약을 만든다.
 * Media Diary가 만든 노트에는 type과 source_id가 있다. 둘 중 하나라도 없으면 다이어리 노트가 아니다.
 */
export function entryFromFrontmatter(path: string, basename: string, fm: Record<string, unknown> | undefined): DiaryEntry | null {
	if (!fm) return null;
	const type = asMediaType(fm["type"]);
	if (!type || !asString(fm["source_id"])) return null;
	const rating = Number(fm["my_rating"]);
	return {
		path,
		basename,
		type,
		title: asString(fm["title"]) || basename,
		rating: isFinite(rating) && rating > 0 ? Math.min(5, rating) : 0,
		status: parseStatus(groupOf(type), fm["status"]),
		watchedDates: asList(fm["watched_dates"]).map(asDate).filter(Boolean).sort(),
		created: asDate(fm["created"]),
		genres: asList(fm["genres"]),
		oneLiner: asString(fm["one_liner"]),
	};
}

/** 그해에 감상한 날짜들. 감상 날짜가 없으면 '감상함' 상태로 그해에 만든 노트를 그날 본 것으로 본다. */
export function datesInYear(e: DiaryEntry, year: number): string[] {
	const prefix = `${year}-`;
	const dates = e.watchedDates.filter((d) => d.startsWith(prefix));
	if (dates.length) return dates;
	if (!e.watchedDates.length && e.status === "done" && e.created.startsWith(prefix)) return [e.created];
	return [];
}

/** 기록이 있는 연도 (최근 순) */
export function yearsWithEntries(entries: DiaryEntry[]): number[] {
	const years = new Set<number>();
	for (const e of entries) {
		for (const d of e.watchedDates) years.add(Number(d.slice(0, 4)));
		if (!e.watchedDates.length && e.status === "done" && e.created) years.add(Number(e.created.slice(0, 4)));
	}
	return [...years].filter((y) => y > 1900).sort((a, b) => b - a);
}

/** 가장 최근 감상 날짜 */
export function lastWatched(dates: string[]): string {
	return [...dates].sort().at(-1) ?? "";
}

/** 연말 결산에 함께 넣는 책 (Bookdrop 책 노트) */
export interface BookEntry {
	path: string;
	basename: string;
	title: string;
	authors: string[];
	/** 다 읽은 날 (YYYY-MM-DD) */
	finished: string;
	rating: number;
	oneLiner: string;
}

/** Bookdrop이 없을 때 책 노트를 알아보는 방법: book 태그나 ISBN이 있는 노트 */
export function looksLikeBookNote(fm: Record<string, unknown> | undefined): boolean {
	if (!fm) return false;
	const tags = asList(fm["tags"]).map((t) => t.replace(/^#/, "").toLowerCase());
	return tags.includes("book") || tags.includes("books") || !!asString(fm["isbn"]);
}

/** 다 읽은 날이 있는 책 노트만 결산에 들어간다. Media Diary 노트는 책이 아니다. */
export function bookFromFrontmatter(path: string, basename: string, fm: Record<string, unknown> | undefined): BookEntry | null {
	if (!fm || entryFromFrontmatter(path, basename, fm)) return null;
	const finished = asDate(fm["finished"]);
	if (!finished) return null;
	const rating = Number(fm["rating"]);
	return {
		path,
		basename,
		title: asString(fm["title"]) || basename,
		authors: asList(fm["author"] ?? fm["authors"]),
		finished,
		rating: isFinite(rating) && rating > 0 ? Math.min(5, rating) : 0,
		oneLiner: asString(fm["one_liner"]),
	};
}
