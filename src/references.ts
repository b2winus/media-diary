import { Lang } from "./i18n";
import { MediaGroup } from "./types";

/**
 * 참고 링크: 작품 제목으로 리뷰·정보 사이트의 검색 주소를 만든다.
 * 사이트에 직접 접속하거나 내용을 가져오지 않고, 링크만 노트에 넣는다.
 *
 * 한 줄에 사이트 하나: `이름 | 주소`. 주소 안의 자리 표시:
 *   {title} 표시 제목 · {title_ko} 한글 제목 · {title_en} 영문 제목 · {original} 원제 · {year} 연도 · {artist} 아티스트
 * 값이 비어 있으면 {title}로 대신한다. 값은 주소에 맞게 인코딩된다.
 */

export interface ReferenceValues {
	title: string;
	title_ko?: string;
	title_en?: string;
	original?: string;
	year?: string;
	artist?: string;
}

export interface ReferenceSite {
	name: string;
	url: string;
}

const SITES = {
	watcha: "왓챠피디아 | https://pedia.watcha.com/ko-KR/search?query={title_ko}",
	naver: "네이버 | https://search.naver.com/search.naver?query={title_ko}+{year}",
	imdb: "IMDb | https://www.imdb.com/find/?q={title_en}",
	letterboxd: "Letterboxd | https://letterboxd.com/search/{title_en}/",
	rotten: "Rotten Tomatoes | https://www.rottentomatoes.com/search?search={title_en}",
	mal: "MyAnimeList | https://myanimelist.net/search/all?q={title_en}",
	doubanMovie: "豆瓣电影 | https://search.douban.com/movie/subject_search?search_text={title}",
	filmarks: "Filmarks | https://filmarks.com/search/movies?q={title}",
	allocine: "AlloCiné | https://www.allocine.fr/rechercher/?q={title}",
	senscritique: "SensCritique | https://www.senscritique.com/search?query={title}",
	filmaffinity: "FilmAffinity | https://www.filmaffinity.com/es/search.php?stext={title}",

	naverWebtoon: "네이버웹툰 | https://comic.naver.com/search?keyword={title_ko}",
	kakaoPage: "카카오페이지 | https://page.kakao.com/search/result?keyword={title_ko}",
	malManga: "MyAnimeList | https://myanimelist.net/manga.php?q={title_en}&cat=manga",
	mangaUpdates: "MangaUpdates | https://www.mangaupdates.com/search.html?search={title_en}",
	doubanBook: "豆瓣读书 | https://search.douban.com/book/subject_search?search_text={title}",

	melon: "멜론 | https://www.melon.com/search/total/index.htm?q={artist}+{title}",
	vibe: "바이브 | https://vibe.naver.com/search?query={artist}+{title}",
	rym: "Rate Your Music | https://rateyourmusic.com/search?searchterm={artist}+{title}&searchtype=l",
	discogs: "Discogs | https://www.discogs.com/search/?q={artist}+{title}&type=all",
	genius: "Genius | https://genius.com/search?q={artist}+{title}",
	doubanMusic: "豆瓣音乐 | https://search.douban.com/music/subject_search?search_text={artist}+{title}",
};

type SiteKey = keyof typeof SITES;

/** 화면 언어마다 기본으로 넣을 사이트 */
const DEFAULTS: Record<Lang, Record<MediaGroup, SiteKey[]>> = {
	ko: {
		video: ["watcha", "naver", "imdb", "letterboxd"],
		comic: ["naverWebtoon", "kakaoPage", "malManga"],
		music: ["melon", "vibe", "rym"],
	},
	en: {
		video: ["imdb", "letterboxd", "rotten", "mal"],
		comic: ["malManga", "mangaUpdates"],
		music: ["rym", "discogs", "genius"],
	},
	zh: {
		video: ["doubanMovie", "imdb", "mal"],
		comic: ["doubanBook", "malManga"],
		music: ["doubanMusic", "rym", "discogs"],
	},
	ja: {
		video: ["filmarks", "imdb", "mal"],
		comic: ["malManga", "mangaUpdates"],
		music: ["rym", "discogs", "genius"],
	},
	fr: {
		video: ["allocine", "senscritique", "imdb", "letterboxd"],
		comic: ["malManga", "mangaUpdates"],
		music: ["rym", "discogs", "genius"],
	},
	es: {
		video: ["filmaffinity", "imdb", "letterboxd"],
		comic: ["malManga", "mangaUpdates"],
		music: ["rym", "discogs", "genius"],
	},
};

/** 설정 입력칸에 보여줄 기본 목록 (한 줄에 하나) */
export function defaultSiteLines(lang: Lang, group: MediaGroup): string {
	return DEFAULTS[lang][group].map((k) => SITES[k]).join("\n");
}

/** `이름 | 주소` 줄들을 읽는다. 형식이 맞지 않는 줄과 # 로 시작하는 줄은 건너뛴다. */
export function parseSites(text: string): ReferenceSite[] {
	const out: ReferenceSite[] = [];
	for (const raw of text.split("\n")) {
		const line = raw.trim();
		if (!line || line.startsWith("#")) continue;
		const bar = line.indexOf("|");
		if (bar === -1) continue;
		const name = line.slice(0, bar).trim();
		const url = line.slice(bar + 1).trim();
		if (name && /^https?:\/\//i.test(url)) out.push({ name, url });
	}
	return out;
}

function fillUrl(pattern: string, v: ReferenceValues): string {
	return pattern.replace(/\{(title|title_ko|title_en|original|year|artist)\}/g, (_m, key: keyof ReferenceValues) => {
		const value = (v[key] ?? "").trim() || (key === "year" || key === "artist" ? "" : v.title);
		return encodeURIComponent(value);
	});
}

/** 사이트 목록 → 마크다운 목록. 링크의 () 는 인코딩해 마크다운이 깨지지 않게 한다. */
export function referenceMarkdown(sites: ReferenceSite[], values: ReferenceValues): string {
	if (!values.title.trim()) return "";
	return sites
		.map((s) => {
			const url = fillUrl(s.url, values)
				.replace(/ /g, "+")
				.replace(/\+{2,}/g, "+")
				.replace(/([?=&/])\+/g, "$1")
				.replace(/\+(&|$)/g, "$1")
				.replace(/\(/g, "%28")
				.replace(/\)/g, "%29");
			return `- [${s.name}](${url})`;
		})
		.join("\n");
}
