import { MarkdownView, Notice, Plugin, TFile, TFolder, normalizePath, parseYaml, stringifyYaml } from "obsidian";
import { BookEntry, DiaryEntry, bookFromFrontmatter, entryFromFrontmatter, lastWatched, looksLikeBookNote, yearsWithEntries } from "./library";
import { ReferenceValues, defaultSiteLines, parseSites, referenceMarkdown } from "./references";
import {
	EpisodeRef,
	ProgressKind,
	SeasonInfo,
	formatEpisode,
	isLastEpisode,
	nextEpisode,
	parseCount,
	parseEpisode,
	progressField,
	progressKind,
	progressOrder,
	reachedEnd,
	upsertProgressRow,
} from "./progress";
import { fetchSeasonEpisodes, fetchTvSeasons } from "./providers/tmdb";
import { ProgressInput, ProgressModal } from "./ui/progress-modal";
import { baseFileNames, baseFileText, buildBaseConfig, mergeBaseConfig } from "./bases";
import { buildRecap, newRecapNote, relabelRecapTitle, replaceRecapBlock } from "./recap";
import { getOrCreateDailyNote, readDailyConfig } from "./daily-note";
import { replaceSection, starString, upsertSectionLine } from "./note-body";
import { ReviewDefaults, SavedReview } from "./ui/review-modal";
import { YearPickModal } from "./ui/year-modal";
import { DEFAULT_SETTINGS, MediaDiarySettingTab, MediaDiarySettings } from "./settings";
import { MediaSearchModal } from "./ui/search-modal";
import { ReviewModal } from "./ui/review-modal";
import { FolderPickModal } from "./ui/folder-suggest";
import { ContentLang, MediaItem, MediaType, SearchOptions, groupOf } from "./types";
import { RenderExtras, defaultTemplate, frontmatterFields, isDefaultTemplate, makeFileName, renderTemplate, sourceKey, todayString } from "./template";
import { asMediaType, defaultStatusLabel, parseStatus, statusLabel } from "./status";
import { DEFAULT_MUSIC_STORE, MUSIC_STORES } from "./providers/itunes";
import { Key, Lang, MEDIA_LANGS, allLabels, getLang, setLanguage, t, tFor } from "./i18n";

/** 프런트매터 값을 글자로 (글자·숫자·참거짓만, 나머지는 빈 글자) */
function text(v: unknown): string {
	if (typeof v === "string") return v;
	if (typeof v === "number" || typeof v === "boolean") return String(v);
	return "";
}

/** 이 플러그인의 명령 (언어를 바꿀 때 지우고 새 이름으로 다시 등록) */
const COMMAND_IDS = [
	"add-to-diary",
	"review-current-note",
	"add-quote-or-memo",
	"fill-current-note",
	"create-views",
	"year-in-review",
	"record-progress",
	"next-progress",
	"link-adaptation",
	"insert-references",
];

/** 사용자가 직접 기록하는 값: '작품 정보 채우기'가 절대 덮어쓰지 않는다. */
const PERSONAL_FIELDS = ["status", "my_rating", "stars", "one_liner", "watched_dates", "last_watched", "title_track", "fav_tracks", "last_chapter"];

export default class MediaDiaryPlugin extends Plugin {
	settings!: MediaDiarySettings;
	private ribbonEl: HTMLElement | null = null;
	private appliedLang: Lang | null = null;

	async onload(): Promise<void> {
		await this.loadSettings();

		// 리본 아이콘은 언어와 상관없는 이름으로 등록한다. Obsidian은 이 이름으로 리본 순서·숨김을 기억하므로,
		// 언어를 바꿔도 사용자가 정한 자리가 유지된다. 보이는 이름은 applyRibbonLabel이 지금 언어로 바꾼다.
		this.ribbonEl = this.addRibbonIcon("clapperboard", this.manifest.name, () =>
			this.openSearch("", this.settings.lastType, (item) => void this.createNote(item)),
		);
		this.applyRibbonLabel();
		this.registerCommands();

		this.addSettingTab(new MediaDiarySettingTab(this.app, this));
	}

