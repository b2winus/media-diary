import { App, SuggestModal } from "obsidian";
import { t } from "../i18n";

/** 결산할 연도를 고르는 창. 기록이 있는 연도만 보여준다. */
export class YearPickModal extends SuggestModal<number> {
	private years: number[];
	private onPick: (year: number) => void;

	constructor(app: App, years: number[], onPick: (year: number) => void) {
		super(app);
		this.years = years;
		this.onPick = onPick;
		this.setPlaceholder(t("recap.pickYear"));
	}

	getSuggestions(query: string): number[] {
		const q = query.trim();
		return q ? this.years.filter((y) => String(y).includes(q)) : this.years;
	}

	renderSuggestion(year: number, el: HTMLElement): void {
		el.setText(String(year));
	}

	onChooseSuggestion(year: number): void {
		this.onPick(year);
	}
}
