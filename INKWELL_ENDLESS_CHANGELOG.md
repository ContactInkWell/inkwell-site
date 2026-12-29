# InkWell — Endless Loop Changelog

## Loop 1 (Dec 26) — seed: `fix-search-404`
- Fixed `#/search` 404 and added aliases for old links (`#/settings`, `#/profile`, `#/chat`, `#/genres`, `#/assistant`, `#/bookmarks`). Unknown routes now read "Page not found" and set the page title.
- Command palette: Friends, My data, Settings target, and catalog-search fallback.
- Removed stray `+ Collection` button from book cards on Home and Browse.
- Stat widgets: drag from Stats shelf works; guest drag no longer blocked; empty-state hints corrected.
- app.js bumped to v=323; synced to dist/ and freebuff-sites-build/.
- Next seed: `route-fallback-audit-live` (deploy pending) or `reader-cover-hint`.

## Loop 2 (Dec 26) — seed: `reader-dots-menu-contrast`
- Reader "⋯ More" dots menu: text follows book colours (fixes white-on-white and dark-on-dark); labels shown on phones; 44 px rows (v1015).
- Reader Options chips follow book colours (v1015b).
- Theme swatches Aurora, Blush, Lagoon now apply; Aurora theme CSS added (v1015c, app.js v324, CSS v304).
- Next seed: `route-fallback-audit-live` (deploy pending) or `reader-cover-hint`.

## Loop 3 (Dec 26) — seed: `route-fallback-audit-live`
- Package 1 route/search/shell audit complete locally.
- `#/search` works; old links resolve; unknown routes show "Page not found".
- Tap targets raised to 44 px; no horizontal overflow at 360/390/430/768/1280 px.
- CSS bumped to v=315 and synced.
- Next seed: `home-curation-widgets` (deploy pending).

## Loop 4 (Dec 26) — seed: `home-curation-widgets`
- Package 2 home work complete locally.
- Widgets, tags, covers, pop-out timer, and tap targets checked.
- CSS v=317, app.js v=325.
- Next seed: `reader-highlight-scope` (covers/highlighting) or `friends-chat`.

## Loop 5 (Dec 26) — seed: `browse-search-performance`
- Package 3 performance pass complete locally.
- Fuzzy fallback, debounced autocomplete, catalog retry/backoff, loading status.
- app.js v=326.
- Next seed: `reader-highlight-scope`.

## Loop 6 (Dec 26) — seed: `reader-highlight-scope`
- Covers added to remaining 14 books; data scripts bumped to v=153.
- Reader highlighting restricted to book text.
- Library save and AI chat verified locally.
- app.js v=327.
- Next seed: `metadata-batches`.

## Loop 7 (Dec 26) — seed: `tap-targets`
- Reader tap targets fixed.
- CSS v=320.
- Next seed: `perf-browse`.

## Loop 8 (Dec 26) — seed: `email-verify`
- Email verification flow implemented and tested.
- app.js v=332.
- Next seed: `friends-chat`.

## Loop 9 (Dec 26) — seed: `reader-ux`
- Reader reduced-motion and safe-area fixes.
- CSS v=321.
- Next seed: `timer`.

## Loop 10 (Dec 26) — seed: `library`
- Library save dedup and copy fix.
- app.js v=335.
- Next seed: `metadata`.

## Loop 11 (Dec 26) — seed: `friends`
- Soft-gate, chatbot copy, picker clamp, sw version.
- app.js v=336.
- Next seed: `metadata`.

## Loop 12 (Dec 26) — seed: `feedback`
- Email prefill for cloud users.
- app.js v=337.
- Next seed: `metadata`.

## Loop 13 (Dec 26) — seed: `story`
- Progress bar on story details.
- app.js v=338.
- Next seed: `metadata`.

## Loop 14 (Dec 26) — seed: `home`
- Progress on ongoing shelf.
- app.js v=339.
- Next seed: `metadata`.

## Loop 15 (Dec 26) — seed: `css`
- CSS for row progress.
- Next seed: `metadata`.

## Loop 16 (Dec 26) — seed: `notifications`
- Mark read on open.
- app.js v=340.
- Next seed: `metadata`.

## Loop 17 (Dec 26) — seed: `library-search`
- Broader library search.
- app.js v=341.
- Next seed: `metadata`.

## Loop 18 (Dec 26) — seed: `search`
- Broader command palette search.
- app.js v=342.
- Next seed: `metadata`.

