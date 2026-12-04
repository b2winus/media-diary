import { t } from "../i18n";
import { clampRating, ratingAt } from "./review-modal";

/**
 * 별점 입력 (5점 만점, 0.5 단위). 별의 왼쪽 절반은 반 개, ← → 로 0.5씩, 숫자 1~5, 0은 지우기.
 * 별점 창과 같은 모양·같은 CSS를 쓴다 (별이 옆 글자 때문에 움직이지 않게 너비 고정).
 */
export class StarInput {
	value: number;
	private starsEl: HTMLElement;
	private textEl: HTMLElement;
	private onChange: (v: number) => void;

	constructor(parent: HTMLElement, initial: number, onChange: (v: number) => void = () => {}) {
		this.value = clampRating(initial);
		this.onChange = onChange;
		const wrap = parent.createDiv({ cls: "media-diary-stars-wrap" });
		this.starsEl = wrap.createDiv({
			cls: "media-diary-stars",
			attr: { tabindex: "0", role: "slider", "aria-valuemin": "0", "aria-valuemax": "5", "aria-label": t("review.rating") },
		});
		for (let i = 0; i < 5; i++) this.starsEl.createSpan({ cls: "media-diary-star", text: "★" });
		this.textEl = wrap.createSpan({ cls: "media-diary-rating-text" });

		const fractionOf = (e: MouseEvent) => {
			const rect = this.starsEl.getBoundingClientRect();
			return rect.width ? (e.clientX - rect.left) / rect.width : 0;
		};
		this.starsEl.addEventListener("mousemove", (e) => this.paint(ratingAt(fractionOf(e))));
		this.starsEl.addEventListener("mouseleave", () => this.paint(this.value));
		this.starsEl.addEventListener("click", (e) => this.set(ratingAt(fractionOf(e))));
		this.starsEl.addEventListener("keydown", (e) => {
			let next: number | null = null;
			if (e.key === "ArrowRight" || e.key === "ArrowUp") next = clampRating(this.value + 0.5);
			else if (e.key === "ArrowLeft" || e.key === "ArrowDown") next = clampRating(this.value - 0.5);
			else if (e.key === "0" || e.key === "Backspace" || e.key === "Delete") next = 0;
			else if (/^[1-5]$/.test(e.key)) next = Number(e.key);
			if (next === null) return;
			e.preventDefault();
			this.set(next);
		});
		const clear = wrap.createEl("button", { cls: "clickable-icon media-diary-clear", attr: { "aria-label": t("review.clear") } });
		clear.setText("×");
		clear.addEventListener("click", () => this.set(0));
		this.paint(this.value);
	}

	focus(): void {
		this.starsEl.focus();
	}

	set(v: number): void {
		this.value = clampRating(v);
		this.paint(this.value);
		this.onChange(this.value);
	}

	private paint(v: number): void {
		Array.from(this.starsEl.children).forEach((s, i) => {
			(s as HTMLElement).toggleClass("is-full", v >= i + 1);
			(s as HTMLElement).toggleClass("is-half", v === i + 0.5);
		});
		this.starsEl.setAttr("aria-valuenow", String(v));
		this.textEl.setText(v ? `${v} / 5` : t("review.noRating"));
	}
}
