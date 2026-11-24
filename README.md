# Folio

A local writing workspace and a static novel reader. Manuscripts stay in plain-text Markdown and JSON, with no database or account required.

## Run the writing workspace

Use Node.js 22.18 or newer, then:

```sh
npm install
npm run dev:cms
```

Open the local URL printed by the server. Reading and writing use the same pages:

- **Library:** create novels, edit each novel’s details, and add or rename genres beside the genre list. Search, filter, group, and sort your collection. Each novel gets a typographic cover generated from its title and author; its colour and layout follow the novel’s ID, so they stay the same when you rename it.
- **Library:** the **Trash** at the bottom of the genre list holds deleted novels until you restore them or delete them permanently. **Recently updated** sorts novels by their latest published chapter.
- **Novel page:** edit its title, author, description, genre, and status. The **Contents** tab shows one volume at a time, chosen from the list of volumes beside it; **Find a chapter** searches every chapter by title or number, and **Find and replace** searches the text of every chapter. Novels with more than five chapters list their **Latest chapters** first. Add chapters, and arrange them with **Organize chapters & volumes**. **Characters**, **Relationships** and **World** have tabs of their own (see below), the private **Notes** tab holds your notes for the novel and an outline of chapter summaries, and **Progress** tracks your writing goals. **Publish…** publishes several chapters at once. The **⋯** menu offers **Import chapters**, **Export**, **Deleted chapters** and **History & storage**. In each browser, the page remembers the last chapter you opened and offers **Continue reading**.
- **Chapter page:** the novel's contents stay beside the text and fit the window; in novels with more than 40 chapters only the current volume starts expanded. Read the working manuscript, choose **Edit chapter** to write in place, and save with **Save draft** or **⌘S / Ctrl+S**. **Preview** renders unsaved Markdown in the same reading surface. You can also inspect the published version here. **Notes** opens the chapter's summary and notes above the text, and **Version history** in the **⋯** menu lists every saved version. While editing, the toolbar shows the words you have written today, **Focus** hides everything but the text, and **Autosave** below the editor keeps a copy of unsaved text on disk.

The local build includes both drafts and published work in this navigation. Static exports use the same visual design and omit editing controls and unpublished content. The old `/studio/` URL redirects to the library.

Save before leaving a chapter. Unsaved text is kept as a browser recovery copy when browser storage is available; after reopening the chapter, choose **Restore text**. Disk saves are explicit, not automatic.

**Publish chapter** captures the saved text and title as a separate snapshot and makes the novel eligible for static export. Later edits remain drafts until you publish another saved revision. When a published chapter's saved title or text differs from its snapshot, the chapter toolbar shows **Unpublished changes** with a switch between the working draft and the published version, and the novel's contents and the chapter list beside the text mark it **Edited**. Otherwise the toolbar shows **Same as published** and **Publish revision** is unavailable. Unsaved typing is not compared until you save it. **Unpublish**, in the chapter toolbar’s **⋯** menu, excludes a chapter from future exports; it stays available locally and is not removed from an already deployed site. Rebuild and replace that site's files to update it.

For a production local CMS:

```sh
npm run build:cms
npm run start:cms
```

The CMS binds to this computer (`127.0.0.1`). Write requests require a matching local Origin and JSON content type. It is designed for a single trusted local user; do not expose it through a public proxy.

## Version history

Every save keeps the previous text, so nothing you save is lost. Choose **Version history** in a chapter's **⋯** menu to see each saved version with its time, title and word count; the version readers currently see is marked **Published**. Select a version to compare it with the current draft: removed text is struck through in red, added text is green, and long unchanged stretches fold away. **Full text** shows the version as readers would see it. **Restore into editor** puts that version's title and text in the editor as unsaved changes. Save to keep it (the draft it replaces stays in the history), or close the editor to leave things as they were.

Saves of the same chapter less than 15 minutes apart share one history entry, so a long writing session doesn't fill the history with every intermediate draft. The text from before that run of saves is always kept, and so is every published text.

**Deleted chapters**, in the novel's **⋯** menu, lists chapters that history can still bring back. **Restore** returns a chapter as a draft, in its old volume and position when they still exist; publish it again to put it back in exports.

