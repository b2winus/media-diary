# Media Diary

[한국어](README.ko.md)

Keep a diary of what you've watched, read, and listened to — movies, series, anime, webtoons, manga, and albums — right inside Obsidian. Search a title, pick it, and Media Diary creates a note with the poster, credits, and details, then asks for a half-star rating and a one-line review.

Media Diary is built around Korean content: Korean titles, broadcasters, streaming services, and K-pop release types come through naturally. Content from anywhere else works just as well, and the interface is available in English, Korean, Chinese (Simplified), Japanese, French, and Spanish.

## Features

- **Six media types in one search window:** movies and series (TMDB), anime, webtoons, and manga (AniList), albums (Apple Music).
- **Find albums by album title, song title, or artist**, in Korean or English. When a song matches, the result shows it (♪ Holssi) and the note is made for the album it's on.
- **Three titles per work:** Korean, English, and original titles are all saved, and the extra ones go into `aliases` so any of them finds the note.
- **Korean works first:** search in Korean and Korean titles rise to the top.
- **Details that matter for K-content:** broadcaster (tvN, JTBC…), streaming services in Korea (Netflix, TVING…), Korean age rating, webtoon platform and serial status, album type (studio album, EP, single, OST).
- **Ratings out of 5 in half stars**, shown as ★★★★½ in the note, plus status, a one-line review, keywords, and a viewing log (`watched_dates`) that grows each time you revisit something.
- **Episode and chapter progress:** mark the next episode as seen with one command, or record a specific episode with its own rating and a short note. Reaching the final episode of a finished show marks it as watched.
- **Original ↔ adaptation links:** connect a webtoon to its drama (or the other way round) and both notes link to each other.
- **Reference links:** each note gets search links to review and info sites suited to your language (Watcha Pedia and Naver for Korean, IMDb and Letterboxd for English, Douban, Filmarks, AlloCiné, FilmAffinity, and more). You choose the sites.
- **Quotes, lyrics, and memos:** keep favorite lines and free notes in their own sections of the note.
- **Templates you can edit**, one each for video, comics, and music. Lines whose variables are empty are left out, so a movie note never shows an empty "network" line.
- **Fill an existing note:** search and add details to a note you already have, without touching your rating or review.
- **See everything at once (Bases):** one command builds a base with *This year*, *Top rated*, *Want to*, *In progress*, and a poster gallery by type.
- **Year in review:** a note with your count by type, average rating, best of the year, five-star list, ratings and month-by-month charts, top genres, revisits, and one-line reviews. Books you finished that year (from Bookdrop) can join in.
- **Daily notes:** optionally log "watched · [[Title]] ★★★★½" to the day's daily note when you save a rating.
- **Six interface languages:** English, Korean, Chinese (Simplified), Japanese, French, and Spanish, or follow Obsidian's language. Switching applies right away to menus, commands, the ribbon icon, and the views file.

## Getting started

