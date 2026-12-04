import { MediaType } from "./types";

/**
 * 회차·화수 진도.
 * - 드라마: `last_episode: S1E5` (시즌·회차)
 * - 애니: `last_episode: 5`
 * - 웹툰·만화: `last_chapter: 120`
 * 별점이나 한마디를 남긴 회차는 본문의 '회차 기록'(웹툰·만화는 '화별 기록') 표에 한 줄씩 쌓인다.
 */

export interface EpisodeRef {
	season: number;
	episode: number;
}

export interface SeasonInfo {
	season: number;
	episodes: number;
	name?: string;
}

export type ProgressKind = "episode" | "seasonEpisode" | "chapter";

export function progressKind(type: MediaType): ProgressKind | null {
	if (type === "series") return "seasonEpisode";
	if (type === "anime") return "episode";
	if (type === "webtoon" || type === "manga") return "chapter";
	return null;
}

/** 진도를 적는 프런트매터 속성 */
export function progressField(kind: ProgressKind): "last_episode" | "last_chapter" {
	return kind === "chapter" ? "last_chapter" : "last_episode";
}

/** "S1E5", "s01e05", "1x5", 숫자 5(→ 시즌 1) 를 읽는다 */
export function parseEpisode(value: unknown): EpisodeRef | null {
	if (typeof value === "number" && Number.isInteger(value) && value > 0) return { season: 1, episode: value };
	if (typeof value !== "string") return null;
	const v = value.trim();
	let m = v.match(/^s(\d+)\s*e(\d+)$/i) ?? v.match(/^(\d+)\s*x\s*(\d+)$/i);
	if (m) return { season: Number(m[1]), episode: Number(m[2]) };
	m = v.match(/^(\d+)$/);
	return m ? { season: 1, episode: Number(m[1]) } : null;
}

export function formatEpisode(e: EpisodeRef): string {
	return `S${e.season}E${e.episode}`;
}

export function parseCount(value: unknown): number {
	const n = typeof value === "number" ? value : typeof value === "string" ? Number(value.trim()) : 0;
	return Number.isInteger(n) && n > 0 ? n : 0;
}

/** 다음 회차. 시즌 정보가 있으면 시즌의 마지막 회 다음은 다음 시즌 1회. 마지막 시즌의 마지막 회면 그대로. */
export function nextEpisode(current: EpisodeRef | null, seasons: SeasonInfo[]): EpisodeRef {
	const list = seasons.filter((s) => s.season > 0 && s.episodes > 0).sort((a, b) => a.season - b.season);
	if (!current) return { season: list[0]?.season ?? 1, episode: 1 };
	const here = list.find((s) => s.season === current.season);
	if (here && current.episode >= here.episodes) {
		const next = list.find((s) => s.season > current.season);
		return next ? { season: next.season, episode: 1 } : current;
	}
	return { season: current.season, episode: current.episode + 1 };
}

/** 마지막 시즌의 마지막 회인지 (시즌 정보가 없으면 알 수 없으므로 false) */
export function isLastEpisode(e: EpisodeRef, seasons: SeasonInfo[]): boolean {
	const list = seasons.filter((s) => s.season > 0 && s.episodes > 0);
	if (!list.length) return false;
	const last = list.reduce((a, b) => (b.season > a.season ? b : a));
	return e.season === last.season && e.episode >= last.episodes;
}

/** 다 봤는지/읽었는지. 끝난 작품(완결·종영)이고 마지막 회·화에 닿았을 때만 true */
export function reachedEnd(args: { done: number; total: number; finished: boolean }): boolean {
	return args.finished && args.total > 0 && args.done >= args.total;
}

/**
 * 진도 표에 한 줄을 넣거나 같은 회차의 줄을 바꾼다.
 * 표는 '## 제목' 섹션 안에 있고, 없으면 섹션과 표 머리를 만든다. 회차 순서대로 정렬한다.
 */
export function upsertProgressRow(
	content: string,
	headings: string[],
	header: string[],
	key: string,
	cells: string[],
	order: (key: string) => number,
	/** 섹션이 없을 때 이 제목들 중 처음 나오는 것 바로 위에 만든다 (예: 참고 링크, 메모). 없으면 노트 끝 */
	beforeHeadings: string[] = [],
): string {
	const esc = (c: string) => c.replace(/\|/g, "\\|").replace(/\n/g, " ").trim();
	const row = `| ${[key, ...cells].map(esc).join(" | ")} |`;
	const lines = content.split("\n");
	let fmEnd = 0;
	if (lines[0]?.trim() === "---") {
		for (let i = 1; i < lines.length; i++) if (lines[i].trim() === "---") { fmEnd = i + 1; break; }
	}
	const names = new Set(headings);
	let h = -1;
	for (let i = fmEnd; i < lines.length; i++) {
		const m = lines[i].match(/^##\s+(.+?)\s*$/);
		if (m && names.has(m[1])) { h = i; break; }
	}
	const headRow = `| ${header.map(esc).join(" | ")} |`;
	const sepRow = `| ${header.map(() => "---").join(" | ")} |`;
	if (h === -1) {
		const before = new Set(beforeHeadings);
		for (let i = fmEnd; i < lines.length; i++) {
			const m = lines[i].match(/^##\s+(.+?)\s*$/);
			if (m && before.has(m[1])) {
				return [...lines.slice(0, i), `## ${headings[0]}`, "", headRow, sepRow, row, "", ...lines.slice(i)].join("\n");
			}
		}
		const base = content.replace(/\s+$/, "");
		return `${base}\n\n## ${headings[0]}\n\n${headRow}\n${sepRow}\n${row}\n`;
	}
	let end = lines.length;
	for (let i = h + 1; i < lines.length; i++) if (/^#{1,2}\s/.test(lines[i])) { end = i; break; }

	// 섹션 안의 표 줄들 (머리·구분 줄 다음의 | 줄)
	const tableStart = lines.findIndex((l, i) => i > h && i < end && l.trim().startsWith("|"));
	if (tableStart === -1) {
		const insertAt = h + 1;
		const block = ["", headRow, sepRow, row];
		const rest = lines.slice(insertAt);
		return [...lines.slice(0, insertAt), ...block, ...(rest[0]?.trim() ? [""] : []), ...rest].join("\n");
	}
	let tableEnd = tableStart;
	while (tableEnd < end && lines[tableEnd].trim().startsWith("|")) tableEnd++;
	const body = lines.slice(tableStart + 2, tableEnd);
	const firstCell = (l: string) => (l.split("|")[1] ?? "").trim();
	const kept = body.filter((l) => firstCell(l) !== key);
	kept.push(row);
	kept.sort((a, b) => order(firstCell(a)) - order(firstCell(b)));
	return [...lines.slice(0, tableStart + 2), ...kept, ...lines.slice(tableEnd)].join("\n");
}

/** 표 정렬용: S2E3 → 2003, 120 → 120 */
export function progressOrder(key: string): number {
	const e = parseEpisode(key);
	return e ? e.season * 100000 + e.episode : Number.MAX_SAFE_INTEGER;
}