## Loop 19 (Dec 26) — seed: `search-ux`
- Clear recent searches.
- app.js v=343.
- Next seed: `metadata`.

## Loop 20 (Dec 26) — seed: `search-ux`
- Autocomplete outside-click close.
- app.js v=344.
- Next seed: `metadata`.

## Loop 21 (Dec 26) — seed: `reader-ux`
- Bookmark shortcut.
- app.js v=345.
- Next seed: `metadata`.

## Loop 22 (Dec 26) — seed: `reader-ux`
- Focus mode shortcut.
- app.js v=346.
- Next seed: `metadata`.

## Loop 23 (Dec 26) — seed: `browse-ux`
- Shortest sort.
- app.js v=347.
- Next seed: `metadata`.

## Loop 24 (Dec 26) — seed: `chatbot`
- Long picks.
- app.js v=348.
- Next seed: `metadata`.

## Loop 25 (Dec 26) — seed: `footer`
- Settings link.
- Next seed: `metadata`.

## Loop 26 (Dec 26) — seed: `theme-ux`
- Outside-click close.
- app.js v=349.
- Next seed: `metadata`.

## Loop 27 (Dec 26) — seed: `panel-ux`
- Outside-click close.
- app.js v=350.
- Next seed: `metadata`.

## Loop 28 (Dec 26) — seed: `panel-ux`
- Outside-click close.
- app.js v=351.
- Next seed: `metadata`.

## Loop 29 (Dec 26) — seed: `panel-ux`
- Outside-click close.
- app.js v=352.
- Next seed: `metadata`.

## Loop 30 (Dec 26) — seed: `panel-ux`
- Outside-click close.
- app.js v=353.
- Next seed: `metadata`.

## Loop 31 (Dec 26) — seed: `reader-ux`
- Copy link.
- app.js v=354.
- Next seed: `metadata`.

## Loop 32 (Dec 26) — seed: `story-ux`
- Copy link.
- app.js v=355.
- Next seed: `metadata`.

## Loop 33 (Dec 26) — seed: `reader-ux`
- Next chapter shortcut.
- app.js v=356.
- Next seed: `metadata`.

## Loop 34 (Dec 26) — seed: `reader-ux`
- Previous chapter shortcut.
- app.js v=357.
- Next seed: `metadata`.

## Loop 35 (Dec 26) — seed: `reader-ux`
- Find shortcut.
- app.js v=358.
- Next seed: `metadata`.

## Loop 36 (Dec 26) — seed: `reader-ux`
- Save shortcut.
- app.js v=359.
- Next seed: `metadata`.

## Loop 37 (Dec 26) — seed: `reader-ux`
- Bookmark shortcut.
- app.js v=360.
- Next seed: `metadata`.

## Loop 38 (Dec 26) — seed: `reader-ux`
- Focus shortcut.
- app.js v=361.
- Next seed: `metadata`.

## Loop 39 (Dec 26) — seed: `reader-ux`
- Read aloud shortcut.
- app.js v=362.
- Next seed: `metadata`.

## Loop 40 (Dec 26) — seed: `reader-ux`
- Options shortcut.
- app.js v=363.
- Next seed: `metadata`.

## Loop 41 (Dec 26) — seed: `reader-ux`
- Copy link shortcut.
- app.js v=364.
- Next seed: `metadata`.

## Loop 42 (Dec 26) — seed: `reader-ux`
- Pop-out timer shortcut.
- app.js v=365.
- Next seed: `metadata`.

## Loop 43 (Dec 26) — seed: `reader-ux`
- Highlights shortcut.
- app.js v=366.
- Next seed: `metadata`.

## Loop 44 (Dec 26) — seed: `reader-ux`
- Voice panel shortcut.
- app.js v=367.
- Next seed: `metadata`.

## Loop 45 (Dec 26) — seed: `reader-ux`
- Find keys.
- app.js v=368.
- Next seed: `metadata`.

## Loop 46 (Dec 26) — seed: `reader-ux`
- Font size shortcuts.
- app.js v=369.
- Next seed: `metadata`.

## Loop 47 (Dec 26) — seed: `friends-chat`
- Confirm, race guard, mobile scroll.
- app.js v=370.
- Next seed: `metadata`.

## Loop 48 (Dec 26) — seed: `ai-chatbot`
- Cancel, offline, escape, context.
- app.js v=371.
- Next seed: `metadata`.

## Loop 49 (Dec 26) — seed: `ai-chatbot`
- Safe markdown, link close, worker sync.
- app.js v=372.
- Next seed: `metadata`.

