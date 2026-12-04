import YAML from "yaml";
import { eq, done } from "./harness";
import { entryFromFrontmatter, datesInYear, yearsWithEntries, lastWatched, bookFromFrontmatter, looksLikeBookNote } from "../src/library";
import { buildBaseConfig, mergeBaseConfig, baseFileText, managedViewNames } from "../src/bases";
import { buildRecap, replaceRecapBlock, newRecapNote, relabelRecapTitle, RECAP_START, RECAP_END } from "../src/recap";
import { upsertSectionLine, replaceSection } from "../src/note-body";
import { dailyNotePath, parseDailyConfig, fillDailyTemplate } from "../src/daily-note";
import { Lang, MEDIA_LANGS, allLabels, setLanguage, t, tFor } from "../src/i18n";
import { en } from "../src/lang/en";
import { formatEpisode, isLastEpisode, nextEpisode, parseCount, parseEpisode, progressKind, progressOrder, reachedEnd, upsertProgressRow } from "../src/progress";
import { defaultSiteLines, parseSites, referenceMarkdown } from "../src/references";
import { defaultTemplate, isDefaultTemplate } from "../src/template";


setLanguage("ko");
const mk = (name: string, fm: Record<string, unknown>) => entryFromFrontmatter(`Media Diary/${name}.md`, name, fm);
eq("non-diary note ignored", [mk("x", { type: "movie" }), mk("x", { type: "book", source_id: "a" })], [null, null]);
const e1 = mk("기생충 (2019)", { type: "movie", source_id: "tmdb:movie:1", my_rating: 5, status: "봤음", watched_dates: ["2026-03-02", "2025-12-30"], genres: ["드라마", "스릴러"], one_liner: "계단의 영화", created: "2025-12-30" })!;
const e2 = mk("나의 아저씨 (2018)", { type: "series", source_id: "tmdb:tv:2", my_rating: 4.5, status: "watched", watched_dates: ["2026-08-01", "2026-08-20"], genres: ["드라마"], one_liner: "버티는 사람들" })!;
const e3 = mk("The Winning (2024)", { type: "album", source_id: "itunes:3", my_rating: "4", status: "들음", watched_dates: [], created: "2026-08-15", genres: ["K-Pop"] })!;
const e4 = mk("나 혼자만 레벨업 (2018)", { type: "webtoon", source_id: "anilist:4", status: "읽고싶음", created: "2026-05-01" })!;
const e5 = mk("Old (2020)", { type: "movie", source_id: "tmdb:movie:5", my_rating: 3, status: "봤음", watched_dates: ["2024-02-02"] })!;
const entries = [e1, e2, e3, e4, e5];
eq("entry parsed (English status too)", [e1.status, e2.status, e1.watchedDates], ["done", "done", ["2025-12-30", "2026-03-02"]]);
eq("datesInYear", [datesInYear(e1, 2026), datesInYear(e3, 2026), datesInYear(e4, 2026)], [["2026-03-02"], ["2026-08-15"], []]);
eq("years with entries", yearsWithEntries(entries), [2026, 2025, 2024]);
eq("lastWatched", lastWatched(["2026-08-01", "2026-08-20", "2025-01-01"]), "2026-08-20");

// ── Bases: fresh config in each language
const ko = buildBaseConfig();
eq("ko view names", ko.views.map((v) => v["name"]), ["올해 본 작품", "별점 높은 순", "보고 싶은 작품", "감상 중", "유형별 갤러리"]);
eq("ko column names", [ko.properties["file.name"].displayName, ko.properties["stars"].displayName], ["제목", "별점"]);
eq("ko type label formula", ko.formulas["type_label"].includes('if(type == "movie", "영화"'), true);
const koText = baseFileText(ko, (o) => YAML.stringify(o));
const reparsed = YAML.parse(koText) as typeof ko;
eq("ko file round-trips as YAML", reparsed.views.length === 5 && JSON.stringify(reparsed.filters) === JSON.stringify(ko.filters), true);
eq("this-year view guarded by watched_dates", reparsed.views[0]["filters"], { and: ["watched_dates", 'watched_dates.toString().contains(today().format("YYYY"))'] });
eq("want view covers both languages", ["보고싶음", "읽고싶음", "듣고싶음", "want to watch", "want to read", "want to listen"].every((l) => koText.includes(`status == \\"${l}\\"`) || koText.includes(`status == "${l}"`)), true);
eq("managed names include both languages", ["올해 본 작품", "This year", "Gallery by type"].every((n) => managedViewNames().includes(n)), true);

