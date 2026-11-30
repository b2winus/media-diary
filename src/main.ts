import { MarkdownView, Notice, Plugin, TFile, TFolder, normalizePath, parseYaml, stringifyYaml } from "obsidian";
import { DiaryEntry, entryFromFrontmatter, lastWatched, yearsWithEntries } from "./library";
import { baseFileNames, baseFileText, buildBaseConfig, mergeBaseConfig } from "./bases";
import { buildRecap, newRecapNote, relabelRecapTitle, replaceRecapBlock } from "./recap";
import { getOrCreateDailyNote, readDailyConfig } from "./daily-note";
import { starString, upsertSectionLine } from "./note-body";
import { ReviewDefaults, SavedReview } from "./ui/review-modal";
import { YearPickModal } from "./ui/year-modal";
import { DEFAULT_SETTINGS, MediaDiarySettingTab, MediaDiarySettings } from "./settings";
import { MediaSearchModal } from "./ui/search-modal";
import { ReviewModal } from "./ui/review-modal";
import { FolderPickModal } from "./ui/folder-suggest";
import { ContentLang, MediaItem, MediaType, SearchOptions, groupOf } from "./types";
import { RenderExtras, defaultTemplate, frontmatterFields, isDefaultTemplate, makeFileName, renderTemplate } from "./template";
import { asMediaType, defaultStatusLabel } from "./status";
import { DEFAULT_MUSIC_STORE, MUSIC_STORES } from "./providers/itunes";
import { Key, Lang, MEDIA_LANGS, getLang, setLanguage, t, tFor } from "./i18n";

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
			this.openSearch("", this.settings.lastType, (item) => this.createNote(item)),
		);
		this.applyRibbonLabel();
		this.registerCommands();

		this.addSettingTab(new MediaDiarySettingTab(this.app, this));
	}

	/** 명령은 등록할 때의 이름으로 남으므로, 언어가 바뀌면 지우고 새 이름으로 다시 등록한다. */
	private registerCommands(): void {
		for (const id of ["add-to-diary", "review-current-note", "add-quote-or-memo", "fill-current-note", "create-views", "year-in-review"]) this.removeCommand(id);

		this.addCommand({
			id: "add-to-diary",
			name: t("cmd.create"),
			callback: () => this.openSearch("", this.settings.lastType, (item) => this.createNote(item)),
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
		new ReviewModal(this.app, file, { ...defaults, onSaved: (saved) => this.logToDailyNote(saved) }).open();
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

	private pickRecapYear(): void {
		const years = yearsWithEntries(this.diaryEntries());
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
		const block = buildRecap(this.diaryEntries(), year);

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
		return c === "auto" ? getLang() : c;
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

	private extras(item: MediaItem): RenderExtras {
		return { status: defaultStatusLabel(item.type, this.settings.defaultStatus) };
	}

	private targetFolder(type: MediaType): string {
		const base = this.settings.folder.trim();
		if (!this.settings.useSubfolders) return base;
		const sub = this.settings.subfolders[type] || this.defaultSubfolder(type);
		return [base, sub].filter(Boolean).join("/");
	}

	async createNote(item: MediaItem): Promise<void> {
		const folder = this.settings.askFolderEachTime ? await this.pickFolder(this.targetFolder(item.type)) : this.targetFolder(item.type);
		if (folder === null) return; // 폴더 선택 취소
		if (folder) await this.ensureFolder(folder);

		const extras = this.extras(item);
		const fileName = makeFileName(this.settings.fileNameTemplate, item, extras);
		const path = normalizePath(folder ? `${folder}/${fileName}.md` : `${fileName}.md`);

		const existing = this.app.vault.getAbstractFileByPath(path);
		if (existing instanceof TFile) {
			new Notice(t("notice.exists", { name: existing.basename }));
			await this.app.workspace.getLeaf(false).openFile(existing);
			return;
		}

		const content = renderTemplate(this.noteTemplate(item.type), item, extras);
		const file = await this.app.vault.create(path, content);
		new Notice(t("notice.created", { name: file.basename }));
		if (this.settings.openAfterCreate) {
			await this.app.workspace.getLeaf(false).openFile(file);
		}
		if (this.settings.reviewAfterCreate) {
			this.openReview(file, { type: item.type, status: this.settings.defaultStatus });
		}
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