	/** 명령은 등록할 때의 이름으로 남으므로, 언어가 바뀌면 지우고 새 이름으로 다시 등록한다. */
	private registerCommands(): void {
		for (const id of COMMAND_IDS) this.removeCommand(id);

		this.addCommand({
			id: "add-to-diary",
			name: t("cmd.create"),
			callback: () => this.openSearch("", this.settings.lastType, (item) => void this.createNote(item)),
		});

		this.addCommand({
			id: "review-current-note",
			name: t("cmd.review"),
			checkCallback: (checking: boolean) => {
				const file = this.app.workspace.getActiveViewOfType(MarkdownView)?.file;
				if (!file) return false;
				if (!checking) this.openReview(file);
				return true;
			},
		});

		this.addCommand({
			id: "add-quote-or-memo",
			name: t("cmd.note"),
			checkCallback: (checking: boolean) => {
				const file = this.app.workspace.getActiveViewOfType(MarkdownView)?.file;
				if (!file) return false;
				if (!checking) this.openReview(file, { mode: "note" });
				return true;
			},
		});

		this.addCommand({
			id: "fill-current-note",
			name: t("cmd.fill"),
			checkCallback: (checking: boolean) => {
				const file = this.app.workspace.getActiveViewOfType(MarkdownView)?.file;
				if (!file) return false;
				if (!checking) {
					const fm = this.app.metadataCache.getFileCache(file)?.frontmatter;
					const type = asMediaType(fm?.["type"]) ?? this.settings.lastType;
					this.openSearch(this.guessQuery(file), type, (item) => this.fillFrontmatter(file, item));
				}
				return true;
			},
		});
		this.addCommand({
			id: "create-views",
			name: t("cmd.bases"),
			callback: () => void this.writeViews(true),
		});

		this.addCommand({
			id: "year-in-review",
			name: t("cmd.recap"),
			callback: () => this.pickRecapYear(),
		});
		/** 지금 열린 노트가 다이어리 노트일 때만 쓸 수 있는 명령 */
		const onDiaryNote = (id: string, name: Key, run: (file: TFile, type: MediaType) => void, types?: MediaType[]) =>
			this.addCommand({
				id,
				name: t(name),
				checkCallback: (checking: boolean) => {
					const file = this.app.workspace.getActiveViewOfType(MarkdownView)?.file;
					const type = file ? asMediaType(this.app.metadataCache.getFileCache(file)?.frontmatter?.["type"]) : null;
					if (!file || !type || (types && !types.includes(type))) return false;
					if (!checking) run(file, type);
					return true;
				},
			});
		const progressTypes: MediaType[] = ["series", "anime", "webtoon", "manga"];
		onDiaryNote("record-progress", "cmd.progress", (file, type) => this.openProgress(file, type), progressTypes);
		onDiaryNote("next-progress", "cmd.progressNext", (file, type) => void this.advanceProgress(file, type), progressTypes);
		onDiaryNote("link-adaptation", "cmd.link", (file, type) => this.linkAdaptation(file, type));
		onDiaryNote("insert-references", "cmd.references", (file, type) => void this.insertReferences(file, type));

		this.appliedLang = getLang();
	}

	/**
	 * 화면 언어를 지금 바로 적용한다: 리본 아이콘 이름, 명령 이름, 모아보기 파일.
	 * 기본 하위 폴더 이름도 언어를 따르므로, 예전 언어의 폴더가 이미 있으면 그 이름을 고정해
	 * 새 노트가 다른 폴더로 갈라지지 않게 한다.
	 */
	private applyLanguage(): void {
		const before = this.appliedLang;
		setLanguage(this.settings.language);
		if (before === getLang()) return;
		if (before) this.keepExistingSubfolders(before);
		this.applyRibbonLabel();
		this.registerCommands();
		void this.writeViews(false).catch((err) => console.error("[Media Diary]", err));
	}

	/** 리본 아이콘의 보이는 이름 (마우스를 올렸을 때, 오른쪽 클릭 메뉴, 리본 설정) */
	private applyRibbonLabel(): void {
		const el = this.ribbonEl;
		if (!el) return;
		const label = t("ribbon.label");
		el.setAttr("aria-label", label);
		// 오른쪽 클릭 메뉴와 리본 설정은 Obsidian이 따로 기억하는 이름을 쓴다. 바꾸는 공개 API가 없어,
		// 리본 항목의 구조가 예상과 같을 때만 그 이름을 바꾸고, 다르면 아무것도 건드리지 않는다.
		const ribbon = (this.app.workspace as unknown as { leftRibbon?: { items?: unknown } }).leftRibbon;
		const items = ribbon?.items;
		if (!Array.isArray(items)) return;
		for (const item of items as unknown[]) {
			if (!item || typeof item !== "object") continue;
			const entry = item as { buttonEl?: unknown; title?: unknown };
			if (entry.buttonEl === el && typeof entry.title === "string") entry.title = label;
		}
	}

