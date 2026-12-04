import { App, ButtonComponent, DropdownComponent, Modal, Setting, TFile } from "obsidian";
import { t } from "../i18n";
import { EpisodeRef, ProgressKind, SeasonInfo, formatEpisode } from "../progress";
import { EpisodeInfo } from "../providers/tmdb";
import { todayString } from "../template";
import { StarInput } from "./stars";

export interface ProgressInput {
	kind: ProgressKind;
	/** seasonEpisode일 때 */
	episodeRef?: EpisodeRef;
	/** episode·chapter일 때 */
	number?: number;
	/** 회차 제목 (TMDB에서 받았을 때) */
	title: string;
	rating: number;
	note: string;
	date: string;
	seasons: SeasonInfo[];
	/** 종영·완결 여부 (TMDB에서 받았을 때만 true/false, 모르면 null) */
	ended: boolean | null;
}

export interface ProgressModalOptions {
	kind: ProgressKind;
	/** 처음에 고를 회차 (보통 지난 기록의 다음 회) */
	initial: EpisodeRef;
	/** 드라마의 시즌 정보와 회차 목록을 불러오는 함수. 없거나 실패하면 숫자 입력으로 */
	loadSeasons?: () => Promise<{ seasons: SeasonInfo[]; ended: boolean }>;
	loadEpisodes?: (season: number) => Promise<EpisodeInfo[]>;
	onSubmit: (input: ProgressInput) => Promise<void>;
}

/** 회차·화수 기록 창 */
export class ProgressModal extends Modal {
	private file: TFile;
	private opts: ProgressModalOptions;
	private ref: EpisodeRef;
	private episodeTitle = "";
	private note = "";
	private date = todayString();
	private seasons: SeasonInfo[] = [];
	private ended: boolean | null = null;
	private episodes = new Map<number, EpisodeInfo>();
	private stars: StarInput | null = null;
	private pickerEl: HTMLElement | null = null;
	private titleEl2: HTMLElement | null = null;

	constructor(app: App, file: TFile, opts: ProgressModalOptions) {
		super(app);
		this.file = file;
		this.opts = opts;
		this.ref = { ...opts.initial };
	}

	onOpen(): void {
		const { contentEl } = this;
		this.modalEl.addClass("media-diary-review");
		this.titleEl.setText(`${t("progress.title")} · ${this.file.basename}`);

		this.pickerEl = contentEl.createDiv();
		this.renderNumberPicker();
		if (this.opts.kind === "seasonEpisode" && this.opts.loadSeasons) void this.loadSeasons();

		const ratingSetting = new Setting(contentEl).setName(t("progress.rating")).setDesc(t("progress.ratingDesc"));
		ratingSetting.settingEl.addClass("media-diary-rating-setting");
		this.stars = new StarInput(ratingSetting.controlEl, 0);

		new Setting(contentEl).setName(t("progress.note")).addText((tx) => {
			tx.setPlaceholder(t("progress.notePlaceholder")).onChange((v) => {
				this.note = v;
			});
			tx.inputEl.addClass("media-diary-oneliner");
		});
		new Setting(contentEl).setName(t("review.date")).addText((tx) => {
			tx.inputEl.type = "date";
			tx.setValue(this.date).onChange((v) => {
				this.date = v;
			});
		});

		const footer = contentEl.createDiv({ cls: "modal-button-container" });
		footer.createSpan({ cls: "media-diary-hint", text: t("review.saveHint") });
		new ButtonComponent(footer).setButtonText(t("review.save")).setCta().onClick(() => void this.save());
		this.scope.register(["Mod"], "Enter", (e) => {
			e.preventDefault();
			void this.save();
			return false;
		});
	}

	private label(): string {
		return t(this.opts.kind === "chapter" ? "progress.chapter" : "progress.episode");
	}

