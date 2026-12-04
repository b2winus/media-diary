import { Key, t } from "./i18n";
import { MEDIA_TYPES, MediaType } from "./types";
import { BookEntry, DiaryEntry, datesInYear, lastWatched } from "./library";
import { starString } from "./note-body";

export const RECAP_START = "%% media-diary-recap:start %%";
export const RECAP_END = "%% media-diary-recap:end %%";

interface Watched {
	entry: DiaryEntry;
	/** 그해의 감상 날짜들 */
	dates: string[];
}

function link(e: DiaryEntry): string {
	return `[[${e.basename}]]`;
}

function bar(n: number, max: number): string {
	if (!n) return "";
	return "█".repeat(Math.max(1, Math.round((n / max) * 20)));
}

function avg(nums: number[]): number {
	return nums.length ? Math.round((nums.reduce((a, b) => a + b, 0) / nums.length) * 10) / 10 : 0;
}

/** 별점 평균을 0.5 단위 별로 (3.9 → ★★★★) */
function avgStars(n: number): string {
	return starString(Math.round(n * 2) / 2);
}

function ratingText(r: number): string {
	return r ? `${starString(r)} ${r}` : "";
}

/** 별점이 높은 순, 같으면 최근에 본 순 */
function byRating(a: Watched, b: Watched): number {
	return b.entry.rating - a.entry.rating || lastWatched(b.dates).localeCompare(lastWatched(a.dates));
}

function line(w: Watched): string {
	const parts = [link(w.entry), ratingText(w.entry.rating)].filter(Boolean).join(" ");
	return w.entry.oneLiner ? `${parts} — ${w.entry.oneLiner}` : parts;
}

/** 결산 본문 (시작·끝 표시 포함). 그해 기록이 없으면 그 사실만 적는다. books: Bookdrop 책 노트 (다 읽은 날이 있는 것) */
export function buildRecap(entries: DiaryEntry[], year: number, books: BookEntry[] = []): string {
	const watched: Watched[] = entries
		.map((entry) => ({ entry, dates: datesInYear(entry, year) }))
		.filter((w) => w.dates.length > 0);
	const read = books
		.filter((b) => b.finished.startsWith(`${year}-`))
		.sort((a, b) => b.rating - a.rating || b.finished.localeCompare(a.finished));

	const out: string[] = [RECAP_START, `> [!info] ${t("recap.notice")}`, ""];
	if (!watched.length && !read.length) {
		out.push(t("recap.empty", { year }), "", RECAP_END);
		return out.join("\n");
	}
	if (!watched.length) {
		out.push(`## ${t("recap.h.summary")}`, "", `- ${t("recap.booksTotal", { count: read.length })}`, "");
		out.push(...bookSection(read), RECAP_END);
		return out.join("\n");
	}

	const rated = watched.filter((w) => w.entry.rating > 0);
	const rewatched = watched.filter((w) => w.dates.length > 1);
	const byMonth = Array.from({ length: 12 }, () => 0);
	for (const w of watched) for (const d of w.dates) byMonth[Number(d.slice(5, 7)) - 1]++;
	const busiest = byMonth.indexOf(Math.max(...byMonth));
	const overall = avg(rated.map((w) => w.entry.rating));

	// 한눈에
	out.push(`## ${t("recap.h.summary")}`, "");
	out.push(`- ${t("recap.total", { count: watched.length })}${rewatched.length ? ` ${t("recap.rewatchedNote", { count: rewatched.length })}` : ""}`);
	if (rated.length) out.push(`- ${t("recap.avg", { stars: avgStars(overall), avg: overall, count: rated.length })}`);
	out.push(`- ${t("recap.busiest", { month: t(`month.${busiest + 1}` as Key), count: byMonth[busiest] })}`);
	if (read.length) out.push(`- ${t("recap.booksTotal", { count: read.length })}`);
	out.push("");

	// 유형별
	const types = MEDIA_TYPES.filter((type) => watched.some((w) => w.entry.type === type));
	out.push(`## ${t("recap.h.byType")}`, "");
	out.push(`| ${t("recap.col.type")} | ${t("recap.col.count")} | ${t("recap.col.avg")} |`, "| --- | --- | --- |");
	for (const type of types) {
		const list = watched.filter((w) => w.entry.type === type);
		const a = avg(list.filter((w) => w.entry.rating > 0).map((w) => w.entry.rating));
		out.push(`| ${t(`type.${type}` as Key)} | ${list.length} | ${a ? `${avgStars(a)} ${a}` : "—"} |`);
	}
	out.push("");

	// 올해의 작품: 유형마다 별점이 가장 높은 작품
	const best = types
		.map((type): [MediaType, Watched | undefined] => [type, rated.filter((w) => w.entry.type === type).sort(byRating)[0]])
		.filter((x): x is [MediaType, Watched] => !!x[1]);
	if (best.length) {
		out.push(`## ${t("recap.h.best", { year })}`, "");
		for (const [type, w] of best) out.push(`- **${t(`type.${type}` as Key)}** · ${line(w)}`);
		out.push("");
	}

	// 별 다섯 개
	const perfect = rated.filter((w) => w.entry.rating === 5).sort(byRating);
	if (perfect.length) {
		out.push(`## ${t("recap.h.perfect")}`, "");
		for (const w of perfect) out.push(`- ${line(w)}`);
		out.push("");
	}

	// 별점 분포
	if (rated.length) {
		const steps = [5, 4.5, 4, 3.5, 3, 2.5, 2, 1.5, 1, 0.5];
		const counts = steps.map((r) => rated.filter((w) => w.entry.rating === r).length);
		const max = Math.max(...counts);
		out.push(`## ${t("recap.h.distribution")}`, "");
		out.push(`| ${t("recap.col.rating")} | ${t("recap.col.count")} | |`, "| --- | --- | --- |");
		steps.forEach((r, i) => {
			if (counts[i]) out.push(`| ${starString(r)} | ${counts[i]} | ${bar(counts[i], max)} |`);
		});
		out.push("");
	}

	// 월별 기록 (감상 횟수: 다시 본 것도 센다)
	const maxMonth = Math.max(...byMonth);
	out.push(`## ${t("recap.h.monthly")}`, "");
	out.push(`| ${t("recap.col.month")} | ${t("recap.col.watches")} | |`, "| --- | --- | --- |");
	byMonth.forEach((n, i) => out.push(`| ${t(`month.${i + 1}` as Key)} | ${n} | ${bar(n, maxMonth)} |`));
	out.push("");

	// 많이 본 장르
	const genreCount = new Map<string, number>();
	for (const w of watched) for (const g of w.entry.genres) genreCount.set(g, (genreCount.get(g) ?? 0) + 1);
	const genres = [...genreCount.entries()].sort((a, b) => b[1] - a[1] || a[0].localeCompare(b[0])).slice(0, 5);
	if (genres.length) {
		out.push(`## ${t("recap.h.genres")}`, "");
		genres.forEach(([g, n], i) => out.push(`${i + 1}. ${g} — ${t("recap.titles", { count: n })}`));
		out.push("");
	}

	// 다시 본 작품
	if (rewatched.length) {
		out.push(`## ${t("recap.h.rewatched")}`, "");
		for (const w of rewatched.sort((a, b) => b.dates.length - a.dates.length)) {
			out.push(`- ${link(w.entry)} · ${t("recap.times", { count: w.dates.length })}`);
		}
		out.push("");
	}

	// 한줄평 모음
	const withLines = watched.filter((w) => w.entry.oneLiner).sort(byRating).slice(0, 10);
	if (withLines.length) {
		out.push(`## ${t("recap.h.oneLiners")}`, "");
		for (const w of withLines) {
			out.push(`> **${link(w.entry)}** ${ratingText(w.entry.rating)}`.trimEnd(), `> ${w.entry.oneLiner}`, "");
		}
	}

	if (read.length) out.push(...bookSection(read));
	out.push(RECAP_END);
	return out.join("\n");
}