// ── Bases: refresh a Korean file the user customised, now in English
const userView = { type: "table", name: "내 OST 모음", filters: { and: ['type == "album"'] }, order: ["file.name"] };
const customised = { ...reparsed, formulas: { ...reparsed.formulas, my_score: "my_rating * 2" }, properties: { ...reparsed.properties, label: { displayName: "레이블" } }, views: [...reparsed.views, userView] };
setLanguage("en");
const merged = mergeBaseConfig(customised, buildBaseConfig());
eq("refresh: Media Diary views now English, user view kept last", merged.views.map((v) => v["name"]), ["This year", "Top rated", "Want to", "In progress", "Gallery by type", "내 OST 모음"]);
eq("refresh: columns English", [merged.properties["file.name"].displayName, merged.properties["one_liner"].displayName], ["Title", "One-line review"]);
eq("refresh: user formula and property kept", [merged.formulas["my_score"], merged.properties["label"].displayName], ["my_rating * 2", "레이블"]);
eq("refresh: type label English", merged.formulas["type_label"].includes('if(type == "movie", "Movie"'), true);
eq("refresh: views not duplicated on a second run", mergeBaseConfig(merged, buildBaseConfig()).views.length, 6);
eq("refresh: unreadable/empty input → fresh", mergeBaseConfig(null, buildBaseConfig()).views.length, 5);
eq("English comment", baseFileText(merged, (o) => YAML.stringify(o)).startsWith("# Views made by Media Diary."), true);
setLanguage("ko");

// ── Recap
const recap = buildRecap(entries, 2026);
eq("recap note has title and block", newRecapNote(2026, recap).startsWith("# 2026 미디어 결산"), true);
eq("recap totals", [recap.includes("감상한 작품 **3편** (다시 본 작품 1편 포함)"), recap.includes("평균 별점 ★★★★½ 4.5 (별점 남긴 3편 기준)"), recap.includes("가장 많이 본 달: 8월 (3번)")], [true, true, true]);
eq("recap best of year", recap.includes("- **영화** · [[기생충 (2019)]] ★★★★★ 5 — 계단의 영화"), true);
eq("recap excludes other years", recap.includes("Old (2020)"), false);
eq("empty year", buildRecap(entries, 2019).includes("2019년에 기록한 작품이 아직 없습니다."), true);
const edited = `# 2026 미디어 결산\n\n내가 쓴 소감.\n\n${recap}\n\n## 내 메모\n남겨 둘 글\n`;
eq("regenerate keeps text outside markers", replaceRecapBlock(edited, `${RECAP_START}\nNEW\n${RECAP_END}`), `# 2026 미디어 결산\n\n내가 쓴 소감.\n\n${RECAP_START}\nNEW\n${RECAP_END}\n\n## 내 메모\n남겨 둘 글\n`);
const titles = ["2026 미디어 결산", "2026 in media"];
eq("title relabelled to current language", relabelRecapTitle("# 2026 in media\n\nx", titles, "2026 미디어 결산"), "# 2026 미디어 결산\n\nx");
eq("custom title left alone", relabelRecapTitle("# 우리 집 2026\n\nx", titles, "2026 미디어 결산"), "# 우리 집 2026\n\nx");
setLanguage("en");
eq("English recap", buildRecap(entries, 2026).includes("**3** titles enjoyed (1 revisited)"), true);
setLanguage("ko");

// ── Daily note lines
const day = "# 2026-11-19\n\n## 할 일\n- [ ] 설교 준비\n";
const a1 = upsertSectionLine(day, ["미디어 다이어리", "Media Diary"], "[[기생충 (2019)]]", "- 봤음 · [[기생충 (2019)]] ★★★★★");
eq("new section appended", a1, "# 2026-11-19\n\n## 할 일\n- [ ] 설교 준비\n\n## 미디어 다이어리\n\n- 봤음 · [[기생충 (2019)]] ★★★★★\n");
const a2 = upsertSectionLine(a1, ["미디어 다이어리"], "[[나의 아저씨 (2018)]]", "- 봤음 · [[나의 아저씨 (2018)]] ★★★★½");
eq("second line joins the list", a2.endsWith("★★★★★\n- 봤음 · [[나의 아저씨 (2018)]] ★★★★½\n"), true);
const a3 = upsertSectionLine(a2, ["미디어 다이어리"], "[[기생충 (2019)]]", "- 봤음 · [[기생충 (2019)]] ★★★★½ — 다시 보니");
eq("same title replaced, not duplicated", [a3.split("[[기생충 (2019)]]").length - 1, a3.includes("다시 보니")], [1, true]);
const enDaily = "## Media Diary\n- watched · [[A]]\n## Notes\nok\n";
eq("Korean UI keeps writing into an English section", upsertSectionLine(enDaily, ["미디어 다이어리", "Media Diary"], "[[B]]", "- 들음 · [[B]]"), "## Media Diary\n- watched · [[A]]\n- 들음 · [[B]]\n\n## Notes\nok\n");
eq("frontmatter-only daily note", upsertSectionLine("---\ntags: daily\n---\n", ["미디어 다이어리"], "[[A]]", "- [[A]]"), "---\ntags: daily\n---\n\n## 미디어 다이어리\n\n- [[A]]\n");
const cfg = parseDailyConfig('{"folder":"Daily/","format":"YYYY/MM/YYYY-MM-DD ddd","template":"Templates/Daily"}');
eq("daily path from Obsidian format", dailyNotePath(cfg, "2026-11-19"), "Daily/2026/11/2026-11-19 Thu.md");
eq("daily defaults", [dailyNotePath(parseDailyConfig(null), "2026-01-05"), parseDailyConfig("{oops").format], ["2026-01-05.md", "YYYY-MM-DD"]);
eq("daily template vars", fillDailyTemplate("# {{title}}\n{{date:YYYY년 M월 D일}}", { folder: "", format: "YYYY-MM-DD", template: "" }, "2026-11-19", "2026-11-19"), "# 2026-11-19\n2026년 11월 19일");