	private keepExistingSubfolders(previous: Lang): void {
		if (!this.settings.useSubfolders) return;
		const base = this.baseFolder();
		for (const type of Object.keys(this.settings.subfolders) as MediaType[]) {
			if (this.settings.subfolders[type]) continue;
			const old = tFor(previous, `sub.${type}` as Key);
			if (old === this.defaultSubfolder(type)) continue;
			const path = normalizePath(base ? `${base}/${old}` : old);
			if (this.app.vault.getAbstractFileByPath(path) instanceof TFolder) this.settings.subfolders[type] = old;
		}
	}

	private openReview(file: TFile, defaults: ReviewDefaults = {}): void {
		new ReviewModal(this.app, file, {
			...defaults,
			keywordOptions: this.keywordList(),
			onSaved: (saved) => this.logToDailyNote(saved),
		}).open();
	}

	/** 설정의 감상 키워드 (비어 있으면 화면 언어의 기본 목록) */
	keywordList(): string[] {
		const text = this.settings.keywords.trim() || t("keywords.default");
		return [...new Set(text.split(/[,\n、，]/).map((k) => k.trim()).filter(Boolean))];
	}

	// ── 참고 링크 ─────────────────────────────

	private siteLines(type: MediaType): string {
		const group = groupOf(type);
		return this.settings.referenceSites[group].trim() || defaultSiteLines(getLang(), group);
	}

	/** 작품 정보 또는 노트 프런트매터로 참고 링크 목록을 만든다 */
	referencesFor(type: MediaType, values: ReferenceValues): string {
		return referenceMarkdown(parseSites(this.siteLines(type)), values);
	}

	private referenceValuesFromItem(item: MediaItem): ReferenceValues {
		return {
			title: item.title,
			title_ko: item.titleKo,
			title_en: item.titleEn,
			original: item.titleOriginal,
			year: item.date.slice(0, 4),
			artist: item.artists[0] ?? "",
		};
	}

	/** 지금 노트의 '참고 링크' 섹션을 만들거나 새로 고친다 */
	async insertReferences(file: TFile, type: MediaType): Promise<void> {
		const fm = (this.app.metadataCache.getFileCache(file)?.frontmatter ?? {}) as Record<string, unknown>;
		const str = (k: string) => {
			const v = fm[k];
			if (Array.isArray(v)) return String(v[0] ?? "");
			return text(v);
		};
		const md = this.referencesFor(type, {
			title: str("title") || file.basename.replace(/\s*\(\d{4}\)\s*$/, ""),
			title_ko: str("title_ko"),
			title_en: str("title_en"),
			original: str("title_original"),
			year: str("year"),
			artist: str("artist"),
		});
		if (!md) {
			new Notice(t("references.none"));
			return;
		}
		await this.app.vault.process(file, (content) => replaceSection(content, allLabels("body.references"), t("body.references"), md));
		new Notice(t("references.done", { count: md.split("\n").length }));
	}

	// ── 회차·화수 ─────────────────────────────

	private frontmatter(file: TFile): Record<string, unknown> {
		const fm: Record<string, unknown> = this.app.metadataCache.getFileCache(file)?.frontmatter ?? {};
		return fm;
	}

	/** TMDB 드라마 ID (source_id = tmdb:tv:123) */
	private tmdbTvId(file: TFile): string | null {
		const m = text(this.frontmatter(file)["source_id"]).match(/^tmdb:tv:(\d+)$/);
		return m && this.settings.tmdbKey ? m[1] : null;
	}

	private currentProgress(file: TFile, kind: ProgressKind): EpisodeRef | null {
		const v = this.frontmatter(file)[progressField(kind)];
		if (kind === "seasonEpisode") return parseEpisode(v);
		const n = parseCount(v);
		return n ? { season: 1, episode: n } : null;
	}

	openProgress(file: TFile, type: MediaType): void {
		const kind = progressKind(type);
		if (!kind) return;
		const current = this.currentProgress(file, kind);
		const initial = current ? nextEpisode(current, []) : { season: 1, episode: 1 };
		const tvId = kind === "seasonEpisode" ? this.tmdbTvId(file) : null;
		const opts = this.searchOptions();
		new ProgressModal(this.app, file, {
			kind,
			initial,
			loadSeasons: tvId ? () => fetchTvSeasons(tvId, opts) : undefined,
			loadEpisodes: tvId ? (season) => fetchSeasonEpisodes(tvId, season, opts) : undefined,
			onSubmit: (input) => this.recordProgress(file, type, input),
		}).open();
	}