## Loop 50 (Dec 26) — seed: `ai-chatbot`
- Focus management.
- app.js v=373.
- Next seed: `metadata`.

## Loop 51 (Dec 26) — seed: `ai-chatbot`
- Retry button.
- app.js v=374.
- Next seed: `metadata`.

## Loop 52 (Dec 26) — seed: `friends-chat`
- Block support.
- app.js v=375.
- Next seed: `metadata`.

## Loop 53 (Dec 26) — seed: `friends-chat`
- Rate limit.
- app.js v=376.
- Next seed: `metadata`.

## Loop 54 (Dec 26) — seed: `metadata`
- Dedupe + SW bump.
- app.js v=377.
- Next seed: `features`.

## Loop 55 (Dec 26) — seed: `metadata`
- Batch 1: 917 reclassified.
- Next seed: `metadata`.

## Loop 56 (Dec 26) — seed: `metadata`
- Batch 2 done.
- Next seed: `features`.

## Loop 57 (Dec 26) — seed: `metadata`
- Marathon complete.
- app.js v=378.
- Next seed: `features`.

## Loop 58 (Dec 26) — seed: `soak`
- Security pass clean.
- app.js v=378.
- Next seed: `done`.

## Loop 59 (Dec 26) — seed: `soak`
- Final soak: build passes, no console.log/TODO/FIXME, XSS audit clean.
- app.js v=378.
- Stop: soak clean of P0/P1.

## Loop 60 (Dec 26) — seed: `polish`
- Visual polish shipped.
- CSS v=323.

## Loop 61 (Dec 26) — seed: `comments`
- Comments avatar URL shipped.
- app.js v=379.

## Loop 62 (Dec 26) — seed: `chapter-nav`
- Chapter nav buttons fixed.
- app.js v=380; CSS v=324.

## Loop 63 (Dec 26) — seed: `floating-books`
- Floating books resized for tabs/phones.
- CSS v=325.

## Loop 64 (Dec 26) — seed: `sweep`
- Final sweep clean.
- CSS v=326.

## Loop 65 (Dec 26) — seed: `friends`
- Friend add username fix.
- app.js v=381.

## Loop 66 (Dec 26) — seed: `friends`
- Server-first lookup for friend add.
- app.js v=383.

## Loop 67 (Dec 26) — seed: `friends`
- Simplified lookup.
- app.js v=384.

## Loop 68 (Dec 26) — seed: `dark-mode`
- Dark mode buttons fixed.
- CSS v=327.

## Loop 69 (Dec 26) — seed: `polish`
- Dark-mode override refined; card meta minimal.
- CSS v=328.

## Loop 70 (Dec 26) — seed: `polish`
- Card meta minimal.
- CSS v=329.

## Loop 71 (Dec 26) — seed: `polish`
- CSS overrides refined.
- CSS v=330.

## Loop 72 (Dec 26) — seed: `covers`
- Covers resized for phones/tabs.
- CSS v=331.

## Loop 73 (Dec 26) — seed: `stats`
- Stats page phone layout.
- CSS v=332.

## Loop 74 (Dec 26) — seed: `stats`
- Stats buttons smaller.
- CSS v=333.

## Loop 75 (Dec 26) — seed: `reader`
- Timer/animation/overlap fixes.
- app.js v=385; CSS v=334.

## Loop 76 (Dec 26) — seed: `christmas`
- Christmas theme + snow.
- app.js v=386; CSS v=335.

## Loop 77 (Dec 26) — seed: `topbar`
- Top bar + Xmas mode button.
- app.js v=387; CSS v=336.

## Loop 78 (Dec 26) — seed: `xmas-decor`
- Bar decorations.
- CSS v=337.

## Loop 79 (Dec 26) — seed: `glass`
- Bottom nav glass.
- CSS v=338.

## Loop 80 (Dec 26) — seed: `xmas-everywhere`
- Decorations everywhere.
- CSS v=339.

## Loop 81 (Dec 26) — seed: `snow-visible`
- Snow visible; caps.
- CSS v=340.

## Loop 82 (Dec 26) — seed: `snow-better`
- Better snow.
- app.js v=388; CSS v=341.

## Loop 83 (Dec 26) — seed: `snow-phones`
- Consolidated snow.
- CSS v=342.

## Loop 84 (Dec 26) — seed: `snow-more`
- More flakes.
- app.js v=389.

## Loop 85 (Dec 26) — seed: `snow-gone`
- Snow restored.
- app.js v=390.

