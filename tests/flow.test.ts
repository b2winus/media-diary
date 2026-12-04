import YAML from "yaml";
import { App, commands, notices, setObsidianLang } from "obsidian";
import Plugin from "../src/main";
import { eq, done } from "./harness";
const note = (fm: Record<string, unknown>) => `---\n${YAML.stringify(fm).trimEnd()}\n---\n\n# x\n`;

(async () => {
	setObsidianLang("ko");
	const app = new App();
	const v = app.vault;
	v.folders.add("Media Diary"); v.folders.add("Media Diary/영화"); v.folders.add("Media Diary/드라마");
	v.files.set("Media Diary/영화/기생충 (2019).md", note({ type: "movie", source_id: "tmdb:movie:1", my_rating: 5, status: "봤음", watched_dates: ["2026-03-02"], genres: ["드라마"], one_liner: "계단의 영화" }));
	v.files.set("Media Diary/드라마/나의 아저씨 (2018).md", note({ type: "series", source_id: "tmdb:tv:2", my_rating: 4.5, status: "봤음", watched_dates: ["2026-08-01", "2026-08-20"] }));
	v.files.set("Daily/plain.md", "# not a diary note\n");

	const p = new (Plugin as any)(app);
	await p.onload();
	const ribbon = app.ribbonItems[0];
	eq("ribbon registered once with a language-neutral id", [app.ribbonItems.length, ribbon.id], [1, "media-diary:Media Diary"]);
	eq("ribbon label Korean (hover and menu)", [(ribbon.buttonEl as any).attrs["aria-label"], ribbon.title], ["미디어 다이어리: 검색해서 추가", "미디어 다이어리: 검색해서 추가"]);
	eq("ten commands in Korean", [commands.size, commands.get("create-views"), commands.get("year-in-review")], [10, "미디어 다이어리 보기 만들기·새로 고치기 (Bases)", "연말 결산 노트 만들기"]);

	// 보기 만들기: 새 파일 + 예전 노트 last_watched 채우기
	await p.writeViews(true);
	const koBase = "Media Diary/미디어 다이어리.base";
	eq("base created in Korean", [v.files.has(koBase), YAML.parse(v.files.get(koBase)!).views[0].name], [true, "올해 본 작품"]);
	eq("older notes got last_watched", YAML.parse(v.files.get("Media Diary/드라마/나의 아저씨 (2018).md")!.split("---")[1]).last_watched, "2026-08-20");
	eq("base opened", app.opened.at(-1), koBase);

	// 사용자가 보기를 하나 더 추가
	const cfg = YAML.parse(v.files.get(koBase)!);
	cfg.views.push({ type: "table", name: "내 OST 모음", order: ["file.name"] });
	v.files.set(koBase, YAML.stringify(cfg));

	// 연말 결산 (한국어)
	await p.createRecap(2026);
	const koRecap = "Media Diary/2026 미디어 결산.md";
	eq("recap created in Korean", v.files.get(koRecap)?.startsWith("# 2026 미디어 결산"), true);
	v.files.set(koRecap, v.files.get(koRecap)!.replace("# 2026 미디어 결산\n", "# 2026 미디어 결산\n\n올해 소감은 이렇다.\n"));

	// 데일리 노트 연동 켜고 저장
	p.settings.dailyEnabled = true;
	v.files.set(".obsidian/daily-notes.json", '{"folder":"Daily","format":"YYYY-MM-DD"}');
	await (p as any).logToDailyNote({ file: app.vault.getAbstractFileByPath("Media Diary/영화/기생충 (2019).md"), type: "movie", date: "2026-11-30", statusText: "봤음", rating: 5, oneLiner: "계단의 영화" });
	eq("daily note created with Korean section", v.files.get("Daily/2026-11-30.md"), "\n\n## 미디어 다이어리\n\n- 봤음 · [[기생충 (2019)]] ★★★★★ — 계단의 영화\n");

	// ── 영어로 전환
	notices.length = 0;
	p.settings.language = "en";
	await p.saveSettings();
	await new Promise((r) => setTimeout(r, 20)); // 보기 새로 고침은 비동기로 돈다
	eq("ribbon: same single item, label now English", [app.ribbonItems.length, (ribbon.buttonEl as any).attrs["aria-label"], ribbon.title, ribbon.id], [1, "Media Diary: search and add", "Media Diary: search and add", "media-diary:Media Diary"]);
	eq("commands renamed, still ten", [commands.size, commands.get("create-views")], [10, "Create or refresh Media Diary views (Bases)"]);
	const enBase = "Media Diary/Media Diary.base";
	eq("base renamed to English name", [v.files.has(koBase), v.files.has(enBase)], [false, true]);
	const enCfg = YAML.parse(v.files.get(enBase)!);
	eq("base views English, user view kept", enCfg.views.map((x: any) => x.name), ["This year", "Top rated", "Want to", "In progress", "Gallery by type", "내 OST 모음"]);
	eq("base columns English", enCfg.properties["file.name"].displayName, "Title");
	eq("notice about refreshed views", notices.some((n) => n.startsWith("Refreshed Media Diary.base")), true);
	eq("existing Korean subfolders kept so notes don't split", [p.settings.subfolders.movie, p.settings.subfolders.series, p.settings.subfolders.anime], ["영화", "드라마", ""]);
	eq("kept subfolders saved", (p.data as any).subfolders.movie, "영화");

	// 결산을 영어로 다시 만들기: 같은 노트를 찾아 이름·제목만 바꾸고 소감은 유지
	await p.createRecap(2026);
	const enRecap = "Media Diary/2026 Media Year in Review.md";
	const r = v.files.get(enRecap) ?? "";
	eq("recap renamed, not duplicated", [v.files.has(koRecap), v.files.has(enRecap)], [false, true]);
	eq("recap title English, my text kept, body English", [r.startsWith("# 2026 in media\n"), r.includes("올해 소감은 이렇다."), r.includes("**2** titles enjoyed")], [true, true, true]);

	// 데일리 노트: 영어 화면에서도 같은 한국어 섹션에 이어 쓰기
	await (p as any).logToDailyNote({ file: app.vault.getAbstractFileByPath("Media Diary/드라마/나의 아저씨 (2018).md"), type: "series", date: "2026-11-30", statusText: "watched", rating: 4.5, oneLiner: "" });
	const d = v.files.get("Daily/2026-11-30.md")!;
	eq("daily: one section, two lines", [d.split("## ").length - 1, d.includes("- watched · [[나의 아저씨 (2018)]] ★★★★½")], [1, true]);

	// 다시 한국어로
	p.settings.language = "ko";
	await p.saveSettings();
	await new Promise((r) => setTimeout(r, 20));
	eq("back to Korean: base name and views", [v.files.has(koBase), YAML.parse(v.files.get(koBase)!).views.map((x: any) => x.name).length], [true, 6]);
	eq("back to Korean: ribbon", ribbon.title, "미디어 다이어리: 검색해서 추가");

	// 'auto' = Obsidian 언어 따르기 (Obsidian이 영어일 때)
	setObsidianLang("en");
	p.settings.language = "auto";
	await p.saveSettings();
	await new Promise((r) => setTimeout(r, 20));
	eq("auto follows Obsidian (English)", [ribbon.title, commands.get("add-to-diary")], ["Media Diary: search and add", "Search and add to your media diary"]);

	// ── 0.5 기능 (한국어 화면)
	setObsidianLang("ko");
	p.settings.language = "ko";
	await p.saveSettings();
	await new Promise((r) => setTimeout(r, 20));
	const file = (path: string) => app.vault.getAbstractFileByPath(path) as any;
	const fmOf = (path: string) => YAML.parse(v.files.get(path)!.split("---")[1]);

	// 웹툰 진도: 완결 + 총 화수에 닿으면 '읽음'으로
	const wt = "Media Diary/웹툰/전지적 독자 시점 (2020).md";
	v.files.set(wt, note({ type: "webtoon", source_id: "anilist:9", status: "읽고싶음", chapters: 3, serial_status: "완결" }) + "\n## 메모\n");
	await p.advanceProgress(file(wt), "webtoon");
	eq("+1 starts at chapter 1, want → reading", [fmOf(wt).last_chapter, fmOf(wt).status], [1, "읽는중"]);
	await p.recordProgress(file(wt), "webtoon", { kind: "chapter", number: 2, title: "", rating: 4, note: "명장면", date: "2026-12-01", seasons: [], ended: null });
	eq("chapter row added above memo", v.files.get(wt)!.includes("## 화별 기록\n\n| 화 | 별점 | 한마디 | 날짜 |\n| --- | --- | --- | --- |\n| 2 | ★★★★ | 명장면 | 2026-12-01 |\n\n## 메모"), true);
	p.settings.dailyEnabled = false;
	await p.advanceProgress(file(wt), "webtoon");
	eq("last chapter of a finished webtoon → done + dates", [fmOf(wt).last_chapter, fmOf(wt).status, fmOf(wt).last_watched === fmOf(wt).watched_dates.at(-1)], [3, "읽음", true]);

	// 드라마: TMDB 키 없으면 S/E 숫자로
	const dr = "Media Diary/드라마/나의 아저씨 (2018).md";
	await p.recordProgress(file(dr), "series", { kind: "seasonEpisode", episodeRef: { season: 1, episode: 4 }, title: "", rating: 0, note: "", date: "2026-12-01", seasons: [], ended: null });
	await p.advanceProgress(file(dr), "series");
	eq("series +1 without TMDB", fmOf(dr).last_episode, "S1E5");
	eq("no row without rating/note", v.files.get(dr)!.includes("## 회차 기록"), false);

	// 원작·영상화 연결
	await p.linkNotes(file(wt), "webtoon", file(dr), "series");
	eq("adaptation links", [fmOf(wt).adaptations, fmOf(dr).based_on], [["[[나의 아저씨 (2018)]]"], "[[전지적 독자 시점 (2020)]]"]);
	await p.linkNotes(file(wt), "webtoon", file(dr), "series");
	eq("linking twice doesn't duplicate", fmOf(wt).adaptations.length, 1);
	await p.linkNotes(file("Media Diary/영화/기생충 (2019).md"), "movie", file(dr), "series");
	eq("same kind → related both ways", [fmOf("Media Diary/영화/기생충 (2019).md").related, fmOf(dr).related], [["[[나의 아저씨 (2018)]]"], ["[[기생충 (2019)]]"]]);

	// 참고 링크
	await p.insertReferences(file("Media Diary/영화/기생충 (2019).md"), "movie");
	const mv = v.files.get("Media Diary/영화/기생충 (2019).md")!;
	eq("references section in Korean with Korean sites", [mv.includes("## 참고 링크"), mv.includes("[왓챠피디아]") || mv.includes("[왓챠")], [true, true]);
	await p.insertReferences(file("Media Diary/영화/기생충 (2019).md"), "movie");
	eq("refresh replaces, not duplicates", v.files.get("Media Diary/영화/기생충 (2019).md")!.split("## 참고 링크").length - 1, 1);

	// 키워드
	eq("keyword defaults by language", p.keywordList().includes("여운"), true);
	p.settings.keywords = "웃김, 눈물, 웃김";
	eq("custom keywords deduped", p.keywordList(), ["웃김", "눈물"]);

	// 결산에 책 (Bookdrop 없을 때: 태그·ISBN)
	v.files.set("Books/소년이 온다.md", note({ title: "소년이 온다", tags: ["book"], author: ["한강"], finished: "2026-04-01", rating: 4.5 }));
	v.files.set("Books/미완.md", note({ title: "미완", tags: ["book"] }));
	await p.createRecap(2026);
	const kr = v.files.get("Media Diary/2026 미디어 결산.md")!;
	eq("recap includes finished book only", [kr.includes("[[소년이 온다]] (한강)"), kr.includes("미완")], [true, false]);
	(app as any).plugins = { plugins: { bookdrop: { api: { version: 1, isBookNote: (f: any) => f.path.startsWith("Books/") && f.basename !== "소년이 온다" } } } };
	await p.createRecap(2026);
	eq("Bookdrop API decides what is a book", v.files.get("Media Diary/2026 미디어 결산.md")!.includes("소년이 온다"), false);
	p.settings.recapBooks = false;
	(app as any).plugins = undefined;
	await p.createRecap(2026);
	eq("books can be turned off", v.files.get("Media Diary/2026 미디어 결산.md")!.includes("올해 읽은 책"), false);

	// ── 새 언어 4개: 명령·리본 이름이 바뀌고, 결산 노트는 하나로 유지
	const names: Record<string, string> = {};
	for (const lang of ["zh", "ja", "fr", "es"]) {
		p.settings.language = lang;
		await p.saveSettings();
		await new Promise((r) => setTimeout(r, 20));
		names[lang] = ribbon.title;
		eq(`${lang}: ten commands`, commands.size, 10);
		await p.createRecap(2026);
	}
	eq("ribbon label differs in each language", new Set(Object.values(names)).size, 4);
	eq("one recap note after switching languages", [...v.files.entries()].filter(([, text]) => text.includes("media-diary-recap:start")).filter(([k]) => /2026/.test(k)).map(([k]) => k), ["Media Diary/Resumen de medios 2026.md"]);
	setObsidianLang("ja-JP");
	p.settings.language = "auto";
	await p.saveSettings();
	await new Promise((r) => setTimeout(r, 20));
	eq("auto follows Obsidian (Japanese)", ribbon.title, names.ja);

	done("flow");
})();