	/** 다음 회·화로 진도를 올린다 (창 없이) */
	async advanceProgress(file: TFile, type: MediaType): Promise<void> {
		const kind = progressKind(type);
		if (!kind) return;
		const current = this.currentProgress(file, kind);
		let seasons: SeasonInfo[] = [];
		let ended: boolean | null = null;
		const tvId = kind === "seasonEpisode" ? this.tmdbTvId(file) : null;
		if (tvId) {
			try {
				({ seasons, ended } = await fetchTvSeasons(tvId, this.searchOptions()));
			} catch (err) {
				console.error("[Media Diary]", err);
			}
		}
		let next = nextEpisode(current, seasons);
		if (current && kind !== "seasonEpisode") next = { season: 1, episode: current.episode + 1 };
		if (current && kind === "seasonEpisode" && formatEpisode(next) === formatEpisode(current)) {
			new Notice(t("progress.alreadyLast", { ep: formatEpisode(current) }));
			return;
		}
		await this.recordProgress(file, type, {
			kind,
			episodeRef: kind === "seasonEpisode" ? next : undefined,
			number: kind === "seasonEpisode" ? undefined : next.episode,
			title: "",
			rating: 0,
			note: "",
			date: todayString(),
			seasons,
			ended,
		});
	}

	/**
	 * 진도를 저장한다: 프런트매터의 last_episode/last_chapter, 상태(보고싶음 → 보는중),
	 * 마지막 회·화까지 왔으면 감상함 + 감상 날짜. 별점이나 한마디가 있으면 본문 표에 한 줄.
	 */
	async recordProgress(file: TFile, type: MediaType, input: ProgressInput): Promise<void> {
		const group = groupOf(type);
		const fm = this.frontmatter(file);
		const kind = input.kind;
		const key = kind === "seasonEpisode" ? formatEpisode(input.episodeRef ?? { season: 1, episode: 1 }) : String(input.number ?? 1);
		const value: string | number = kind === "seasonEpisode" ? key : (input.number ?? 1);

		// 마지막 회·화인지
		let finishedNow = false;
		if (kind === "seasonEpisode") {
			const ended = input.ended ?? !!fm["ended"];
			finishedNow = ended && !!input.episodeRef && isLastEpisode(input.episodeRef, input.seasons);
		} else {
			const total = parseCount(kind === "chapter" ? fm["chapters"] : fm["episodes"]);
			const serial = text(fm["serial_status"]);
			const finished = !!fm["ended"] || allLabels("serial.FINISHED").includes(serial);
			finishedNow = reachedEnd({ done: input.number ?? 0, total, finished });
		}

		const status = parseStatus(group, fm["status"]);
		const doneText = statusLabel(group, "done");
		await this.app.fileManager.processFrontMatter(file, (f: Record<string, unknown>) => {
			f[progressField(kind)] = value;
			if (finishedNow) {
				f["status"] = doneText;
				const prev = Array.isArray(f["watched_dates"]) ? (f["watched_dates"] as unknown[]).map(String) : [];
				if (!prev.includes(input.date)) prev.push(input.date);
				f["watched_dates"] = prev.sort();
				f["last_watched"] = lastWatched(prev);
			} else if (status === null || status === "want") {
				f["status"] = statusLabel(group, "doing");
			}
		});

		if (input.rating || input.note) {
			const chapter = kind === "chapter";
			const headingKey = chapter ? "body.chapters" : "body.episodes";
			const headings = [t(headingKey), ...allLabels(headingKey)];
			const before = [...allLabels("body.references"), ...allLabels("body.memo")];
			const header = [
				t(chapter ? "progress.col.chapter" : "progress.col.episode"),
				...(kind === "seasonEpisode" ? [t("progress.col.title")] : []),
				t("progress.col.rating"),
				t("progress.col.note"),
				t("progress.col.date"),
			];
			const cells = [
				...(kind === "seasonEpisode" ? [input.title] : []),
				input.rating ? starString(input.rating) : "",
				input.note,
				input.date,
			];
			await this.app.vault.process(file, (content) =>
				upsertProgressRow(content, headings, header, key, cells, progressOrder, before),
			);
		}

		const shown = kind === "seasonEpisode" ? key : t(kind === "chapter" ? "progress.chapterN" : "progress.episodeN", { n: key });
		if (finishedNow) {
			new Notice(t("progress.finished", { name: file.basename, status: doneText }));
			await this.logToDailyNote({ file, type, date: input.date, statusText: doneText, rating: Number(fm["my_rating"]) || 0, oneLiner: text(fm["one_liner"]) });
		} else {
			new Notice(t("progress.saved", { progress: shown }));
		}
	}

	// ── 원작·영상화 연결 ───────────────────────