1. Install Media Diary from Community plugins and enable it.
2. For movies and series, get a free TMDB key: sign up at [themoviedb.org](https://www.themoviedb.org/), open [Settings → API](https://www.themoviedb.org/settings/api), and copy the **API key** or the **API Read Access Token**. Paste it in Media Diary settings and press **Test connection**. Webtoons, manga, anime, and albums need no key.
3. Click the clapperboard icon in the ribbon, or run **Search and add to your media diary**.

## Commands

| Command | What it does |
| --- | --- |
| Search and add to your media diary | Choose a type, search, and create a note. |
| Rate and review the current note | Opens the star rating, status, and one-line review window. |
| Add a quote or memo to the current note | Opens a small window for a quote, lyric, or memo only. |
| Fill current note's properties with media info | Adds details to the current note. Your rating, status, and review are kept. |
| Create or refresh Media Diary views (Bases) | Creates `Media Diary.base` in your diary folder, or refreshes it if it's already there. |
| Create year in review | Pick a year and get a recap note. Running it again refreshes the generated part and keeps anything you wrote around it. |
| Record episode or chapter | For series, anime, webtoons, and manga: pick the episode (seasons and episode titles come from TMDB for series), and optionally rate it and add a note. |
| Mark next episode or chapter as seen (+1) | Moves your progress on by one without opening a window. |
| Link original work or adaptation | Search for the other work; Media Diary finds its note or creates one, and links the two. |
| Insert or refresh reference links | Adds or updates the *References* section of the current note. |

## Rating window

- **Stars:** click a star (the left half gives half a star), or use ← → to adjust and 0 to clear. Numbers 1–5 set whole stars.
- **One-line review**, **status**, and the **date**, which is added to your viewing log.
- **Words to keep:** a favorite line, quote, or lyric, with an optional source (who said it, episode, track). It goes into the note's *Quotes* section (*Lyrics & lines* for albums) as a quote callout.
- **Memo:** anything else, saved under *Memo* with the date.

Press Ctrl/Cmd + Enter to save. Open the window again any time to add another quote; earlier ones are kept.

The rating is saved twice: as stars you can read at a glance, and as a number for sorting in Bases or Dataview.

```yaml
status: watched
my_rating: 4.5
stars: ★★★★½
one_liner: "Quiet, warm, and devastating."
watched_dates: ["2026-10-23"]
```

```markdown
## Quotes

> [!quote] The lead · Ep. 3 · 2026-10-27
> I'm not a good person, but I want to be.
```

## Progress, adaptations, and references

**Progress.** Your place is saved as `last_episode` (S1E5 for series, a number for anime) or `last_chapter` (webtoons and manga). The first record moves a *want to* title to *watching* or *reading*. When you reach the last episode of a series that has ended, or the last chapter of a completed webtoon, the status becomes *watched* or *read* and the date goes into your viewing log. Give an episode a rating or a note and it's added as a row in the note's *Episode log* or *Chapter log* table; recording the same episode again updates its row.

**Adaptations.** Run *Link original work or adaptation* in a webtoon or manga note and the search starts on series (from a movie or series note, it starts on webtoons). The adaptation gets `based_on: "[[Original]]"`, and the original gets the adaptation in its `adaptations` list. Two works of the same kind are linked with `related` instead.

**References.** New notes get a *References* section with search links built from the title, original title, and year. Change the sites in **Settings → Reference links**, one per line as `Name | URL`, with `{title}`, `{title_ko}`, `{title_en}`, `{original}`, `{year}`, and `{artist}` as placeholders. The links are made on your device; nothing is sent anywhere until you click one.

**Keywords.** The rating window shows keyword chips such as *Moving* or *Great soundtrack*. Picked keywords are saved as a `keywords` list you can filter on in Bases. Edit the choices in settings.

## Views, year in review, and daily notes

**Views.** The base shows only notes made by Media Diary. *This year* lists what you enjoyed this year, newest first; *Top rated* sorts by your rating; *Want to* and *In progress* follow the status; the gallery groups posters and covers by type. Run the command again at any time to refresh it: Media Diary rewrites its five views and column names in the current language, and keeps any views, formulas, and properties you added yourself. Requires Obsidian 1.9 or later with the Bases core plugin on. Notes from before 0.4 get a `last_watched` property the first time you run the command, so they sort by date.

**Year in review.** Counts a title in a year when one of its viewing dates falls in that year. A title marked as watched with no viewing date counts in the year its note was created. Books you finished that year are added in a *Books read* section: Media Diary asks Bookdrop which notes are books when it's installed, and otherwise looks for notes tagged `book` or with an `isbn`, counting those with a `finished` date. Turn this off in settings. The recap sits between two markers in the note; write your own reflections above or below them.

**Daily notes.** Turn on *Log to the daily note* in settings. Media Diary uses the folder, date format, and template from Obsidian's Daily notes settings, creates the day's note if needed, and adds the line under a *Media Diary* heading. Saving the same title again on the same day updates its line.

## Language

Choose a language or *Follow Obsidian* under **Settings → Media Diary → Interface language**: English, 한국어, 中文（简体）, 日本語, Français, or Español. The change applies at once:

- the ribbon icon's name (on hover, in its right-click menu, and in the ribbon settings), and the command names;
- the views file: its five views and column names are rewritten, and the file is renamed to match (`Media Diary.base`, `미디어 다이어리.base`, `メディア日記.base`, …);
- new notes, templates, reference sites, keywords, the year in review, and the daily-note heading.

Existing notes keep the words they were written with, and every language keeps working together: a status like 봤음 or 観た counts the same as *watched*, a daily-note section made in another language keeps being used, and running year in review again renames that year's recap and updates its title. If your type folders already exist in an earlier language (for example *영화*), Media Diary keeps saving new notes there instead of starting a new folder.

*Content language* (which title and synopsis come first) is Korean or English. With *Automatic*, it's Korean when the interface is Korean and English otherwise.

## Data sources

- Movie and series data: [TMDB](https://www.themoviedb.org/). *This product uses the TMDB API but is not endorsed or certified by TMDB.*
- Anime, webtoon, and manga data: [AniList](https://anilist.co/).
- Album data: Apple iTunes Search API. Searches use the US store by default (Japan, UK, Canada, and Australia are also available in settings). The Korean store doesn't sell music, so it can't be used; Korean artists and songs are found in the other stores, though their titles often appear in English or romanized form.

Media Diary only sends your search terms (and, when you record a series episode, the show's ID) to these services. Your API key is stored in your vault's plugin settings.

## Support

If Media Diary is useful to you, you can [buy me a coffee](https://buymeacoffee.com/4h9fg59wsgd).

## License

MIT