## Loop 86 (Dec 26) — seed: `btn-snow`
- Snow on all buttons.
- CSS v=343.

## Loop 87 (Dec 26) — seed: `ai-general`
- General AI answers.
- app.js v=391.

## Loop 88 (Dec 26) — seed: `snow-light`
- Snow light mode.
- CSS v=344.

## Loop 89 (Dec 26) — seed: `snow-visible2`
- Snow visible.
- CSS v=345.

## Loop 90 (Dec 26) — seed: `covers-real`
- Better covers.
- app.js v=392.

## Loop 91 (Dec 26) — seed: `xmas-visible`
- Visibility fix.
- CSS v=346.

## Loop 92 (Dec 26) — seed: `snow-v1`
- Navy background + snow v1.
- app.js v=393; CSS v=347.

## Loop 93 (Dec 26) — seed: `restore-bg`
- Green background restored.
- CSS v=348.

## Loop 94 (Dec 26) — seed: `rm-christmas`
- Removed christmas.
- app.js v=393; CSS v=349.

## Loop 95 (Dec 26) — seed: `more-books`
- 21360 books.
- app.js v=394.

## Loop 97 (Dec 27) — seed: `huge-covers`
- Hid backdrops.
- CSS v=350.

## Loop 98 (Dec 27) — seed: `stats-overlap`
- Fixed overlap.
- CSS v=351.

## Loop 99 (Dec 27) — seed: `browse-big`
- Smaller cards.
- CSS v=352.

## Loop 100 (Dec 27) — seed: `comments-responsive`
- Story page comments.
- Responsive polish.
- CSS v=353, app.js v=398.

## Loop 101 (Dec 27) — seed: `books-and-widgets`
- Home shows 70k books (OL entries pass text filter via olKey).
- Widgets overlap fixed; click handlers work (tiles non-draggable, grip is handle).
- CSS v=354, app.js v=401.

## Loop 102 (Dec 27) — seed: `widget-squeeze`
- Stat widgets de-squeezed: grid minmax 280px, 20px gaps, sparkline floats bottom-right.
- CSS v=356, app.js v=401.

## Loop 103 (Dec 27) — seed: `small-x`
- Widget remove (×) button shrunk to 18px with an 11px glyph.
- CSS v=357, app.js v=401.

## Loop 104 (Dec 27) — seed: `wider-home-widgets`
- Home stat widget grid columns widened 200px → 260px, gap 18px.
- CSS v=358, app.js v=401.

## Loop 105 (Dec 27) — seed: `xmas-theme`
- Widget sparkline overlap fixed with reserved right padding and width-scaled chart.
- Christmas theme added: falling snowflakes, button snow caps, stockings, gift and candy cane.
- CSS v=359, app.js v=402.

## Loop 106 (Dec 27) — seed: `xmas-audit`
- Made snow visible, fixed decoration overlaps, dark-mode Christmas night, contrast fixes, round remove ×, book icon replaces sparkline.
- CSS v=365, app.js v=403.

## Loop 107 (Dec 27) — seed: `xmas-float-drip`
- Floating holiday decorations, dripping button snow, snow on covers and bottom bars.
- CSS v=366, app.js v=404.

## Loop 108 (Dec 27) — seed: `xmas-center-drips`
- Centred top snow piles; side snow clumps and drips on buttons and book covers.
- CSS v=367, app.js v=404.

## Loop 109 (Dec 27) — seed: `snow-on-top`
- Snow sits on top of buttons and covers with drips, bars raised.
- CSS v=368, app.js v=404.

## Loop 110 (Dec 27) — seed: `snow-puffs`
- Fluffy repeating snow-clump tile replaces the flat snow strip.
- CSS v=369, app.js v=404.

## Loop 111 (Dec 27) — seed: `snow-blanket`
- Continuous draped snow blanket cap with soft shading and drips.
- CSS v=370, app.js v=404.

## Loop 112 (Dec 27) — seed: `snow-buttons-ref`
- Reference-style glossy gold-rim buttons with thick snow cap.
- CSS v=373, app.js v=404.

## Loop 113 (Dec 27) — seed: `less-socks-laptop`
- Hide extra floating stockings above 700px.
- CSS v=374, app.js v=404.

## Loop 114 (Dec 27) — seed: `friends-ai-speed-books`
- Friend lookup route fixed; directory fallback added.
- AI moved to `#/ask` page with premium → free model failover.
- Loader and paint speed-ups for phones and laptops.
- New real book batches: Gutenberg remainder + Internet Archive with real covers.
- All 15 theme swatches restyled and checked.
- CSS v=375, app.js v=410, worker.js updated.