	/**
	 * 지금 노트와 연결할 작품을 찾는다. 웹툰·만화 노트면 드라마로, 영상 노트면 웹툰으로 검색을 시작한다 (바꿀 수 있음).
	 * 고른 작품의 노트가 이미 있으면 그 노트를, 없으면 새로 만들어 서로 링크한다.
	 */
	linkAdaptation(file: TFile, type: MediaType): void {
		const fm = this.frontmatter(file);
		const query = (text(fm["title_ko"]) || text(fm["title"]) || file.basename).trim();
		const comic = groupOf(type) === "comic";
		this.openSearch(query, comic ? "series" : "webtoon", async (item) => {
			const target = await this.noteForItem(item);
			if (!target || target.path === file.path) return;
			await this.linkNotes(file, type, target, item.type);
		});
	}

	/** 이 작품의 다이어리 노트 (같은 source_id). 없으면 조용히 만든다. */
	private async noteForItem(item: MediaItem): Promise<TFile | null> {
		const key = sourceKey(item);
		for (const e of this.diaryEntries()) {
			const f = this.app.vault.getAbstractFileByPath(e.path);
			if (f instanceof TFile && this.frontmatter(f)["source_id"] === key) return f;
		}
		return this.createNote(item, { quiet: true });
	}

	/** 원작(웹툰·만화)에는 adaptations, 영상화 작품에는 based_on. 같은 종류끼리는 서로 related. */
	async linkNotes(a: TFile, aType: MediaType, b: TFile, bType: MediaType): Promise<void> {
		const link = (f: TFile) => `[[${f.basename}]]`;
		const addTo = async (f: TFile, field: string, value: string, single: boolean) => {
			await this.app.fileManager.processFrontMatter(f, (fm: Record<string, unknown>) => {
				if (single) {
					fm[field] = value;
					return;
				}
				const cur: unknown = fm[field];
				const prev = Array.isArray(cur) ? cur.map((x) => text(x)).filter(Boolean) : text(cur) ? [text(cur)] : [];
				if (!prev.includes(value)) prev.push(value);
				fm[field] = prev;
			});
		};
		const aComic = groupOf(aType) === "comic";
		const bComic = groupOf(bType) === "comic";
		if (aComic !== bComic) {
			const [original, adaptation] = aComic ? [a, b] : [b, a];
			await addTo(original, "adaptations", link(adaptation), false);
			await addTo(adaptation, "based_on", link(original), true);
		} else {
			await addTo(a, "related", link(b), false);
			await addTo(b, "related", link(a), false);
		}
		new Notice(t("link.done", { a: a.basename, b: b.basename }));
	}

	/** 보관소의 모든 다이어리 노트 */
	diaryEntries(): DiaryEntry[] {
		const out: DiaryEntry[] = [];
		for (const file of this.app.vault.getMarkdownFiles()) {
			const fm = this.app.metadataCache.getFileCache(file)?.frontmatter;
			const entry = entryFromFrontmatter(file.path, file.basename, fm);
			if (entry) out.push(entry);
		}
		return out;
	}

	private baseFolder(): string {
		return this.settings.folder.trim();
	}

	private inBase(name: string): string {
		const folder = this.baseFolder();
		return normalizePath(folder ? `${folder}/${name}` : name);
	}

	/** 다이어리 폴더에서 이름 후보 중 처음 찾은 파일 */
	private findInBase(names: string[]): TFile | null {
		for (const name of names) {
			const f = this.app.vault.getAbstractFileByPath(this.inBase(name));
			if (f instanceof TFile) return f;
		}
		return null;
	}

	/**
	 * 파일 이름을 지금 언어의 이름으로 바꾸고 최종 이름을 돌려준다.
	 * 그 이름의 파일이 이미 있으면 그대로 둔다. 링크는 Obsidian이 고친다.
	 */
	private async renameToCurrent(file: TFile, wanted: string): Promise<string> {
		if (file.name === wanted) return file.name;
		const parent = file.parent?.path ?? "";
		const target = normalizePath(parent && parent !== "/" ? `${parent}/${wanted}` : wanted);
		if (this.app.vault.getAbstractFileByPath(target)) return file.name;
		await this.app.fileManager.renameFile(file, target);
		return wanted;
	}