### Cleaning up history

History grows with every save: each entry records the whole chapter list as well as the changed text, so large novels grow fastest. **History & storage**, in the novel's **⋯** menu, shows how much space the history uses and what a cleanup would free. A cleanup keeps:

- every version from the last 7 days;
- the last version of each day for 3 months;
- the last version of each month before that;
- the current drafts, every published text, and everything needed to restore deleted chapters.

It then deletes snapshots in `revisions/` that nothing refers to any more. Removed versions can't be brought back. Cleanup never runs on its own, and it never changes your manuscript: open editors can keep saving. If a history file can't be read, cleanup leaves every snapshot in place.

## Notes and outline

Notes are private to the writing workspace and never exported. Each chapter has a **Summary** and **Notes**: choose **Notes** in the chapter toolbar to open them above the text while you read or write. The panel stays open or closed across chapters in this browser, and the **Notes** button shows a dot when a chapter has notes. Save notes with **Save notes**, or **⌘S / Ctrl+S** while typing in them; they are saved separately from the chapter, so saving one never conflicts with the other.

The novel page's **Notes** tab holds notes for the whole novel and an **Outline**: every chapter's summary in reading order, grouped by volume. Select a chapter there to open it with its notes.

Notes are stored in `notes.json` in the novel's folder. Edits made in another tab or editor are not overwritten: a stale save is refused. Notes have no version history.

## Find and replace

**Find and replace**, beside the novel's contents, searches chapter titles and saved drafts. Matches update as you type, with their surrounding text; **Match case** and **Whole words** narrow the search. Untick chapters to leave them alone, then choose **Replace in N chapters** and confirm.

Replacing changes saved drafts and titles only, in one step. Published chapters keep their published text and show **Edited** until you publish them again, and each chapter's version history keeps the text from before the replacement. The search reads saved text, not unsaved typing in an open editor; save first. Markdown is searched as written, so a phrase broken up by formatting, such as `**Mara** Vale`, won't match `Mara Vale`.

## Publishing several chapters

**Publish…**, beside the novel's contents, lists every chapter waiting to be published: drafts, and published chapters with saved changes. They are grouped by volume, and every one starts ticked; tick or untick a whole volume with its checkbox, then choose **Publish N chapters**. This publishes each chapter's saved draft in one step, exactly as **Publish chapter** would, and new chapters share one publication time. Readers see them after you rebuild the site.

## Writing goals

The novel's **Progress** tab shows the words you have written today, the novel's length so far, and the last 30 days as a chart. Set a **Daily goal** and a **Target length** there; today's count turns green once you reach the goal, and consecutive days that meet it make a streak (any writing counts when there is no daily goal). The chapter toolbar shows today's count while you edit.

Words are counted when you save a chapter: the difference between the new and the previous text, so deleting words counts against the day. Days follow this computer's calendar. Importing chapters and **Find and replace** aren't counted as writing. Goals and daily counts are kept in `progress.json` in the novel's folder, apart from the manuscript and its history, and are never exported.

## Focus mode and autosave

While editing a chapter, **Focus** hides the header, the contents and the notes and centres the text; the toolbar fades until you point at it, with the word counts, **Save draft** and **Exit focus**. Press **Esc** to leave.

**Autosave**, a checkbox below the editor, is off until you turn it on; the choice is remembered in this browser. While it is on, unsaved text is copied to disk a few seconds after you stop typing, in `.autosave/chapter-N.json` inside the novel's folder. It never changes the draft or its history: **Save draft** still decides what the chapter is. Saving the chapter removes the copy, and so does closing the editor to discard your changes. If you leave without saving, the chapter offers the autosaved copy next time you open it, in any browser; **Restore it** puts the text back in the editor, and **Dismiss** deletes the copy. The browser's own recovery copy keeps working as before.

## Import chapters

**Import chapters**, in the novel's **⋯** menu, reads a `.txt`, `.md` or `.docx` file in the browser and shows the volumes and chapters found in it before anything is saved. Folio splits the text at whichever finds more chapters:

- lines that read like headings, such as `第一章 灯塔`, `第十二回`, `序章`, `Chapter 3`, `Prologue`; `第一卷` and `Part One` start volumes;
- the file's own headings: Markdown `#` headings, or Word's heading styles. When two levels are used and the upper one is rarer, the upper level becomes volumes.

Text between a volume heading and its first chapter becomes the volume's description, and text before the first heading becomes a chapter named after the file. Plain text becomes one paragraph per line, with Chinese full-width indents removed; characters that Markdown would treat as formatting are escaped. Tick **The text is Markdown** to keep Markdown as written (on by default for `.md` files). Text files may be UTF-8 or GB18030/GBK. From Word documents, bold and italic text are kept; images, footnotes and comments are not.

**Import N chapters** adds them as drafts after the last chapter, in one change, creating any volumes the file names. Publish them when they are ready.

## Export

**Export**, in the novel's **⋯** menu, makes a file from either the **Working drafts** (every chapter, as saved) or **Published chapters only** (what readers see):

- **EPUB e-book** for e-readers and reading apps: a title page, a page for each volume, one file per chapter and a table of contents. Math becomes MathML, and images from `public/images/` are included; images from the web are replaced by their description.
- **Word document** (`.docx`) for revising, editors and submissions: a title page, then each volume and chapter on a new page with Word's heading styles, so Word's navigation pane lists them. Formatting, lists, quotes and tables are kept; math is written as its TeX source, and images as their description.
- **PDF**: opens the whole novel as one page laid out for printing. Choose **Print or save as PDF**, then **Save as PDF** in the print dialog.

Exports are made on this computer and saved where your browser saves downloads; nothing is uploaded. A Word document exported by Folio can be imported again.

## Appearance

The **Aa** button in the header sets the theme (follow the system, light, or dark), the reading text size, the **Font** (serif or sans-serif), the **Line spacing** (compact, normal, or loose), and the **Page width** (narrow, medium, or wide). The text and the chapter editor both follow them. They are available in both the writing workspace and static exports. These choices are stored in the browser, not in your content folder, so each reader and each device keeps its own, and they apply before the page first appears.

## Reading

These work in both the writing workspace and the exported site, and are stored in the reader's browser only:

- **Your place:** each chapter remembers where you stopped reading. Opening it again returns you there, with **Start from the beginning** offered for a few seconds. Places are kept by paragraph, so they survive changes to the text size, font or page width.
- **Bookmarks:** the small dock at the bottom right of a chapter bookmarks the paragraph at the top of the screen; choose the button again to remove it. The list button beside it shows the novel's bookmarks with a short excerpt, and the novel page lists them above its contents. Following one opens the chapter at that paragraph.
- **Search the text:** the search box above a novel's contents finds chapter titles as before, and now also searches the chapters' text, listing each chapter with its matches in context. Choosing a match opens the chapter at that passage and highlights it. In the writing workspace it searches the saved drafts; on the exported site, the published text, loaded the first time someone searches.

On the exported site:

- **Offline reading:** pages a reader opens are kept for reading without a connection. **Save for offline reading** on a novel's page saves every chapter at once; **Update** refreshes the copy after the site changes and **Remove** deletes it. Pages always come from the network first, so readers see the latest published text whenever they're online. Browsers allow this only on HTTPS sites (or on this computer).
- **Install as an app:** the site has a web app manifest, so browsers can add it to the home screen or dock.
- **Link previews:** shared links show the page's title and the start of its description or chapter text in chats and social networks.

## Build the static reader

```sh
npm run build:static
npm run preview:static
```

The export is in `out/`; preview it at http://127.0.0.1:4173. Only published novels and published chapter snapshots are exported. The writing workspace, write API, working draft text, history, and content-folder files are excluded. Chapter URLs work directly on ordinary static hosts because the export uses directory-style URLs.

Deploy only `out/`, never your content folder. Rebuild after publishing or changing order. Replace the previous deployment rather than adding files over it, so unpublished pages do not remain online.

### Publication dates and feeds

Publishing a chapter records when it was first published; publishing a revision keeps that date. The dates appear as each novel's **Updated** date and **Latest chapters**, and they give readers feeds to follow:

- `out/feed.xml`: the 50 most recently published chapters across the library;
- `out/novels/<id>/feed.xml`: the 50 most recent chapters of one novel.