// ── 0.5: 회차·화수
eq("progress kinds", [progressKind("series"), progressKind("anime"), progressKind("webtoon"), progressKind("manga"), progressKind("movie"), progressKind("album")], ["seasonEpisode", "episode", "chapter", "chapter", null, null]);
eq("parse episodes", [parseEpisode("S2E05"), parseEpisode("1x7"), parseEpisode(12), parseEpisode("s1 e3"), parseEpisode("abc")], [{ season: 2, episode: 5 }, { season: 1, episode: 7 }, { season: 1, episode: 12 }, { season: 1, episode: 3 }, null]);
eq("format", formatEpisode({ season: 1, episode: 5 }), "S1E5");
eq("parseCount", [parseCount("24"), parseCount(10), parseCount(null), parseCount("x")], [24, 10, 0, 0]);
const seasons = [{ season: 1, episodes: 16, name: "" }, { season: 2, episodes: 8, name: "" }];
eq("next within season", nextEpisode({ season: 1, episode: 3 }, seasons), { season: 1, episode: 4 });
eq("next rolls to next season", nextEpisode({ season: 1, episode: 16 }, seasons), { season: 2, episode: 1 });
eq("next stays at very last", nextEpisode({ season: 2, episode: 8 }, seasons), { season: 2, episode: 8 });
eq("next with no info", [nextEpisode(null, []), nextEpisode({ season: 1, episode: 9 }, [])], [{ season: 1, episode: 1 }, { season: 1, episode: 10 }]);
eq("is last", [isLastEpisode({ season: 2, episode: 8 }, seasons), isLastEpisode({ season: 1, episode: 16 }, seasons), isLastEpisode({ season: 1, episode: 1 }, [])], [true, false, false]);
eq("reachedEnd needs finished + total", [reachedEnd({ done: 24, total: 24, finished: true }), reachedEnd({ done: 24, total: 24, finished: false }), reachedEnd({ done: 5, total: 0, finished: true })], [true, false, false]);
eq("order", progressOrder("S2E1") > progressOrder("S1E16"), true);
const pnote = "---\ntype: series\n---\n\n# x\n\n## 감상\n\n좋다\n\n## 메모\n\n";
const hdr = ["회차", "제목", "별점", "한마디", "날짜"];
const p1 = upsertProgressRow(pnote, ["회차 기록", "Episode log"], hdr, "S1E2", ["", "★★★★", "좋음", "2026-12-01"], progressOrder, ["메모"]);
eq("progress table placed above memo", p1.includes("## 회차 기록\n\n| 회차 | 제목 | 별점 | 한마디 | 날짜 |\n| --- | --- | --- | --- | --- |\n| S1E2 |  | ★★★★ | 좋음 | 2026-12-01 |\n\n## 메모"), true);
const p2 = upsertProgressRow(p1, ["회차 기록"], hdr, "S1E1", ["파일럿", "★★★", "", "2026-11-30"], progressOrder, ["메모"]);
const p3 = upsertProgressRow(p2, ["회차 기록"], hdr, "S1E2", ["", "★★★★★", "다시 보니 최고", "2026-12-02"], progressOrder, ["메모"]);
const rows = p3.split("\n").filter((l) => l.startsWith("| S1"));
eq("rows sorted, same episode replaced", rows.map((r) => r.split("|")[1].trim()), ["S1E1", "S1E2"]);
eq("replaced row has new note", rows[1].includes("다시 보니 최고"), true);
eq("pipe in note escaped", upsertProgressRow("", ["X"], ["a", "b"], "1", ["a|b"], progressOrder).includes("a\\|b"), true);