	/**
	 * 모아보기(.base) 파일을 만들거나 새로 고친다.
	 * interactive: 명령으로 실행했을 때 (없으면 만들고, 다 되면 연다).
	 * 언어를 바꿨을 때는 파일이 이미 있을 때만 조용히 새로 고친다.
	 */
	async writeViews(interactive: boolean): Promise<void> {
		const entries = this.diaryEntries();
		if (interactive) {
			const filled = await this.backfillLastWatched(entries);
			if (filled) new Notice(t("bases.backfilled", { count: filled }));
		}
		const wanted = `${t("bases.fileName")}.base`;
		const existing = this.findInBase([wanted, ...baseFileNames()]);

		if (!existing) {
			if (!interactive) return;
			const folder = this.baseFolder();
			if (folder) await this.ensureFolder(folder);
			const file = await this.app.vault.create(this.inBase(wanted), baseFileText(buildBaseConfig(), stringifyYaml));
			new Notice(t("bases.created", { name: wanted, count: entries.length }));
			await this.app.workspace.getLeaf(false).openFile(file);
			return;
		}

		const text = await this.app.vault.read(existing);
		let parsed: unknown;
		try {
			parsed = parseYaml(text);
		} catch {
			parsed = undefined;
		}
		if (text.trim() && (!parsed || typeof parsed !== "object")) {
			if (interactive) new Notice(t("bases.unreadable", { name: existing.name }));
			return;
		}
		const merged = mergeBaseConfig(parsed, buildBaseConfig());
		await this.app.vault.process(existing, () => baseFileText(merged, stringifyYaml));
		const name = await this.renameToCurrent(existing, wanted);
		new Notice(t("bases.updated", { name }));
		if (interactive) await this.app.workspace.getLeaf(false).openFile(existing);
	}

	/** 0.4 이전 노트에는 last_watched가 없다: 감상 날짜에서 채워 정렬이 되게 한다. */
	private async backfillLastWatched(entries: DiaryEntry[]): Promise<number> {
		let count = 0;
		for (const e of entries) {
			if (!e.watchedDates.length) continue;
			const file = this.app.vault.getAbstractFileByPath(e.path);
			if (!(file instanceof TFile)) continue;
			const fm = this.app.metadataCache.getFileCache(file)?.frontmatter;
			if (fm?.["last_watched"]) continue;
			await this.app.fileManager.processFrontMatter(file, (f: Record<string, unknown>) => {
				f["last_watched"] = lastWatched(e.watchedDates);
			});
			count++;
		}
		return count;
	}

	/**
	 * 연말 결산에 넣을 책: Bookdrop이 있으면 Bookdrop이 책 노트라고 하는 노트, 없으면 book 태그나 ISBN이 있는 노트 중
	 * 다 읽은 날(finished)이 있는 것. 설정에서 끌 수 있다.
	 */
	bookEntries(): BookEntry[] {
		if (!this.settings.recapBooks) return [];
		const plugins = (this.app as unknown as { plugins?: { plugins?: Record<string, unknown> } }).plugins?.plugins;
		const api = (plugins?.["bookdrop"] as { api?: { version?: unknown; isBookNote?: unknown } } | undefined)?.api;
		const isBookNote = api && api.version === 1 && typeof api.isBookNote === "function" ? (api.isBookNote as (f: TFile) => boolean) : null;
		const out: BookEntry[] = [];
		for (const file of this.app.vault.getMarkdownFiles()) {
			const fm = this.app.metadataCache.getFileCache(file)?.frontmatter;
			if (!fm?.["finished"]) continue;
			let isBook = false;
			try {
				isBook = isBookNote ? isBookNote(file) : looksLikeBookNote(fm);
			} catch {
				isBook = looksLikeBookNote(fm);
			}
			if (!isBook) continue;
			const book = bookFromFrontmatter(file.path, file.basename, fm);
			if (book) out.push(book);
		}
		return out;
	}

	private pickRecapYear(): void {
		const bookYears = this.bookEntries().map((b) => Number(b.finished.slice(0, 4)));
		const years = [...new Set([...yearsWithEntries(this.diaryEntries()), ...bookYears])].sort((a, b) => b - a);
		if (!years.length) {
			new Notice(t("recap.noData"));
			return;
		}
		new YearPickModal(this.app, years, (year) => void this.createRecap(year)).open();
	}