Both are Atom feeds with a short excerpt of each chapter. The library footer and each novel page link to them. Feed readers need full addresses, so set the address the site will be served from when you build:

```sh
FOLIO_SITE_URL=https://stories.example.com npm run build:static
```

Without `FOLIO_SITE_URL`, feed links are relative to the site, which some feed readers can't follow. The same address completes link previews (their page address and image), `out/sitemap.xml` (every published page, for search engines) and the `Sitemap:` line in `out/robots.txt`; without it, previews show only titles and descriptions and the sitemap is empty.

The export also contains `sw.js` (the offline reading service worker), `manifest.webmanifest`, and `novels/<id>/search.json`, the published text that the search box loads. Chapters published before Folio recorded dates have none, and publishing a revision doesn't add one, so they stay out of feeds instead of appearing as new. To date one now, unpublish it and publish it again.

`npm run dev` aliases `dev:cms`, `npm run build` aliases `build:static`, and `npm start` aliases `start:cms`. The build mode is controlled by `FOLIO_MODE=cms|static`; the scripts set it for you. Development, CMS production, and static builds use separate Next.js output directories.

## Edit files directly

Your working manuscript uses predictable paths:

```text
data/
├── settings.json
├── locales/
└── novels/
    └── my-novel-abc12345/
        ├── index.json
        ├── chapter-1.md       # working draft; edit in any text editor
        ├── chapter-2.md
        ├── notes.json         # private notes and chapter summaries; never exported
        ├── progress.json      # writing goals and words written per day; never exported
        ├── .autosave/         # unsaved editor text, when Autosave is on; never exported
        ├── revisions/         # immutable published/backup Markdown snapshots
        │   └── <content-hash>.md
        └── history/           # previous indexes referring to saved snapshots
            └── <timestamp>-<id>.json
```

Open `chapter-N.md` in any text editor. Edit titles and reading order in `index.json`. The `number` is a stable chapter identity used in filenames and URLs; reading order comes from `contents` when present, otherwise the `chapters` array. Don't renumber chapters when reordering them.

In the chapter editor, **Reload from disk** loads your external edits. If a file changes after the CMS loads it, a stale save is rejected so it cannot silently overwrite the external version. Copy your unsaved editor text before reloading to resolve a conflict.

A new novel's index looks like this (IDs must use letters, numbers, hyphens or underscores):

```json
{
  "id": "my-novel",
  "title": "My Novel",
  "author": "Your Name",
  "genre": "Fantasy",
  "description": "",
  "date": "2026-09-06",
  "status": "ongoing",
  "publication": "draft",
  "chapters": [
    {
      "number": 1,
      "title": "The Beginning",
      "contentFile": "chapter-1.md",
      "published": null
    }
  ]
}
```

For fully manual publication, set `publication` to `published` and set a chapter's `published` value to `{"title":"The Beginning","contentFile":"chapter-1.md"}`. An optional `"date"` holds the first publication time in ISO 8601, such as `"2026-09-06T20:15:00+08:00"`; the CMS sets it when you publish. This uses that working file at build time. To freeze a manually published revision, copy the Markdown into `revisions/` under a hexadecimal filename, such as `abcdef.md`, and reference `revisions/abcdef.md` instead. The CMS creates content-hash snapshots automatically. Leave those snapshots unchanged to preserve publication and history. Each history file is the index from just before one change; its `change` field notes which change replaced it. A history cleanup deletes snapshots that neither `index.json` nor any remaining history file refers to, so reference a snapshot you add by hand from `index.json` before cleaning up.

Existing Folio indexes without publication fields retain their original behavior: novels and chapters are published, using their `chapter-N.md` files. Opening them does not rewrite them. The first local save of a published chapter freezes its prior published text before changing the working draft.

Use a different content folder with an absolute path:

```sh
FOLIO_DATA_DIR=/absolute/path/to/my-library npm run dev:cms
FOLIO_DATA_DIR=/absolute/path/to/my-library npm run build:static
FOLIO_DATA_DIR=/absolute/path/to/my-library npm run start:cms
```