// ── 0.5: 참고 링크
const sites = parseSites("왓챠피디아 | https://pedia.watcha.com/ko-KR/search?query={title}\n\n# comment\nbad line\nIMDb|https://www.imdb.com/find/?q={original} {year}");
eq("parse sites", sites.map((s) => s.name), ["왓챠피디아", "IMDb"]);
const refs = referenceMarkdown(sites, { title: "기생충", original: "기생충", year: "2019" });
eq("reference markdown", refs, "- [왓챠피디아](https://pedia.watcha.com/ko-KR/search?query=%EA%B8%B0%EC%83%9D%EC%B6%A9)\n- [IMDb](https://www.imdb.com/find/?q=%EA%B8%B0%EC%83%9D%EC%B6%A9+2019)");
eq("missing original falls back to title", referenceMarkdown(parseSites("X | https://x.test/?q={original}"), { title: "Parasite" }), "- [X](https://x.test/?q=Parasite)");
for (const lang of MEDIA_LANGS) for (const g of ["video", "comic", "music"] as const) eq(`default sites ${lang}/${g}`, parseSites(defaultSiteLines(lang, g)).length > 1, true);

// ── 0.5: 섹션 통째로 바꾸기
const rs = "---\na: 1\n---\n# t\n\n## 참고 링크\n\n- old\n\n## 메모\n\nmine\n";
eq("replace existing section", replaceSection(rs, ["참고 링크", "References"], "참고 링크", "- new"), "---\na: 1\n---\n# t\n\n## 참고 링크\n\n- new\n\n## 메모\n\nmine\n");
eq("new section above memo", replaceSection("# t\n\n## 메모\n\nmine\n", ["참고 링크"], "참고 링크", "- a"), "# t\n\n## 참고 링크\n\n- a\n\n## 메모\n\nmine\n");
eq("new section at end", replaceSection("# t\n", ["References"], "References", "- a"), "# t\n\n## References\n\n- a\n");

// ── 12월: 결산에 책
eq("book detection", [looksLikeBookNote({ tags: ["book"] }), looksLikeBookNote({ isbn: "978" }), looksLikeBookNote({ tags: ["movie"] })], [true, true, false]);
const b1 = bookFromFrontmatter("Books/a.md", "작별하지 않는다", { title: "작별하지 않는다", author: ["한강"], finished: "2026-02-10", rating: 5, one_liner: "눈" })!;
const b2 = bookFromFrontmatter("Books/b.md", "b", { title: "B", authors: "Kim", finished: "2025-05-01" })!;
eq("book parsed", [b1.authors, b1.rating, b2.authors], [["한강"], 5, ["Kim"]]);
eq("diary note is not a book", bookFromFrontmatter("x.md", "x", { type: "movie", source_id: "tmdb:movie:1", finished: "2026-01-01" }), null);
eq("no finished → not counted", bookFromFrontmatter("x.md", "x", { tags: ["book"] }), null);
const withBooks = buildRecap(entries, 2026, [b1, b2]);
eq("recap books section", [withBooks.includes("읽은 책 **1권**"), withBooks.includes("## 올해 읽은 책"), withBooks.includes("- [[작별하지 않는다]] (한강) ★★★★★ 5 — 눈"), withBooks.includes("[[b]]")], [true, true, true, false]);
eq("books-only year", buildRecap([], 2025, [b2]).includes("## 올해 읽은 책"), true);

// ── 6개 언어
for (const lang of MEDIA_LANGS) {
	const missing = (Object.keys(en) as (keyof typeof en)[]).filter((k) => !tFor(lang, k));
	eq(`${lang}: every text present`, missing, []);
	const placeholders = (s: string) => (s.match(/(?<!\{)\{[a-z_]+\}(?!\})/gi) ?? []).sort().join(",");
	const wrong = (Object.keys(en) as (keyof typeof en)[]).filter((k) => placeholders(tFor(lang, k)) !== placeholders(en[k]));
	eq(`${lang}: placeholders match English`, wrong, []);
	for (const g of ["video", "comic", "music"] as const) {
		const tpl = defaultTemplate(g, lang);
		eq(`${lang}/${g}: template filled`, [tpl.includes("@@"), isDefaultTemplate(tpl), tpl.includes("{{references}}")], [false, true, true]);
	}
}
eq("all-language labels include every language", ["Memo", "메모"].every((x) => allLabels("body.memo").includes(x)), true);
const nonEnglish = (MEDIA_LANGS.filter((l) => l !== "en") as Lang[]).filter((l) => tFor(l, "cmd.create") === en["cmd.create"]);
eq("other languages actually translated", nonEnglish, []);
setLanguage("ja");
eq("t follows language", t("body.memo") !== "Memo", true);
setLanguage("ko");

done("pure");