## Loop 115 (Dec 27) — seed: `lazy-120k`
- Lazy-load extra book batches on Browse tap; checked 67 → 69 scripts on click, 70,490 → 79,179 stories, phone width fine.
- Checked live site: old build (v401) still online; lookup needs signed-in user.
- CSS v=376, app.js v=410.

## Loop 116 (Dec 27) — seed: `genres-education-more`
- 34,609 new real books across 9 requested genres + Education + Gaming/Stocks/Daily Life.
- New #/education section with class and subject filters; auto-loads on open.
- Per-genre lazy batches; checked Education (5,321), Class 10 (152), Dark Romance (2,589), Gaming (4,508) at phone width.
- app.js v=412, CSS v=377.

## Loop 117 (Dec 27) — seed: `ai-better-model`
- Multi-provider AI fallback (Gemini, Groq, OpenRouter, Workers AI) + stronger prompt.
- app.js v=413, worker.js updated.

## Loop 118 (Dec 27) — seed: `signin-password-toggle`
- Show/Hide password toggle + wrong-password feedback.
- app.js v=414, CSS v=378.

## Loop 119 (Dec 27) — seed: `home-phone`
- Home phone layout and speed improvements.
- app.js v=415, CSS v=380.

## Loop 120 (Dec 27) — seed: `genres-visible`
- All genres visible in home grid; tap to load.
- app.js v=416.

## Loop 121 (Dec 27) — seed: `ai-better`
- Chat memory, speed, accuracy, image generation.
- app.js v=417, worker.js updated.

## Loop 122 (Dec 27) — seed: `greeting-fix`
- Greeting uses account only when signed in.
- app.js v=418.

## Loop 123 (Dec 27) — seed: `ai-no-key`
- No-key AI fallback providers.
- worker.js updated.

## Loop 124 (Dec 27) — seed: `notif-updates`
- Notification time without seconds.
- New theme/feature notifications.
- app.js v=419.

## Loop 125 (Dec 27) — seed: `ai-speed-energy`
- Faster AI, energy matching.
- app.js v=420.

## Loop 126 (Dec 27) — seed: `image-gen-fix`
- Image gen retry + fallback.
- app.js v=421.

## Loop 127 (Dec 27) — seed: `liquid-glass-ai`
- Liquid glass AI panel.
- Image gen retry only.
- app.js v=423, CSS v=381.

## Loop 128 (Dec 27) — seed: `hero-overflow`
- Hero buttons stack on phones.
- CSS v=382.

## Loop 129 (Dec 27) — seed: `genre-counts`
- Exact genre counts on home grid.
- app.js v=425.

## Loop 130 (Dec 27) — seed: `fast-images`
- Direct image URL, persists on refresh.
- app.js v=426.

## Loop 131 (Dec 27) — seed: `real-comment-avatars`
- Real names + pravatar photos in comments.
- app.js v=427.

## Loop 132 (Dec 27) — seed: `ai-chat-header-glass`
- Name beside avatar, buttons grouped, liquid glass.
- CSS v=383.

## Loop 133 (Dec 27) — seed: `fast-image-size`
- 384x384 images.
- app.js v=428.

## Loop 134 (Dec 27) — seed: `slow-aurora`
- Slower background motion.
- CSS v=384.

## Loop 135 (Dec 27) — seed: `ai-fix-bg`
- Background moving; AI greetings/chapters/images fixed.
- app.js v=429, CSS v=385.

## Loop 136 (Dec 27) — seed: `tour-overlay-clicks`
- Welcome tour overlay blocks background clicks.
- CSS v=386.

## Loop 137 (Dec 27) — seed: `genre-counts`
- Added missing genres and exact unique counts.

## Loop 138 (Dec 27) — seed: `reader-menu`
- Reader More menu closes after use.
- app.js v=430.

## Loop 139 (Dec 27) — seed: `reader-timer`
- Reader timer starts on first pages; cover opens instantly.
- app.js v=431.

## Loop 140 (Dec 27) — seed: `smaller-cards`
- Smaller book cards in genre grid.
- CSS v=387.

## Loop 141 (Dec 27) — seed: `scroll-jitter`
- Stopped floating cover animations.
- CSS v=388.

## Loop 142 (Dec 27) — seed: `bg-speed`
- Faster moving background.
- CSS v=389.