	/** 연말 결산 노트를 만들거나, 이미 있으면(어느 언어로 만들었든) 결산 부분만 새로 고친다. */
	async createRecap(year: number): Promise<void> {
		const wanted = `${t("recap.fileName", { year })}.md`;
		const names = [wanted, ...MEDIA_LANGS.map((l) => `${tFor(l, "recap.fileName", { year })}.md`)];
		const titles = MEDIA_LANGS.map((l) => tFor(l, "recap.title", { year }));
		const block = buildRecap(this.diaryEntries(), year, this.bookEntries());

		const existing = this.findInBase(names);
		if (existing) {
			const title = t("recap.title", { year });
			await this.app.vault.process(existing, (content) => relabelRecapTitle(replaceRecapBlock(content, block), titles, title));
			const name = await this.renameToCurrent(existing, wanted);
			new Notice(t("recap.updated", { name: name.replace(/\.md$/, "") }));
			await this.app.workspace.getLeaf(false).openFile(existing);
			return;
		}
		const folder = this.baseFolder();
		if (folder) await this.ensureFolder(folder);
		const file = await this.app.vault.create(this.inBase(wanted), newRecapNote(year, block));
		new Notice(t("recap.created", { name: file.basename }));
		await this.app.workspace.getLeaf(false).openFile(file);
	}

	/** 별점을 날짜와 함께 저장했을 때 그날 데일리 노트에 한 줄 남긴다. */
	private async logToDailyNote(saved: SavedReview): Promise<void> {
		if (!this.settings.dailyEnabled) return;
		const config = await readDailyConfig(this.app);
		const daily = await getOrCreateDailyNote(this.app, config, saved.date);
		const key = `[[${saved.file.basename}]]`;
		const parts = [`- ${saved.statusText} · ${key}`, saved.rating ? starString(saved.rating) : ""].filter(Boolean).join(" ");
		const line = saved.oneLiner ? `${parts} — ${saved.oneLiner}` : parts;
		// 직접 정한 제목이 없으면 지금 언어의 기본 제목으로 만들되, 다른 언어로 만든 섹션이 있으면 거기에 이어 쓴다.
		const custom = this.settings.dailyHeading.trim();
		const headings = custom ? [custom] : [t("daily.heading"), ...MEDIA_LANGS.map((l) => tFor(l, "daily.heading"))];
		await this.app.vault.process(daily, (content) => upsertSectionLine(content, headings, key, line));
		new Notice(t("daily.added", { date: saved.date }));
	}

	contentLang(): ContentLang {
		const c = this.settings.contentLang;
		// 작품 정보는 한국어·영어로 받는다. 다른 화면 언어에서는 영어 제목·줄거리를 먼저 보여준다.
		if (c !== "auto") return c;
		return getLang() === "ko" ? "ko" : "en";
	}

	searchOptions(): SearchOptions {
		return {
			tmdbKey: this.settings.tmdbKey,
			contentLang: this.contentLang(),
			musicStore: this.settings.musicStore,
			maxResults: this.settings.maxResults,
		};
	}

	defaultSubfolder(type: MediaType): string {
		return t(`sub.${type}` as Key);
	}

	private openSearch(initialQuery: string, type: MediaType, onChoose: (item: MediaItem) => void | Promise<void>): void {
		new MediaSearchModal(this.app, {
			initialQuery,
			type,
			options: this.searchOptions(),
			onTypeChange: (next) => {
				this.settings.lastType = next;
				void this.saveSettings();
			},
			onChoose,
		}).open();
	}

	/** 프런트매터의 title_ko → title → 파일 이름 순으로 검색어를 추정 */
	private guessQuery(file: TFile): string {
		const fm = this.app.metadataCache.getFileCache(file)?.frontmatter;
		for (const key of ["title_ko", "title", "title_en"]) {
			const v: unknown = fm?.[key];
			if (typeof v === "string" && v.trim()) return v.trim();
		}
		return file.basename.replace(/\s*\(\d{4}\)\s*$/, "");
	}

	private extrasWithReferences(item: MediaItem): RenderExtras {
		return { ...this.extras(item), references: this.referencesFor(item.type, this.referenceValuesFromItem(item)) };
	}

	private extras(item: MediaItem): RenderExtras {
		return { status: defaultStatusLabel(item.type, this.settings.defaultStatus) };
	}

	private targetFolder(type: MediaType): string {
		const base = this.settings.folder.trim();
		if (!this.settings.useSubfolders) return base;
		const sub = this.settings.subfolders[type] || this.defaultSubfolder(type);
		return [base, sub].filter(Boolean).join("/");
	}