	/** 숫자 입력 (시즌 정보가 없을 때, 애니, 웹툰·만화) */
	private renderNumberPicker(): void {
		const el = this.pickerEl;
		if (!el) return;
		el.empty();
		if (this.opts.kind === "seasonEpisode") {
			new Setting(el).setName(t("progress.season")).addText((tx) => {
				tx.inputEl.type = "number";
				tx.inputEl.min = "1";
				tx.setValue(String(this.ref.season)).onChange((v) => {
					this.ref.season = Math.max(1, Math.floor(Number(v)) || 1);
				});
			});
		}
		new Setting(el).setName(this.label()).addText((tx) => {
			tx.inputEl.type = "number";
			tx.inputEl.min = "1";
			tx.setValue(String(this.ref.episode)).onChange((v) => {
				this.ref.episode = Math.max(1, Math.floor(Number(v)) || 1);
			});
			window.setTimeout(() => tx.inputEl.select(), 0);
		});
	}

	private async loadSeasons(): Promise<void> {
		try {
			const info = await this.opts.loadSeasons!();
			if (!info.seasons.length) return;
			this.seasons = info.seasons;
			this.ended = info.ended;
			if (!this.seasons.some((s) => s.season === this.ref.season)) this.ref = { season: this.seasons[0].season, episode: 1 };
			await this.renderSeasonPicker();
		} catch (err) {
			// 키가 없거나 네트워크 문제: 숫자 입력을 그대로 쓴다.
			console.error("[Media Diary]", err);
		}
	}

	/** TMDB 시즌·회차 목록으로 고르기 */
	private async renderSeasonPicker(): Promise<void> {
		const el = this.pickerEl;
		if (!el) return;
		el.empty();
		let episodeDd: DropdownComponent | null = null;
		new Setting(el).setName(t("progress.season")).addDropdown((dd) => {
			for (const s of this.seasons) dd.addOption(String(s.season), s.name || t("progress.seasonN", { n: s.season }));
			dd.setValue(String(this.ref.season)).onChange((v) => {
				this.ref = { season: Number(v), episode: 1 };
				void this.fillEpisodes(episodeDd);
			});
		});
		new Setting(el).setName(this.label()).addDropdown((dd) => {
			episodeDd = dd;
			dd.onChange((v) => {
				this.ref.episode = Number(v);
				this.showEpisodeTitle();
			});
		});
		this.titleEl2 = el.createDiv({ cls: "media-diary-meta media-diary-progress-title" });
		await this.fillEpisodes(episodeDd);
	}

	private async fillEpisodes(dd: DropdownComponent | null): Promise<void> {
		if (!dd) return;
		const season = this.seasons.find((s) => s.season === this.ref.season);
		const count = season?.episodes ?? 0;
		this.episodes.clear();
		try {
			for (const e of (await this.opts.loadEpisodes?.(this.ref.season)) ?? []) this.episodes.set(e.episode, e);
		} catch (err) {
			console.error("[Media Diary]", err);
		}
		dd.selectEl.empty();
		for (let n = 1; n <= Math.max(count, this.episodes.size); n++) {
			const name = this.episodes.get(n)?.name;
			dd.addOption(String(n), name ? `${n}. ${name}` : String(n));
		}
		if (this.ref.episode > Math.max(count, this.episodes.size)) this.ref.episode = 1;
		dd.setValue(String(this.ref.episode));
		this.showEpisodeTitle();
	}

	private showEpisodeTitle(): void {
		const e = this.episodes.get(this.ref.episode);
		this.episodeTitle = e?.name ?? "";
		this.titleEl2?.setText([formatEpisode(this.ref), e?.airDate].filter(Boolean).join(" · "));
	}

	private async save(): Promise<void> {
		const input: ProgressInput = {
			kind: this.opts.kind,
			title: this.episodeTitle,
			rating: this.stars?.value ?? 0,
			note: this.note.trim(),
			date: /^\d{4}-\d{2}-\d{2}$/.test(this.date) ? this.date : todayString(),
			seasons: this.seasons,
			ended: this.ended,
		};
		if (this.opts.kind === "seasonEpisode") input.episodeRef = { ...this.ref };
		else input.number = this.ref.episode;
		this.close();
		await this.opts.onSubmit(input);
	}

	onClose(): void {
		this.contentEl.empty();
	}
}