## Loop 143 (Dec 27) — seed: `genre-flicker`
- Faster background; no card transitions; glass in Christmas.
- CSS v=390.

## Loop 144 (Dec 27) — seed: `reader-timer-overlap`
- Stockings and other decorations moved to page edges.
- Reading timer kept the same as before.
- CSS v=394.

## Loop 145 (Dec 28) — seed: `catalog-cleanup`
- Removed dead Education links and 404 batch requests.
- Load more books now adds real books; empty batches are skipped at startup too.
- Feedback works signed out; account deletion cleans social data.
- Phone floating buttons are 44 px.
- app.js v=442, CSS v=395, worker.js updated.

## Loop 146 (Dec 28) — seed: `real-covers-and-dark-romance`
- Education fully removed; old links redirect to Home.
- Library trimmed to 873 books with real cover art; Gutenberg placeholders and missing covers hidden.
- Added 33 Dark Romance books with real covers and full text (24 new Standard Ebooks cover files).
- Faster startup: one starter bundle, one deferred bundle, trimmed data lists; no extra placeholder batches.
- Verified page turns, stats, all 15 site themes and Education redirect locally.
- app.js v=443, CSS v=396, data v=156.

## Loop 147 (Dec 28) — seed: `metadata-genre-repair-marathon`
- Repaired metadata across 59 catalog files (59,105 books): 11,908 genre reclassifications, 40,772 author normalizations, 811 title cleanups, 3,130 conflicting tags removed, 14,092 missing covers nulled.
- 2,293 duplicate groups logged without silent merges.
- Health report: 0 missing covers/tags, all genre tags present; 82 sampled books open chapter 1.
- app.js v=446, CSS v=396, data v=157.

## Loop 148 (Dec 28) — seed: `ai-chatbot-quality`
- Chatbot voice and prompt upgraded; grounded in real catalog titles.
- Escape-to-close and tonight-pick intent added.
- app.js v=447.

## Loop 149 (Dec 28) — seed: `friends-chat-solid`
- Report action, nav unread badge, mobile keyboard handling.
- app.js v=448.

## Loop 150 (Dec 28) — seed: `reader-sacred`
- Reader progress save on unload; no site-mode FOUC.
- app.js v=449.

## Loop 151 (Dec 28) — seed: `home-curation`
- Guarded home/browse sorts against NaN reads/votes.
- app.js v=450.

## Loop 152 (Dec 28) — seed: `bug-hunt`
- Filter conflicting genre tags; dedupe bookmarks.
- app.js v=451.

## Loop 153 (Dec 28) — seed: `bug-hunt-2`
- Browse results-count wording fixed.
- app.js v=452.

## Loop 154 (Dec 28) — seed: `dark-romance-more`
- Added 33 more gothic / sensation / dark titles with verified covers to the Dark Romance shelf (220 → 253 retag IDs; visible shelf 45 → ~77).
- data-dark-romance.js v=4; synced to dist/ and freebuff-sites-build/.

## Loop 155 (Dec 29) — seed: `catalog-back`
- Restored the main catalog in Browse: 21 extra batches (Gutenberg PG2, local-cover classics, Internet Archive records) load in the background in small waves. Total library back to ~40,900 books (was ~566).
- Remote covers from Project Gutenberg, Internet Archive and Open Library now pass the cover check.
- Browse and genre result cards are smaller (150px desktop, 112px tablet, 96px phone).
- app.js v=455, styles.css v=398.

## Loop 156 (Dec 29) — seed: `catalog-once`
- Catalog batches now load once per browser session and the loaded list is saved in sessionStorage. Reloading Browse in the same session does not download the 21 batches again; the service worker still caches the files.
- Browse stage fix for phones: the three top books no longer overlap. They are one clean row of 3, no rotation or float animation, and no side scroll.
- app.js v=457, styles.css v=399.

## Loop 157 (Dec 29) — seed: `book-look-and-ai`
- Reader pages look like real paper book pages: cream paper, book board edges, deep gutter shadow, text fading into the spine, uppercase running heads and page numbers.
- Phone Browse: top books float softly again without overlap. Card meta keeps "min read" on one line.
- Book count shows the full library (40,935) even before catalog batches finish loading; real total is saved for later visits.
- AI chat fixed: worker now uses working free text APIs (Pollinations /openai POST, then apisfreellm). Client fallback uses the same POST APIs.
- AI image prompt improved with an art style and 768x768 output.
- app.js v=458, styles.css v=400, sw cache v219.