/** 올해 읽은 책 (Bookdrop): 별점 높은 순, 같으면 최근에 다 읽은 순 */
function bookSection(read: BookEntry[]): string[] {
	const rated = read.filter((b) => b.rating > 0);
	const out = [`## ${t("recap.h.books")}`, ""];
	if (rated.length) {
		const a = avg(rated.map((b) => b.rating));
		out.push(t("recap.booksAvg", { count: read.length, stars: avgStars(a), avg: a }), "");
	}
	for (const b of read) {
		const by = b.authors.length ? ` (${b.authors.slice(0, 2).join(", ")})` : "";
		const head = [`[[${b.basename}]]${by}`, ratingText(b.rating)].filter(Boolean).join(" ");
		out.push(`- ${b.oneLiner ? `${head} — ${b.oneLiner}` : head}`);
	}
	out.push("");
	return out;
}

/** 기존 결산 노트의 표시 사이만 새 결산으로 바꾼다. 표시가 없으면 끝에 붙인다. 바깥에 쓴 글은 그대로 둔다. */
export function replaceRecapBlock(existing: string, block: string): string {
	const start = existing.indexOf(RECAP_START);
	const end = existing.indexOf(RECAP_END);
	if (start !== -1 && end > start) {
		return existing.slice(0, start) + block + existing.slice(end + RECAP_END.length);
	}
	return `${existing.replace(/\s+$/, "")}\n\n${block}\n`;
}

/**
 * 맨 위 제목이 예전 언어로 만든 기본 제목(예: '# 2026 in media')이면 지금 언어의 제목으로 바꾼다.
 * 직접 고친 제목은 그대로 둔다.
 */
export function relabelRecapTitle(content: string, defaultTitles: string[], title: string): string {
	const m = content.match(/^# (.+)\n/);
	if (!m || !defaultTitles.includes(m[1].trim()) || m[1].trim() === title) return content;
	return `# ${title}\n` + content.slice(m[0].length);
}

export function newRecapNote(year: number, block: string): string {
	return `# ${t("recap.title", { year })}\n\n${block}\n`;
}