Set the same folder for every command that should use that library. `FOLIO_DATA_DIR` contains `novels/`; UI settings and translations currently remain in the application's `data/settings.json` and `data/locales/`. Browser recovery copies belong to this browser and origin; disk files are the authoritative manuscript.

## Volumes and chapter order

On a novel’s info page, choose **Organize chapters & volumes**. Create a volume around a standalone chapter, move other chapters into it using their location menus, and use the arrows to reorder chapters or entire volumes. Edit volume titles and descriptions there, then **Save changes**. **Ungroup volume** keeps its chapters in the same position. In **New chapter**, choose a standalone chapter, an existing volume, or a new volume containing that first chapter.

A novel can mix standalone chapters and volumes. Volumes contain chapters only and must have at least one; moving or deleting their last chapter removes the empty volume, with a warning before proceeding. Chapter numbers run continuously across the whole reading order, and previous/next navigation crosses volume boundaries. Stable chapter IDs, filenames, and links do not change when you move them.

**Existing novels need no migration.** Flat indexes load as before, without being rewritten. Organizing them adds an optional `contents` array beside the existing `chapters` metadata; the previous index is backed up in `history/`. A plain-text example for `c1, v1(c2,c3,c4), c5, c6, v2(c7)` is:

```json
"contents": [
  { "type": "chapter", "number": 1 },
  {
    "type": "volume", "id": "v1", "title": "Part One", "description": "",
    "chapters": [
      { "type": "chapter", "number": 2 },
      { "type": "chapter", "number": 3 },
      { "type": "chapter", "number": 4 }
    ]
  },
  { "type": "chapter", "number": 5 },
  { "type": "chapter", "number": 6 },
  {
    "type": "volume", "id": "v2", "title": "Part Two", "description": "",
    "chapters": [{ "type": "chapter", "number": 7 }]
  }
]
```

Every chapter in `chapters` must appear exactly once in `contents`. Volume IDs must be unique and use letters, numbers, hyphens, or underscores. Titles are required (up to 200 characters); descriptions are optional plain text (up to 10,000 characters). Do not nest volumes. Edit the tree to reorder or regroup chapters; editing only the metadata array order has no effect when `contents` exists.

Static exports retain only published chapters, omit volumes with no published chapters, and number the remaining chapters continuously. Volume titles, descriptions, and organization are reader-facing metadata: changes appear on the next build without a separate publish step, like the novel synopsis. A volume containing published work is not a place for private notes.

## Tables