	/**
	 * 새 노트를 만든다. quiet: 원작 연결처럼 다른 작업 중에 만들 때 (폴더를 묻거나 노트를 열거나 별점 창을 띄우지 않음).
	 * 이미 같은 이름의 노트가 있으면 그 노트를 돌려준다. 폴더 선택을 취소하면 null.
	 */
	async createNote(item: MediaItem, opts: { quiet?: boolean } = {}): Promise<TFile | null> {
		const quiet = opts.quiet ?? false;
		const folder = this.settings.askFolderEachTime && !quiet ? await this.pickFolder(this.targetFolder(item.type)) : this.targetFolder(item.type);
		if (folder === null) return null; // 폴더 선택 취소
		if (folder) await this.ensureFolder(folder);

		const extras = this.extrasWithReferences(item);
		const fileName = makeFileName(this.settings.fileNameTemplate, item, extras);
		const path = normalizePath(folder ? `${folder}/${fileName}.md` : `${fileName}.md`);

		const existing = this.app.vault.getAbstractFileByPath(path);
		if (existing instanceof TFile) {
			if (!quiet) {
				new Notice(t("notice.exists", { name: existing.basename }));
				await this.app.workspace.getLeaf(false).openFile(existing);
			}
			return existing;
		}

		const content = renderTemplate(this.noteTemplate(item.type), item, extras);
		const file = await this.app.vault.create(path, content);
		new Notice(t("notice.created", { name: file.basename }));
		if (quiet) return file;
		if (this.settings.openAfterCreate) {
			await this.app.workspace.getLeaf(false).openFile(file);
		}
		if (this.settings.reviewAfterCreate) {
			this.openReview(file, { type: item.type, status: this.settings.defaultStatus });
		}
		return file;
	}


	/** 폴더 선택 창을 띄워 경로를 돌려준다. 취소하면 null */
	private pickFolder(defaultPath: string): Promise<string | null> {
		return new Promise((resolve) => {
			new FolderPickModal(this.app, defaultPath, resolve).open();
		});
	}

	async fillFrontmatter(file: TFile, item: MediaItem): Promise<void> {
		const fields = frontmatterFields(item, this.extras(item));
		const overwrite = this.settings.overwriteFrontmatter;
		let changed = 0;
		await this.app.fileManager.processFrontMatter(file, (fm: Record<string, unknown>) => {
			for (const [key, value] of Object.entries(fields)) {
				if (PERSONAL_FIELDS.includes(key) || isEmpty(value)) continue;
				if (!overwrite && !isEmpty(fm[key])) continue;
				fm[key] = value;
				changed++;
			}
			if (isEmpty(fm["status"])) {
				fm["status"] = this.extras(item).status;
				changed++;
			}
		});
		new Notice(changed ? t("notice.filled", { count: changed }) : t("notice.nothingToFill"));
	}

	private async ensureFolder(folder: string): Promise<void> {
		const path = normalizePath(folder);
		const f = this.app.vault.getAbstractFileByPath(path);
		if (f instanceof TFolder) return;
		if (f) throw new Error(t("notice.notFolder", { path }));
		// 중간 폴더까지 한 번에 만든다.
		const parts = path.split("/");
		for (let i = 1; i <= parts.length; i++) {
			const p = parts.slice(0, i).join("/");
			if (!this.app.vault.getAbstractFileByPath(p)) await this.app.vault.createFolder(p);
		}
	}

	noteTemplate(type: MediaType): string {
		const group = groupOf(type);
		return this.settings.templates[group] || defaultTemplate(group, getLang());
	}

	async loadSettings(): Promise<void> {
		const saved = (await this.loadData()) as Partial<MediaDiarySettings> | null;
		this.settings = Object.assign({}, DEFAULT_SETTINGS, saved ?? {});
		// 중첩 객체는 빠진 키가 없도록 기본값과 합친다.
		this.settings.subfolders = Object.assign({}, DEFAULT_SETTINGS.subfolders, saved?.subfolders ?? {});
		this.settings.templates = Object.assign({}, DEFAULT_SETTINGS.templates, saved?.templates ?? {});
		this.settings.referenceSites = Object.assign({}, DEFAULT_SETTINGS.referenceSites, saved?.referenceSites ?? {});
		for (const g of ["video", "comic", "music"] as const) {
			if (isDefaultTemplate(this.settings.templates[g])) this.settings.templates[g] = "";
		}
		if (!asMediaType(this.settings.lastType)) this.settings.lastType = "movie";
		// 이전 버전의 기본값 KR 스토어에는 음악이 없어 검색이 비었다. 음악을 파는 스토어로 옮긴다.
		if (!(MUSIC_STORES as readonly string[]).includes(this.settings.musicStore)) this.settings.musicStore = DEFAULT_MUSIC_STORE;
		setLanguage(this.settings.language);
	}

	async saveSettings(): Promise<void> {
		this.applyLanguage();
		await this.saveData(this.settings);
	}
}

function isEmpty(v: unknown): boolean {
	return v === null || v === undefined || v === "" || (Array.isArray(v) && v.length === 0);
}