Reading pages, CMS previews, and static exports support standard [GitHub-flavored Markdown tables](https://github.com/remarkjs/remark-gfm):

```markdown
| Item | Packed by | Quantity |
| :--- | :---: | ---: |
| **Maps** | Mara | 3 |
| Compass | Ivo | 1 |
```

Colons set left (`:---`), center (`:---:`), or right (`---:`) alignment. Use a header and separator row with matching numbers of columns. Cells support inline formatting, links, code, and `$math$`; escape literal pipes with `\|`. Each row must stay on one line; merged cells and block content are not supported. Wide tables scroll horizontally, including with the keyboard when the table container is focused.

Table text contributes to chapter word counts; separators and formulas do not. See **Formatting Examples → Tables in a Chapter** for working examples. The GFM parser also enables strikethrough, task lists, autolinks, and footnotes.

## Math with KaTeX

Use `$E = mc^2$` for inline math. For a centered display equation, put `$$` on separate lines:

```markdown
$$
\frac{a}{b} + \sqrt{c} = \sum_{n=1}^{N} n
$$
```

Fenced blocks with the `math` language also render as display equations. Ordinary code spans and other code blocks stay literal. Escape dollar signs in prices (`\$5`) so they aren't interpreted as math delimiters. KaTeX supports a subset of LaTeX, not full LaTeX documents; malformed expressions display their source in an error style instead of breaking the chapter.

Reading pages, draft previews, published snapshots, and static exports all use the same renderer. Styles and fonts are bundled locally, so formulas work offline. Wide display equations scroll horizontally. Raw HTML remains disabled, and math commands that load remote resources or inject HTML are not trusted.

See **Formatting Examples → Math in a Chapter** in the bundled library for working examples. The renderer uses the [remark math plugins](https://github.com/remarkjs/remark-math) with [KaTeX](https://katex.org/docs/supported.html). The npm `katex` override keeps the renderer, math parser, and local stylesheet on the same current release instead of the plugins' older transitive version range.

## Chapter word counts

Each chapter shows its count in the novel's chapter list and on its reading page. The editor updates the count as you type. Counts come from the chapter body, excluding the separate title, Markdown formatting, image labels, raw HTML, and link destinations. Text in Markdown headings and code blocks is included. Each Han character counts as one; other letter/number groups count as words, with internal apostrophes and hyphens kept together.

Math formulas (including `math` code blocks) are excluded from word counts. The local CMS counts working drafts. Switching to the published version shows that snapshot's count, and static exports count only published text. Counts are calculated automatically; no extra fields or migration are needed in your content files.

## Delete chapters and novels

In the local CMS:

- **Chapter:** point at it in the novel's contents and click its trash button, or use **Delete chapter** in the chapter toolbar’s **⋯** menu (the only way on touch screens). Save or discard unsaved text and resolve browser recovery drafts first when deleting from the chapter page.
- **Novel:** open its info page and choose **Delete novel** in the **⋯** menu beside **Edit details**.

Both actions show a confirmation dialog naming the item. Deletions reject stale revisions, disappear from the CMS, and are excluded from the next static build. Deleting the last published chapter makes the novel a draft again. Previously deployed sites only change after you rebuild and redeploy.

Deletion retains plain-text files for manual recovery:

- A chapter is removed from `index.json`. Its saved Markdown stays in the novel folder, and the previous chapter entry and immutable snapshots remain in `history/`. To restore it, stop the CMS, copy that chapter entry from a history index into the current `chapters` array at the desired position, also add its `{ "type": "chapter", "number": N }` reference to the desired position in `contents` if that array exists, and set `publication` to `published` if you are restoring a published chapter to a draft novel. Snapshot references restore the version captured at deletion; switch `contentFile` to `chapter-N.md` if you want to use the retained working file. Chapter IDs are not reused while their retained files exist.
- A novel's entire folder moves to `<content-folder>/.trash/novels/<original-id>--<unique-id>/`. **Trash**, at the bottom of the library's genre list, restores it to the library under its original ID, unless another novel now uses that ID. To restore it by hand instead, stop the CMS and move that folder back to `novels/<original-id>/`, using the `id` in its `index.json`. Do not overwrite an existing folder. If a crash left `.write-lock` in the archived folder, remove that empty lock only after confirming the CMS is stopped. Restart the CMS after recovery.

Deleted chapters can be restored from **Deleted chapters** in the novel's **⋯** menu (see [Version history](#version-history)). In the **Trash**, **Delete permanently** erases one novel, including its chapters, history and notes, and **Empty trash** erases all of them; both ask first and can't be undone. Retained files and trash are never included in static exports.

## Development and testing data

Use the bundled repository library for manual checks, explicitly overriding any private library configured in `.env.local` or your shell:

```sh
FOLIO_DATA_DIR="$PWD/data" npm run dev:cms
FOLIO_DATA_DIR="$PWD/data" npm run build:cms
FOLIO_DATA_DIR="$PWD/data" npm run start:cms
FOLIO_DATA_DIR="$PWD/data" npm run build:static
```

Automated tests use disposable fixtures; the integration test's final build explicitly restores the bundled repository library. Agent development instructions are in `AGENTS.md`. Your normal commands can continue using your private `.env.local` configuration.

## Characters and relationships

The novel page has **Characters** and **Relationships** tabs beside **Contents**. Static exports show them only when the novel has characters or relationships.

**Characters** are grouped by category, in the order you choose, with uncategorized characters last. In the local CMS, **Add character** creates a profile; type in its **Category** field to pick a category or create a new one. **Edit categories** renames, reorders, adds, and removes categories; removing a category keeps its characters, without a category. The arrow buttons on a card move it within its category, and its edit dialog can remove it.

**Relationships** draws a map of who is connected to whom, with the full list beside it. Each relationship links two characters with a short label and reads as a sentence, such as “Mara is Ivo’s mentor”. Mark it **Mutual** when it is the same both ways, such as friends or siblings. Select a person to highlight their links; drag people to tidy the drawing (positions are not saved). People without relationships wait in a lane at the edge of the map. Removing a character also removes its relationships.

Profiles are optional plain-text metadata in the novel's `index.json`, for example:

```json
"characters": [
  {
    "id": "mara",
    "name": "Mara Vale",
    "role": "Cartographer",
    "category": "Expedition",
    "introduction": "A mapmaker searching for a city that disappeared from every atlas."
  },
  {
    "id": "ivo",
    "name": "Ivo Reed",
    "role": "Traveling companion",
    "category": "Expedition",
    "introduction": "A former courier who remembers every road he has traveled."
  },
  { "id": "sable", "name": "Sable", "role": "Rival mapmaker" }
],
"characterCategories": ["Expedition", "Rivals"],
"characterRelations": [
  { "from": "mara", "to": "ivo", "label": "mentor" },
  { "from": "ivo", "to": "sable", "label": "rivals", "mutual": true }
]
```

Only `name` is required; `role`, `introduction`, and `category` can be omitted or left empty. Introductions are plain text, with line breaks preserved. Array order controls display order within each category.

- `id` identifies a character in relationships: letters, numbers, hyphens, or underscores, unique within the novel. The CMS assigns one. A hand-written profile without an `id` gets `character-1`, `character-2`, … by position, so give characters explicit IDs before writing relationships by hand.
- `characterCategories` sets the order of categories and may list empty ones. A category used by a character but missing from the list is added to its end.
- A relationship reads “`from` is `to`’s `label`”, or “`from` and `to`: `label`” when `mutual` is `true`. Both characters must exist and be different.

**Other names**, in a character's edit dialog, lists names the text also uses for them, such as nicknames, separated by commas. In the writing workspace, each character card shows how many chapters mention the character by any of these names, with links to the first and latest. Names are matched in saved drafts and titles; longer names win where they overlap (林舟 is not also counted as 舟), and Latin names match whole words only. Other names stay in the writing workspace: they are saved as `aliases` in `index.json` but never exported.

### World

The **World** tab lists the places, factions, items and other parts of the story's world, grouped by kind. **Add entry** takes a name, a kind, a description and other names; entry cards show where they are mentioned, like characters. Like characters, entries are for readers: a published novel's static export shows the tab when it has entries. They are stored in `index.json`:

```json
"world": [
  { "id": "fog-harbour", "name": "Fog Harbour", "kind": "place", "description": "A port that disappears every autumn.", "aliases": ["the Harbour"] }
]
```

`kind` is `place`, `faction`, `item` or `other`. A hand-written entry without an `id` gets `entry-1`, `entry-2`, … by position. The limits are 300 entries, 200 characters per name, 10,000 per description and 20 other names of up to 100 characters.

Existing indexes without these fields continue to work. The limits are 100 profiles, 200 characters per name or role, 10,000 characters per introduction, 50 categories of up to 100 characters, and 500 relationships with labels of up to 60 characters.

Like the synopsis, character profiles, categories, and relationships are reader-facing metadata, not private planning notes. They stay out of exports while the novel is a draft; the current ones of a published novel appear on its next static export without a separate publication step. Saves use the same conflict detection and metadata history as other novel details.

## Keep manuscripts out of the template repository

Keep this checkout for Folio's application code and bundled examples, and keep your personal library in a separate folder outside the repository. A second clone is unnecessary for this: the application already supports an external content directory.

For example, create a folder at `/Users/your-name/Documents/FolioLibrary`. Then create `.env.local` alongside `package.json`:

```dotenv
FOLIO_DATA_DIR=/Users/your-name/Documents/FolioLibrary
```

Use your real absolute path, without `~`. Next.js loads this file for the normal development, build, and start commands. `.env.local` is already ignored by this repository. Restart the server after changing it. Creating your first novel creates the library's `novels/` subfolder automatically; the bundled examples are not copied into it.

Your folders would look like:

```text
programs/folio/             # application/template Git repository
    .env.local             # ignored, points to your library
    data/novels/            # bundled examples only
Documents/FolioLibrary/    # your private manuscripts and history
    novels/
    genres.json
```

A push of the application repository cannot include files outside its working tree. If you want Git history or off-device backup for your manuscripts, make the library folder its own private repository, independently of the template. Keep an additional backup as appropriate. Do not write personal manuscripts into the tracked demo files: adding an ignore rule would not stop Git tracking files already in the repository.

## Images

Markdown images are supported in chapter reading and editing previews:

```markdown
![A description of the image](/images/folio-logo.svg)
```

This working example uses `public/images/folio-logo.svg`, Folio's Folded F icon drawn in SVG. Open **Formatting Examples → Images in a Chapter** in the bundled library to see it rendered. The example works offline and is included in static exports.

For another local image, place the file under `public/images/` and use `/images/your-file.png` in Markdown. Do not include `public` in the URL. HTTPS image URLs also work, but need network access. Use meaningful alternative text between the square brackets.

There is no upload/paste-image interface yet. Images inside an external `FOLIO_DATA_DIR` are **not** currently served automatically. Also, the entire application `public/` folder is exported, independently of chapter publication state. Keep private manuscript artwork outside `public/` until you intend to distribute it; a content-directory media pipeline with publication filtering is still future work.

## Saving and recovery

Before committing a change, Folio stores the previous index in `history/` and snapshots its referenced Markdown in `revisions/`. A durable `.pending.json` journal records the new index and draft contents. Files are written through temporary files, flushed, and renamed. On the next read, an interrupted journal is replayed if no writer lock remains.

If the process was forcibly stopped during a save:

1. Stop all Folio processes using that content folder and back up the novel directory.
2. Remove the empty `.write-lock` directory inside that novel **only after confirming no writer is running**.
3. Restart Folio and open the novel. A remaining `.pending.json` is replayed automatically; do not delete that journal.

To restore an older revision, stop Folio, back up the novel, and copy the desired history JSON over `index.json`. Its references point to retained Markdown snapshots. You can copy a chosen working snapshot back to `chapter-N.md` and update `contentFile` accordingly; subsequent CMS saves also restore that canonical working filename. To bring back one chapter's text, use **Version history** instead (see [Version history](#version-history)).

Back up the entire content directory. History is kept until you clean it up from **History & storage**; nothing is removed automatically. External text editors do not participate in Folio's filesystem lock; avoid editing the same file at the exact instant the CMS is saving it.

## Validation

```sh
npm test
npm run test:integration
```

Unit tests cover saving, reopening, publication snapshots and dates, external edit conflicts, version history, restoring chapters and novels, history cleanup, notes, find and replace, text comparison, batch publishing, world entries and mentions, writing goals, autosave, importing text and Word files, EPUB and Word export, search text, link previews, the service worker, interrupted transaction recovery, path checks, legacy compatibility, and Markdown sanitization. Integration tests use a temporary library, build and run the production CMS, exercise the complete two-chapter workflow, then build a static export and scan all exported bytes for private content and CMS code. They check direct chapter URLs and absent CMS/draft routes, then rebuild `out/` using the repository’s demo library. Your manuscripts are not modified by these tests.

Static routes use `*.public.tsx`, and generated files (feeds, search text, sitemap, service worker) `*.public.ts`. The CMS route tree uses `*.cms.tsx` / `*.cms.ts`, including the editing controls composed into the shared library, novel, and chapter views; `pageExtensions` selects exactly one tree at build time. Shared components and the content service remain ordinary TypeScript files.


## Genres

Genres remain plain text. `genres.json` in your chosen content directory maps stable genre keys to display names, for example:

```json
{
  "Fantasy": "Speculative fiction",
  "Mystery": "Mystery"
}
```

Novel indexes use `genreKey` for membership. Legacy indexes without it use their existing `genre` value as the key. Renaming a genre updates this one catalog rather than rewriting every manuscript. Change `genreKey` to move a novel into another category when editing JSON directly. The `genre` field records the display name at its last save; the catalog takes precedence when reading it. New genres may exist without novels and appear only in the local library until published novels use them.

Genre saves use a separate `.genres-lock` and retain prior catalogs in `genre-history/`. If a process stops while holding this empty lock, stop all Folio processes before removing it. The catalog itself is replaced atomically. Your Markdown files are unchanged by genre operations.
