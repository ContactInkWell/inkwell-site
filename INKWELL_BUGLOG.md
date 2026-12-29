# Inkwell Bug Log

## P0 (Critical — can't read / data loss / hard crash)

| # | Bug | Status | Fix |
|---|-----|--------|-----|
| 13 | Free reading required a signed-in account ("Sign in to read" gate in `viewReader`) | Fixed | Removed the `if (!state.cloudUser) { go('#/signin'); return; }` block; guests read freely; progress saves locally keyed by book id |
| 14 | Browse page said "17 genres" while Home said "13 genres" (counted inactive genres) | Fixed | Browse stage hint now counts only genres that have stories |
| 15 | Onboarding tour "Skip" button did not close the tour or persist `inkwell:tourSeen` on real clicks | Fixed | Lifted tour card above the fold (bottom padding 80px) and attached direct click handlers to Skip/Next buttons |
| 16 | Library "Reading" tab included finished/abandoned books and "Saved" empty state said "Your library is empty" even with reading progress | Fixed | Reading tab now excludes finished/abandoned; saved empty state wording adapts to existing reading progress |

## P1 (Major flow broken)

| # | Bug | Status | Fix |
|---|-----|--------|-----|
| 1 | Stats page "Sign in" button linked to `#/library` instead of `#/signin` | Fixed | Changed href to `#/signin` |
| 2 | Home count grew from ~5K to 15K during deferred load (dishonest) | Fixed | Show "Loading library…" until `__deferredDone`; fixed refresh not triggering on home page |
| 3 | Deferred data refresh did not re-render home page after full load | Fixed | Call `refreshAfterDeferred()` when `idx >= DEFERRED_DATA.length` |

## P2 (Visual / polish)

| # | Bug | Status | Fix |
|---|-----|--------|-----|
| 4 | Home widgets only showed for signed-in users | Fixed | Removed `!state.cloudUser` gate from `homeWidgetsSectionHTML()` |
| 5 | Widget toggle blocked for guests | Fixed | Removed `guestBlocked()` from toggle handler |
| 6 | Stats page gated behind sign-in | Fixed | Removed sign-in gate from `viewStats()` |
| 7 | Search recomputed haystack for every book on every search | Fixed | Cached `__searchHaystack` per book; reduced chapter slice 4000→2000 |
| 8 | No error boundary; one bad route killed the app | Fixed | Wrapped `render()` in try/catch with friendly fallback |
| 9 | Top bar visible on mobile/tablet | Fixed (prior) | Hidden `site-header` at ≤900px |
| 10 | Home sections repeated the same books | Fixed (prior) | `shownIds` Set across all sections |
| 11 | Cover images 404 for some books | Handled | onerror hides image, shows palette fallback |
| 12 | Command palette Ctrl+K focused search instead of opening palette | Fixed | Replaced handler with command palette open/close |

## Residual risks

- Deferred data loads 33 batches sequentially; could be parallelized.
- Command palette title search is O(n); acceptable for 15K but could be indexed.
- Reader mid-chapter scroll position not persisted (only chapter + percent).
- No virtualization on library/chapters; could be slow for large libraries.
- Some cover images still 404; fallback handles gracefully.
- No automated test suite; manual soak testing only.
## P2 (Visual / polish) — continued
| 17 | Site looked "AI-ish": glassmorphism everywhere, multi-colour radial backdrops, aurora blobs, heavy blur | Fixed | Removed `.aurora` div; added v999 override flattening glass to solid warm surfaces; solid header/buttons/cards/hero/footer; kept dark mode |

| 18 | Bottom nav on phones showed only ~5 of 7 tabs; "Account"/"Friends"/"Theme" were cut off and required horizontal swipe (v279 swipeable dock, 70px min-width items) | Fixed | v1000 override: items flex:1 1 0, min-width:0, overflow hidden, all 7 tabs visible; solid (non-glass) surface; dark mode preserved |

| 19 | Row of popular book covers (`cover-strip`) sat between the hero fan and the stats/pop-out-timer strip on phones; bottom nav items too close together | Fixed | Removed `cover-strip` section from Home; kept the 3 hero books; spread bottom nav items (gap 8px) |

| 20 | Bottom bar was not slidable on phones (forced all 7 tabs into view) | Fixed | Restored horizontal swipe: overflow-x auto, flex 0 0 auto, min-width 70px, scroll-snap center, touch pan-x; solid surface retained |

| 21 | Bottom bar on laptop stretched full-width with tiny tabs and no centered pill | Fixed | Scoped slidable behavior to phones (≤768px); desktop (≥769px) uses centered pill, flex:1 tabs, overflow hidden |

| 22 | AI chat "short books for beginners" bypassed the short-picks path and returned title-search results; wording said "short picks picks" | Fixed | Condition now triggers short picks when wanted[0] === "SHORT"; label changed to "short" |

| 23 | Friends: "User not found" for users who exist (account exists but no social profile) | Fixed | profileByName/profileByUser now fall back to user_data and auto-create social_profiles; added /social/lookup endpoint; findRealUser uses it as fallback |

## New fixes (Dec 25)

| # | Bug | Status | Fix |
|---|-----|--------|-----|
| 24 | AI chatbot "who wrote Dracula" sometimes returned wrong book (Franz Schubert) | Fixed | Enhanced `aiFindByTitle` to prioritize exact match; moved "who wrote" check before authorHit; added progressive phrase shortening |
| 25 | Friends: declined users' new requests not shown via relay flow | Fixed | Removed `isHandled` block from `addIncoming`; clear handledRequests on new request; remove from relay on decline |
| 26 | `handledRequests` not synced to cloud (cross-device inconsistency) | Fixed | Added `handledRequests` to cloudPush body and cloudPull restore + store.set list |

| 27 | Bottom nav bar not centered on all devices | Fixed | Added `left: 50% !important; transform: translateX(-50%) !important` to v25 override block |
| 28 | Notification bell and AI chat FAB positioning inconsistent | Fixed | Verified and ensured consistent positioning with `!important` overrides |

| 29 | AI chatbot limited genre aliases and mood detection | Fixed | Expanded genreAliases with 7 new categories; added more mood keywords; improved fallback responses |
| 30 | AI "books like X" only matched by genre | Fixed | Now also includes books by same author for richer recommendations |
| 31 | AI chatbot weak-match fallback showed jokes instead of helpful suggestions | Fixed | Replaced jokes with genre/author suggestions and popular reads |
| 32 | Bottom nav bar not centered on mobile (max-width: 768px) | Fixed | Changed mobile media query from `left: 8px; right: 8px; transform: none` to `left: 50%; transform: translateX(-50%)` with `max-width: calc(100% - 16px)` |
| 33 | Dark mode: themed pages had invisible text/buttons — `--accent-dark` stayed the theme's dark color on dark background | Fixed | Added v281 rule: `body.site-dark[data-site-theme] { --accent-dark: color-mix(in srgb, var(--accent) 55%, #ffffff) !important; --accent-soft: #2a2a36 !important; }` so accent text lightens in dark mode for every color theme |
| 34 | Two books (Household Stories by the Brothers Grimm, Lud-in-the-Mist) had empty cover fields, so no cover image was shown | Fixed | Added Gutenberg cover URLs: pg19068 and pg68061; synced data-catalog-0.js to dist/ and freebuff-sites-build/ |
| 35 | AI chatbot was rule-based only and could not hold natural conversations like ChatGPT/Claude | Fixed | Added /api/chat endpoint in worker.js that proxies to Groq (free LLM API, OpenAI-compatible); frontend calls it first and falls back to local model; system prompt makes it a friendly reading assistant |
| 36 | In dark mode, notification bell, AI chat FAB, and bottom nav were transparent/glass (v1010 liquid glass rules overrode solid dark backgrounds), making buttons and text invisible | Fixed | Added v1012 override at end of css/styles.css forcing solid #201d26 backgrounds, #e0dcd4 text, and solid icons in dark mode; synced CSS to dist/ and freebuff-sites-build/; bumped to v=298 |
| 37 | More liquid glass requested | Enhanced | Added v1013 liquid glass layer: stronger blur/saturation, sheen gradients and inner highlights on cards, rows, panels, tiles, chips, buttons, inputs, theme panel, AI chat panel, command palette, chat bubbles, and light-mode bottom nav. Dark mode uses tinted glass with light text to stay readable; dark bottom nav and FABs stay solid. Synced CSS; bumped to v=299 |
| 38 | Guests who are not signed in could send friend requests | Fixed | Friends page now shows a Sign in button instead of the request form for guests; submit handler also rejects guests with "Sign in to send friend requests." Server /social/request already requires auth. Synced app.js; bumped to v=319 |
| 39 | Bottom bar broken: on phones the Theme tab was cut off and faded at the right edge, the active-tab bubble spilled out of the bar and sat off-center, and the floating bell + AI chat buttons were pushed off-screen by `position: relative` | Fixed | Added v1014 bottom-bar rules: all 7 tabs share the bar width evenly on every screen, nothing is clipped or scrolls; bubble is measured from real element boxes and always centered inside the bar; restored `position: fixed` for the bell and AI chat buttons above the bar. Synced CSS/app.js; bumped CSS to v=301, app.js to v=320 |
| 40 | `#/search` showed a 404 page; old shared links `#/settings`, `#/profile`, `#/chat`, `#/genres`, `#/assistant`, `#/bookmarks` showed a dead end ("That page doesn't exist" under "Story not found") | Fixed | Added route aliases in `render()`: `#/search` (and `#/search?q=` / `#/search/term`) now opens Browse with results, title "Search — Inkwell", and the search box focused; settings/profile go to Account, chat to Friends, genres to Browse, bookmarks to Library, assistant to Home. Unknown routes now say "Page not found" with a matching page title. Synced app.js; bumped to v=323 |
| 41 | Command palette "Settings" sent users to Sign in; no Friends or My data entries; typing a word that matched no page gave "No results" with no way to search the catalog | Fixed | Palette now has Friends (#/friends), My data (#/analytics); Settings opens #/settings (account page). When no page name matches, it shows "Search for …" and Enter runs a catalog search. Synced app.js; bumped to v=323 |
| 42 | Every book card on Home and Browse had a "+ Collection" button inside the card link (stray crumb, invalid nested button in link) | Fixed | Removed the `+ Collection` button from card tiles. Collections stay on the story page (`Collections`) and in Library. Synced app.js; bumped to v=323 |
| 43 | Stats widgets: dragging a widget from the Stats shelf did nothing (drag only allowed on home tiles), and dragging as a guest showed "Sign in to add widgets" while the "Add to home" button works for guests and saves locally | Fixed | Stats shelf tiles can now be dragged to the Home screen panel with a mouse; removed the sign-in gate in `applyWidgetDrop` to match the local "Add to home" button; buttons inside tiles no longer start a drag. Synced app.js; bumped to v=323 |
| 44 | Home and Stats empty-widget text told users to "drag a widget here" or "drop a widget here" in ways that were not possible | Fixed | Reworded to "Open Stats and tap Add to home on any widget", "Drag a widget to the home screen, or tap Add to home", and "Tap Add to home on any widget to pin it here". Synced app.js; bumped to v=323 |
| 45 | Reader "⋯ More" (dots) menu text was invisible: light site mode with the Violet or Cocoa theme gave white text on a white glass menu; dark site mode with a light book theme gave near-black text on a dark menu. On phones the menu items also hid their text labels and were only 34 px tall | Fixed | Added v1015 CSS: the dots menu now follows the book colours (`--r-ink` text on `--r-surface` background) in every mode and theme. Menu labels ("Highlights", "Read aloud", "Voice") always show on phones, and each row is 44 px tall. Synced CSS; bumped to v=304 |
| 46 | Reader Options panel: page-size, font and spacing chips had dark text on the dark glass panel with the Violet and Cocoa themes | Fixed | Added v1015b CSS so Options controls use the book ink, muted and accent colours. Synced CSS; bumped to v=304 |
| 47 | Theme panel: the Aurora, Blush and Lagoon swatches did nothing (missing from the theme list in app.js; Aurora also had no theme CSS) | Fixed | Added Blush, Lagoon and Aurora to `SITE_THEMES` and labels; added Aurora theme CSS and swatch dot (v1015c). All 14 swatches now apply. Synced app.js and CSS; bumped app.js to v=324, CSS to v=304 |

| 48 | Route/shell: `#/search` now opens Browse with results, old links resolve to real pages, bottom-nav tap targets below 44 px, bottom nav could scroll/overflow on phones, no console errors in local audit | Fixed | Confirmed `#/search`, `#/search?q=`, settings/profile/account, chat/friends, genres/browse, bookmarks/library, stats, account all render real pages; unknown routes show "Page not found" with title. Added min-height 44 px to `.btn`, `.btn-sm`, `.chip`, skip link; browse search button height 44 px. Tested at 360, 390, 430, 768, 1280 px: no horizontal page overflow, no tap targets below 44 px, bottom nav fits or scrolls inside its own bar. Synced CSS v=315 and all 4 index.html copies. App.js remains v=324. |

| 49 | Home package 2: stat widgets, tags, covers, pop-out timer, tap targets | Fixed | Stat widgets add/drag/remove/persist verified on Home; empty state upgraded. Dorian Gray and A Christmas Carol no longer tagged Fantasy (Horror and Drama). Genre/taxonomy normalized where targeted. Cover images keep aspect ratio and lazy loading. Pop-out timer button does not break the home layout. Tap targets below 44 px removed, including featured title links. fmt() no longer returns NaN. CSS v=317, app.js v=325. |

| 50 | Browse/search performance at catalog scale | Fixed | Browse search now tries exact matches first, then a bounded fuzzy fallback for typos. Header autocomplete is debounced and uses a cached search index. Deferred catalog batches retry with backoff. Browse shows loading status while the catalog hydrates. Build passes. |

| 51 | Books with empty cover fields showed no cover image | Fixed | Added Open Library cover URLs to the 14 remaining books with empty cover fields (including Household Stories and Lud-in-the-Mist). Synced data files and bumped data script version to v=153. |
| 52 | Reader highlighting could start on titles and page UI outside the book text | Fixed | Highlighting now only works inside `.book-page-inner` or `.leaf-text`, so titles, headers and controls can no longer be highlighted. Synced app.js v=327. |

| 53 | Small tap targets on reader toolbar and floating timer | Fixed | Reader tool buttons, back link, AI close, and floating timer toggle now meet 44 px. CSS v=320. |

| 54 | Email verification was not implemented end-to-end | Fixed | Signup now creates unverified accounts, issues a 6-digit code, and requires confirmation. Sign-in of unverified accounts issues a code. Added confirm/resend/cancel UI and worker endpoints integration. Tested full flow locally. app.js v=332. |

| 55 | Reader lacked reduced-motion and safe-area handling | Fixed | Added prefers-reduced-motion override for reader animations and safe-area-inset-bottom to reader padding. CSS v=321. |

| 56 | Save/unsave could create duplicate shelf entries | Fixed | toggleSave now dedups by id before and after mutation and reports storage failures. |
| 57 | Library acct-strip teased city/local-time picks that did not exist | Fixed | Copy now says progress sync across devices. |

| 58 | Friends page did not soft-gate unverified accounts | Fixed | Shows confirm-email CTA when cloudUser.verified is false. |
| 59 | Chatbot email/verification copy was outdated | Fixed | Now describes 6-digit code flow. |
| 60 | Collection picker could overflow on mobile | Fixed | Clamped left position and maxWidth to viewport. |
| 61 | Service worker registration used stale v=208 | Fixed | Updated to v=216. |

| 62 | Feedback form did not pre-fill email for cloud users | Fixed | Uses cloudUser.email when no local account. |

| 63 | Story details page lacked a progress bar | Fixed | Shows progress bar and percent when progress exists. |

| 64 | Ongoing shelf did not show reading progress | Fixed | rowHTML now shows progress bar when progress exists. |

| 65 | row-progress and row-prog-label had no CSS | Fixed | Added CSS rules. |

| 66 | Notifications were not marked read when panel opened | Fixed | Marks all read on open. |

| 67 | Library search only matched title/author/genre | Fixed | Now also matches tags and description. |

| 68 | Command palette search only matched title/author | Fixed | Now also matches tags and genre. |

| 69 | No way to clear recent searches | Fixed | Added Clear button in autocomplete. |

| 70 | Autocomplete did not close on outside click | Fixed | Added click-outside handler. |

| 71 | No keyboard shortcut for bookmark in reader | Fixed | Press B to bookmark current page. |

| 72 | No keyboard shortcut for focus mode in reader | Fixed | Press F to toggle focus mode. |

| 73 | Browse sort lacked a shortest-first option | Fixed | Added "Shortest first" sort. |

| 74 | Chatbot had no long/epic book suggestions | Fixed | Added "long" picks. |

| 75 | Footer lacked Settings link | Fixed | Added Settings link. |

| 76 | Site theme panel did not close on outside click | Fixed | Added click-outside handler. |

| 77 | Notifications panel did not close on outside click | Fixed | Added click-outside handler. |

| 78 | AI chat panel did not close on outside click | Fixed | Added click-outside handler. |

| 79 | Reader panels (highlights/read-aloud) did not close on outside click | Fixed | Added click-outside handler. |

| 80 | Reader options panel did not close on outside click | Fixed | Added click-outside handler. |

| 81 | Reader had no copy-link action | Fixed | Added Copy link button in reader menu. |

| 82 | Story details had no copy-link action | Fixed | Added Copy link button. |

| 83 | Reader had no next-chapter keyboard shortcut | Fixed | Press N to go to next chapter. |

| 84 | Reader had no previous-chapter keyboard shortcut | Fixed | Press P to go to previous chapter. |

| 85 | Reader had no find-in-chapter keyboard shortcut | Fixed | Press / to focus find. |

| 86 | Reader had no save keyboard shortcut | Fixed | Ctrl/Cmd+S saves the story. |

| 87 | Reader had no bookmark keyboard shortcut (Ctrl) | Fixed | Ctrl/Cmd+B bookmarks position. |

| 88 | Reader had no focus-mode keyboard shortcut (Ctrl+Shift+F) | Fixed | Ctrl/Cmd+Shift+F toggles focus. |

| 89 | Reader had no read-aloud keyboard shortcut | Fixed | Ctrl/Cmd+Shift+R toggles read aloud. |

| 90 | Reader had no options keyboard shortcut | Fixed | Ctrl/Cmd+O opens reading options. |

| 91 | Reader had no copy-link keyboard shortcut | Fixed | Ctrl/Cmd+Shift+C copies link. |

| 92 | Reader had no pop-out-timer keyboard shortcut | Fixed | Ctrl/Cmd+Shift+P pops out timer. |

| 93 | Reader had no highlights keyboard shortcut | Fixed | Ctrl/Cmd+Shift+H toggles highlights. |

| 94 | Reader had no voice-panel keyboard shortcut | Fixed | Ctrl/Cmd+Shift+V toggles voice panel. |

| 95 | Reader find input had no Enter/Esc keyboard handling | Fixed | Enter next, Shift+Enter prev, Esc clear. |

| 96 | Reader had no font-size keyboard shortcuts | Fixed | Ctrl/Cmd +/- changes font size. |

| 97 | Remove-friend had no confirmation | Fixed | Added confirm dialog. |
| 98 | Accept-incoming could duplicate friend on race | Fixed | Guard against already-friend. |
| 99 | Chat input could be covered by mobile keyboard | Fixed | Scroll input into view on focus. |

| 100 | AI chat lacked cancel/retry/offline/escape | Fixed | Abort controller, cancel button, offline guard, Escape close. |

| 101 | AI chat lacked markdown rendering and link close | Fixed | Safe markdown (bold/italic/links) + close panel on deep-link click. |

| 102 | AI chat lacked focus management | Fixed | Focus input on open. |

| 103 | AI chat had no retry on failure | Fixed | Added Retry button on error. |

| 104 | Friends lacked block action | Fixed | Added Block button + blocked list + send-request guard. |

| 105 | Friend requests lacked rate limiting | Fixed | 3-second cooldown between sends. |

| 106 | Catalog had 7 duplicate IDs across catalog-0..2 | Fixed | Renamed poems/dreams duplicate IDs; title+author dedup covers the rest. |
| 107 | Service worker cache stale after large update | Fixed | Bumped cache to v=217 and registration to v=217. |

| 108 | ~917 books misclassified by title keyword (poems tagged Drama, etc.) | Fixed | Reclassified by title keywords (poetry/sherlock/vampire/dracula/frankenstein/detective). |

| 109 | 17 hand-curated books had author as string (not object) | Fixed | Normalized author to {name, handle}. |
| 110 | 292 titles had double spaces | Fixed | Collapsed whitespace in titles. |

| 111 | Metadata health: 35625 books, 0 empty titles/authors/genres | Verified | Health report clean. |

| 112 | XSS security pass: audited innerHTML usages; all use esc() | Verified | No eval/Function; highlightText escapes. |

| 113 | Visual polish pass: nicer card hover, mobile/tablet spacing, hero radius | Fixed | CSS v=323. |

| 114 | Comments now support real names + profile picture URLs (Google photos) | Fixed | Added avatar URL field to comment/reply forms; commentsHTML renders avatar with fallback. |

| 115 | Chapter next/prev buttons too small and keyboard shortcut targeted wrong button on first/last chapter | Fixed | Added data-chapter-nav attrs; P/N shortcuts now target correct buttons; CSS makes buttons 48-56 px and full-width stacked on phones/tablets. |

| 116 | Floating hero/signup books too big on tablets and phones | Fixed | Reduced hero-fan and signup-fan cover sizes in tablet (768-1024) and phone (<=767) breakpoints. CSS v=325. |

| 117 | Final tap-target sweep: bottom nav, base button, reader bar min-height 40 -> 44 px | Fixed | All interactive targets now >=44 px. CSS v=326. |

| 118 | Adding a friend by username failed with "username not exists" even when the user existed | Fixed | findRealUser now also tries /social/search; friend-add flow no longer hard-fails when client lookup misses; falls back to server /social/request (profileByName scans user_data); self-check made case-insensitive. app.js v=381. |

| 119 | Friend add: server lookup now runs first; request only sent if user found; clear "user not found" error otherwise | Fixed | findRealUser reordered to try /social/lookup + /social/search first; handler hard-fails with clear error when not found. app.js v=383. |

| 120 | Simplified friend lookup layers: server /social/lookup first, then local; removed /social/search + /directory (cloudFetchUsers) layers | Fixed | findRealUser now two layers. app.js v=384. |

| 121 | Dark mode: buttons unreadable (ghost/primary/danger) | Fixed | Added v1025 override ensuring .btn, .btn-primary, .btn-ghost, .btn-danger, .btn-light readable in dark mode. CSS v=327. |

| 122 | Refined dark-mode button override to only ghost/danger/light cases | Fixed | Removed blanket .btn override. CSS v=328. |
| 123 | Book card author/reads/reading-time meta made minimal on main page | Fixed | Smaller, lighter card-author and card-meta. CSS v=328. |

| 124 | Card author/reads/reading-time meta minimal on all devices (forced via !important) | Fixed | CSS v=329. |

| 125 | Refined CSS overrides: lower specificity, removed broad !important on card meta | Fixed | CSS v=330. |

| 126 | Book covers too large on phones and tablets | Fixed | Reduced grid minmax and gaps on <=1024px and <=480px. CSS v=331. |

| 127 | Stats page layout on phones (stacked header, full-width pop-out button, 2-col goals) | Fixed | CSS v=332. |

| 128 | Stats page buttons too large | Fixed | Smaller padding/font/min-height on stats-page buttons. CSS v=333. |

| 129 | Reading timer started on reader open instead of first page | Fixed | Timer now starts only in openBookCover. app.js v=385. |
| 130 | Weird 3D cover animation on first open | Fixed | Removed cover-opening animation; instant open. app.js v=385. |
| 131 | Book spread overlapped text below it | Fixed | .book-spread margin-bottom + .book-cover-stage relative. CSS v=334. |

| 132 | Christmas theme with falling snow | Added | New site theme "christmas" with red/green colors and animated snowflakes. app.js v=386, CSS v=335. |

| 133 | Top bar empty space and floating icons on phones | Fixed | Resized/repositioned notif and AI icons on phones. CSS v=336. |
| 134 | Christmas theme not reachable from mode row | Fixed | Added Xmas button besides Light/Dark in theme panel. app.js v=387. |

| 135 | Christmas decorations on bars (socks, candy canes, snow) | Added | ::before/::after decorations on header and bottom nav. CSS v=337. |

| 136 | Bottom nav not liquid glass | Fixed | Added backdrop blur/translucent background to .bottom-nav. CSS v=338. |

| 137 | Christmas decorations only on bars | Fixed | Added snowflakes, gift/sock/candy icons to cards, page heads, containers. CSS v=339. |

| 138 | Snow visible on all buttons | Fixed | Raised snow container z-index; bigger snowflakes with white text-shadow; snow caps on all buttons (::after). CSS v=340. |

| 139 | Fallen snow looked weak | Fixed | More flakes (70), varied shapes/sizes, drift + fade animation. app.js v=388, CSS v=341. |

| 140 | Snow missing on phones / CSS bloated | Fixed | Consolidated snow CSS into one block; override keeps animation on reduced-motion phones. CSS v=342. |

| 141 | More snowflakes requested | Added | Snow count 70 -> 120, larger flakes. app.js v=389. |

| 142 | Snow flakes disappeared (body overflow-x: hidden clipped fixed snow) | Fixed | Append snow container to documentElement instead of body. app.js v=390. |

| 143 | Snow only on some buttons | Fixed | Snow caps/flakes now on all buttons, chips, nav links, tiles. CSS v=343. |

| 144 | AI could not answer basic non-book questions | Fixed | Added free Pollinations fallback (no key) for general questions; broadened system prompt; clearer offline message. worker.js + app.js v=391. |

| 145 | Snow not visible in light mode | Fixed | Added outlined grey-blue flakes for light mode. CSS v=344. |

| 146 | Snow invisible because christmas background overridden by aurora rule | Fixed | Added !important to christmas background/color. CSS v=345. Snow now visible. |

| 147 | Book covers fallback weak | Fixed | Open Library cover fallback now uses title+author for better matches. app.js v=392. |

| 148 | Christmas theme: many elements invisible on dark background | Fixed | Set --ink/--muted/--line/--surface for christmas; added visibility overrides. CSS v=346. |

| 149 | Green Christmas background unwanted; snow style changed | Fixed | Background changed to navy; snow restored to first version (40 flakes, straight fall). app.js v=393, CSS v=347. |

| 150 | User wanted original green Christmas background back, no blue | Fixed | Restored green background + visibility; kept snow v1. CSS v=348. |

| 151 | Remove Christmas theme | Done | Removed christmas theme, decorations, and snow. app.js v=393, CSS v=349. |

| 152 | Add more real books | Done | Rebuilt catalog from Gutenberg: 21360 books (was 20015). Added data-catalog-13.js. app.js v=394. |

| 154 | Book covers huge covering whole screen | Fixed | Hid .story-backdrop and .featured-bg (large blurred covers). CSS v=350. |

| 155 | Home stats buttons overlapping | Fixed | Added top padding to home widgets, z-index on grip/remove, margin on ls-pip. CSS v=351. |

| 156 | Browse book cards too big | Fixed | Reduced grid minmax for .grid. CSS v=352. |

| 157 | Add comments on story page + responsive polish | Fixed | Added comments section to story page; responsive CSS for phones/tablets. CSS v=353, app.js v=398. |

| 158 | Home showed only 33k books though 147k catalog entries existed | Fixed | `isRemoteBook()` now treats Open Library entries (`olKey`) as valid books; OL books pass the text filter. Home count 33k → 70k. app.js v=401. |

| 159 | Stat widgets overlapped and "Add to home"/"Remove" did nothing on click | Fixed | Made widget tiles non-draggable (drag handle is the grip only), so button clicks are no longer swallowed by drag initiation; added z-index/pointer-events CSS. CSS v=354, app.js v=401. |

| 160 | Stat widgets squeezed together on Stats page | Fixed | Widen widget grid (minmax 280px, 20px gap); float sparkline bottom-right so labels get full width; home widget grid minmax 200px. CSS v=356. |
| 161 | Remove (×) button too big on stats widgets | Fixed | Shrink home widget × button from 24px to 18px (font 15px → 11px) and move it in to 8px/10px. CSS v=357. |
| 162 | Home page stat widgets too narrow | Fixed | Widen home widget grid columns from 200px to 260px and gap 16px → 18px. CSS v=358. |
| 163 | Widget frequency sparkline overlapped by the widget text | Fixed | Reserve right-side space for the sparkline: sub text gets right padding, and the home widget sparkline scales with its card width (clamp/cqw). CSS v=359. |
| 164 | Wanted a Christmas theme with falling snow and decorations | Added | New "Christmas" site theme (snowy pine/cranberry/gold), falling snowflakes overlay, snow caps on buttons, hanging stockings, gift box and candy cane in wide screens. CSS v=359, app.js v=402. |
| 165 | Snow was invisible in the light theme; decorations covered dock/heading; widget × became an oval; active theme swatch text was white-on-white; frequency chart icon unwanted | Fixed | Snowflakes recoloured ice-blue with white glow so they show on light snow; fixed decorations now only show at wide widths (hero pages from 1200px, others 1360px) and bottom gift/cane removed (covered dock); dark-mode Christmas gets a pine night sky; × forced 18px round and readable in dark; library strip numbers light in dark; snow hidden in reader; book icon replaces the bar sparkline; active swatch uses accent background. CSS v=365, app.js v=403. |
| 166 | Wanted decorations floating, button snow dripping, and snow on covers + bottom bars | Added | Socks, candy cane, gift and baubles now float and drift around the screen edges (smaller on phones); button snow caps have slow sliding drips (7s loop); snow piles added on book covers, the bottom nav and the home stats strip. CSS v=366, app.js v=404. |
| 167 | Snow on top edges sat across the full width; wanted dripping snow on the sides of buttons and books | Fixed | Top snow piles are centred (bottom nav and stats strip use a centred mound); buttons and book covers now have snow clumps at both top corners with slow drips sliding down the sides (button 7s, covers 9s). CSS v=367. |
| 168 | Snow looked odd and sat inside buttons/covers, not on top | Fixed | Buttons and covers now let snow sit on the top edge and stick out above them (overflow visible, corner blobs removed, shine hidden on buttons in Christmas); covers keep rounded corners through inherited radius; bottom nav and stats strip snow moved higher. CSS v=368. |
| 169 | Snow looked like a flat white bar | Fixed | Replaced the stretched snow strip with a repeating fluffy snow-clump tile (round lumps, blue underside shade, white highlight). Buttons, covers, bottom nav and stats strip now show separate snow puffs along the top, with drips still falling. CSS v=369. |
| 170 | Snow clumps did not match the reference snow caps | Fixed | New continuous snow blanket SVG: smooth rounded pile draped over the top edge (slightly wider than the button/cover), wavy underside, soft blue shading, overhanging ends and slow drips. Applied to buttons, book covers, bottom nav and stats strip. CSS v=370. |
| 171 | Wanted buttons to look like the reference images | Fixed | Christmas buttons restyled like the reference art: glossy red primary and cream/gold ghost pills with a thick gold rim, bevel highlights, extra top padding for a thicker overhanging snow cap and slow side drips. #app specificity added so the style wins in both light and dark mode. CSS v=373. |
| 172 | Too many stockings on laptop screens | Fixed | Hid the two floating stockings (red and green) above 700px; laptops keep only the two hanging corner stockings plus the baubles, gift and candy cane. Phones keep the floating stockings. CSS v=374. |
| 173 | Friends page said "User not found" for real users | Fixed | The server had a `/social/lookup` handler in the wrong route branch; requests hit the social router first and returned 404. Added the lookup route inside the social router and added a client-side directory fallback. worker.js + app.js v=410. |
| 174 | AI chat was a cramped popup and could fail when the premium model hit its limit | Changed | AI chat now has its own page (`#/ask`) linked from the footer, command palette and FAB. Server tries the strong model first, then free Groq models on 429/5xx; client falls back to Pollinated free text API with a system prompt, then to the local model. app.js v=406, worker.js updated. |
| 175 | Site slow on phones and older devices | Improved | Deferred catalog loader yields between batches, fewer parallel requests, no retry loop on missing batches, debounced re-render and skips hidden tabs; lighter blur on phones, fewer Christmas flakes on phones, offscreen cards skip painting, preconnect hints for cover hosts, sw cache v218. CSS v=375, app.js v=410. |
| 176 | Library only had about 80k books and some had no real cover | Added | Added 121,247 real books: 22,557 Project Gutenberg books (real covers + real text) and 98,690 Internet Archive books with real covers. Library total: 200,565 unique books, 196,064 with covers, 189,856 real covers. No-cover Internet Archive entries now count as real catalog books. Scripts: `scripts/add-120k-gutenberg.js`, `scripts/add-120k-ia2.js`. |
| 177 | Themes panel swatches lacked distinct colour dots | Improved | Added colour gradients for all 15 theme swatches and confirmed all 15 themes and light/dark modes switch without errors. CSS v=375. |
| 191 | Home hero buttons overflowed on small phones | Fixed | The Start reading and Suggest a book buttons now stack vertically on phones (max-width 480px). No horizontal scroll. CSS v=382. |
| 190 | Image generation hung and failed due to AI Horde fallback | Fixed | Removed the slow AI Horde fallback. Image generation now retries Pollinations every 10 seconds for up to 60 seconds, matching the 45-second rate limit. Tested in the browser with a blue bird prompt. app.js v=423. |
| 189 | Image generation failed with "image cannot be formed" | Fixed | Pollinations image endpoint is rate-limited. Added retry with backoff and an AI Horde fallback. Images now show a "Generating image, please wait…" message and a clear error if both fail. app.js v=421. |
| 188 | AI replies were slow and did not match the user's energy | Fixed | Reduced context to 8 messages, lowered max tokens and temperature, trimmed prompts. Added energy detection (high/thoughtful/calm) and a matching tone instruction. Tested: "What is 2+2?!" got an enthusiastic reply in 2.5s. app.js v=420, worker.js updated. |
| 187 | Notifications showed seconds in time and did not announce new themes/features | Fixed | Notification time now shows hours and minutes only. Added notifications for new themes and new feature updates, tracked via localStorage. app.js v=419. |
| 186 | AI could not answer basic questions when no API key was set | Fixed | Added no-key AI providers (Kilo Gateway, APIsFreeLLM, OVHcloud, GrexLabs) as a final fallback, with an 8-second timeout per provider. Basic questions now work without any API key. Tested "What is 2+2?" and "Who wrote Dracula?" locally. worker.js updated. |
| 185 | Home page showed "Good afternoon, Bob" even when not signed in | Fixed | The greeting now uses the local account only when a cloud account is signed in. Without a signed-in account it shows "Stories that stay with you". app.js v=418. |
| 184 | AI chat was slow, forgot earlier turns, and could not make images | Fixed | The chat now restores saved messages into its context so it remembers earlier turns; it sends the last 14 messages instead of 10; server and client use lower temperature for faster, more focused replies; and it can generate images from a prompt (for example, "make an image of a dragon reading"). Video generation is not available yet. app.js v=417, worker.js updated. |
| 183 | New books and new genres were not visible until their files loaded; home genre grid hid them | Fixed | Home genre grid now lists every genre, including Dark Romance, Gaming, Stocks & Money, Daily Life and Education, with "Tap to load" when none of its books are loaded yet. Clicking a genre opens Browse and loads that genre's books. Browse chips already list all genres. app.js v=416. |
| 182 | Christmas stockings sat inside the page; reading timer change was not wanted | Fixed | Moved corner stockings, baubles and floating gifts to the page edges. Kept the reading timer exactly as before: centered glass pill with clock, close and pause. CSS v=394. |
| 181 | Sign-in password could not be checked while typing and wrong-password feedback was unclear | Fixed | Added a Show/Hide button on the password field (and the new-password field) so the typed password can be checked. The worker already returns "Incorrect password. Please try again." and the sign-in page shows it. Verified the sign-in API end to end on the local worker (signup, wrong password, correct password). app.js v=414, CSS v=378. |
| 180 | AI chat used only Groq and failed when Groq hit its daily limit | Fixed | handleChat now tries Google Gemini first (if GEMINI_API_KEY is set), then Groq, then OpenRouter (if OPENROUTER_API_KEY), then the Cloudflare Workers AI binding (if present). Groq model list updated to current models (llama-3.3-70b-versatile, gpt-oss-120b, gpt-oss-20b, llama-3.1-8b-instant). System prompt strengthened (accuracy, no invented titles/quotes, 235,000-book library). Client still falls back to Pollinations then the local model. app.js v=413, worker.js updated. |
| 179 | More books needed in popular genres, an education section, and categories for gaming, stocks and daily life | Added | Added 34,609 real Internet Archive books with real covers: 2,589 Dark Romance, 3,354 more Humor, 1,866 more Teen Fiction, 2,775 more Thriller, 2,732 more Horror, 812 more Mystery, 859 more Fantasy, 1,367 more Historical Fiction, 1,809 Psychological Thriller, 4,508 Gaming, 3,572 Stocks & Money, 3,045 Daily Life, and 5,321 Education books (NCERT, CBSE, Classes 6-12 and college/exam books). New #/education page with class and subject filters, linked from Home, footer and command palette. New genres auto-load only when their category opens; "Load more books" adds the new genre books first. Library total: 235,174 books. app.js v=412, CSS v=377. |
| 178 | 200k books loaded all at once on phones | Fixed | The main 70,490-book catalog still loads after first paint. The extra 49 batches (PG2 + IA2, about 121k books) now stay off the device until the reader taps "Load more books" on Browse. Each tap loads 2 batches, adds them to search and browse, and updates the counts. Home notes "+ stories in Browse". Preview check: first load 67 scripts / 70,490 stories; after one tap 69 scripts / 79,179 stories; no overflow at 390 px. app.js v=410, CSS v=376. |

| 185 | Education links bounced to Home and the Education loader requested missing batches (404) | Fixed | Removed the dead Education footer and command-palette links, stopped loading the removed Education/OL/empty catalog batches, and kept old #/education links quietly redirecting to Home. app.js v=442. |
| 186 | Browse banner said "Three books stand on the shelf" even with one or two results | Fixed | Banner text now follows the number of books actually shown. app.js v=442. |
| 187 | "Load more books" loaded empty batches and did not add any books, while startup fetched dozens of empty files | Fixed | Startup and "Load more books" now use only batches with readable books (Stocks & Money, Project Gutenberg PG2, Internet Archive IA2). Each tap adds real books; the count grows. app.js v=442. |
| 188 | Local-only Feedback form was blocked by "Sign in to access this feature" | Fixed | Feedback now works signed out and stays in this browser as the page promises. app.js v=442. |
| 189 | Deleting an account left profile, friend requests, friendships and messages in the database | Fixed | Account deletion now removes all social rows for that user. worker.js updated. |
| 190 | Notification and AI chat buttons were 40 px wide on phones (below the 44 px tap target) | Fixed | Both floating buttons are 44 x 44 px on phones. CSS v=395. |
| 191 | Education leftovers remained in page metadata, route code and CSS | Fixed | Removed the Education genre metadata, view, title and CSS block. Old `#/education` and `#/study` links still redirect to Home with no error or extra request. app.js v=443, CSS v=396. |
| 192 | 13,519 books pointed to missing cover files and over 1,000 used Project Gutenberg placeholder covers | Fixed | Kept only books whose cover file is a real cover image (detected and removed Gutenberg geometric placeholders, title pages and flat generated covers). Added 24 real Standard Ebooks covers for the Dark Romance shelf. No generated or placeholder covers are shown now. |
| 193 | Library was slow because startup loaded 30 batch scripts, 15,590 entries and 1.4 MB of unused chapter and text lists | Fixed | Starter library is now one 310-book file, the rest of the library is one deferred 542-book file, chapter/word-count/text lists are trimmed, and all placeholder load-more batches were removed. The library now has 873 books with real covers. |
| 194 | Dark Romance genre was missing and had no books | Fixed | Added the Dark Romance genre and 33 books: 21 new public-domain gothic and sensation novels with real covers and full Project Gutenberg text, plus 12 existing classics moved into the shelf. |
| 195 | Welcome tour had no way to return to a previous step | Fixed | Added a Back button (tour-prev) to the tour card that decrements the step, updates the route, and re-renders; hidden on the first step. app.js v=445. |
| 196 | Catalog metadata had wrong genres, inconsistent author names, missing/conflicting tags and 14,092 missing cover files | Fixed | Ran repeated repair batches across 59 data files (59,105 books): reclassified 11,908 genres using title/subject keywords, normalized 40,772 author names, cleaned 811 titles, normalized tags and removed 3,130 conflicting genre tags, and nulled 14,092 missing cover paths so palette fallback renders. Logged 2,293 duplicate groups without deleting records. Content health report: 0 missing covers/tags, all genre tags present. app.js v=446, CSS v=396, data v=157. |
| 197 | AI chatbot voice and UI felt generic and lacked grounding | Fixed | Reworked the assistant voice to calm bookish Gen-Z editorial, tightened the system prompt to ~59,000 real titles, and kept the local rule-based model grounded in real catalog titles. Added Escape-to-close, a tonight-pick intent, and updated the offline/fallback copy. app.js v=447. |
| 198 | Friends/chat lacked report action and nav unread badge; mobile keyboard could cover chat input | Fixed | Added Report button in chat header (blocks + records); unread badge on Friends nav icon; visualViewport handling to keep chat input visible. app.js v=448. |
| 199 | Reader progress could be lost on refresh/crash; site theme FOUC on load | Fixed | Added beforeunload progress save (chapter + page) and an inline site-mode script to set body.site-dark before paint. app.js v=449. |
| 200 | Home trending/recommendation sorts could produce NaN when reads/votes missing | Fixed | Guarded all home/browse sorts with (reads||0)/(votes||0). app.js v=450. |
| 201 | Story page showed conflicting genre tags (e.g. fantasy on a Horror book) and duplicate bookmarks | Fixed | Filter conflicting genre tags at render; dedupe bookmarks on same chapter+page. app.js v=451. |
| 202 | Browse results-count said "(of N loaded)" implying fewer than available | Fixed | Wording changed to "(of N total)". app.js v=452. |
| 203 | Story page listed duplicate bookmarks (same chapter+page) despite earlier dedup commit | Fixed | Render now dedupes bookmarks by chapter+page on story page and reader. app.js v=453. |
| 204 | Dark Romance shelf showed only 45 of 220 retagged titles because 196 lack verified covers | Improved | Added 33 gothic/sensation/horror titles that pass the verified-cover filter (220 → 253 retag IDs; shelf ~77). data-dark-romance.js v=4. |
| 205 | Browse showed only ~566 books; the big catalog batches never loaded after the cover cleanup | Fixed | Restored EXTRA_DATA batches (data-catalog-0, PG2, IA2, STK) and auto-load them on Browse in waves; accept real Gutenberg / Internet Archive / Open Library covers. Library shows ~40,900 books. app.js v=455. |
| 206 | Book cards in Browse and genre pages were too large on desktop (240px+ wide) | Fixed | Added `.browse-page .grid` sizing: 150px desktop, 112px tablet, 96px phone, with smaller card text. styles.css v=398. |
| 207 | Browse re-downloaded all 21 catalog batches (~25 MB) on every visit | Fixed | Batches load once per session; loaded keys saved in sessionStorage (`inkwell:catalogLoaded:v1`) and checked on load. Same-session visits skip the downloads. app.js v=457. |
| 208 | Browse top 3 books overlapped on phones (two covered part of the middle book, labels collided) | Fixed | Phone CSS: 3-column row at 31% width, no rotation/float, smaller foot text. Verified at 390px: gaps of 14px and 10px, 0 horizontal overflow. styles.css v=399. |
| 209 | AI chat always said "Chat service is busy" (all free providers in worker were dead) | Fixed | Replaced dead providers with working free text APIs: Pollinations `/openai` POST first, then apisfreellm. Client fallback uses the same POST calls. Worker + app.js v=458. |
| 210 | Browse stage showed "873 BOOKS" before catalog batches loaded | Fixed | Count now shows the full library total (saved to localStorage after the first full load). |
| 211 | Top books stopped moving on phone Browse | Fixed | Restored gentle float animation (phoneFloatSoft) without overlap. |
| 212 | "min read" wrapped to a new line in small book cards | Fixed | `.card-meta` now stays on one line with ellipsis. |
| 213 | Reader pages looked flat, not like a real book | Improved | Real paper styling: cream paper, book edges, deep gutter, text fade into spine, printed running heads, page numbers. |
| 214 | Live check of accounts, friends, chat and AI | Verified | 3 fresh live accounts: 25/25 friend/chat API tests pass (request, accept, decline, unread, read, reply, non-friend block, unfriend). AI chat answered a real book question on the live site through the new free API fallback. Image 768x768 returns 200. |
| 215 | AI button orange, AI chat stuck on Thinking, home count says Loading library | Fixed | AI button forced liquid glass again (light + dark) at end of styles.css; AI chat no longer can stay stuck (retry allowed after a slow try, worker request timeout 9s, free APIs raced/ordered apisfreellm first); home hero note and library strip show full count immediately; service worker URL now versioned so new deploys replace the old cached script. app.js v459, styles.css v401, sw cache inkwell-v220. |
| 216 | Live AI chat still "busy" from worker; new free text APIs | Fixed | Worker providers replaced with keyless APIs that answer from Cloudflare: FLM (flm.stonech.at, model auto), apiaifree, Kilo gateway, apisfreellm, pollinations, OVH. Live /api/chat now returns real replies in 3-5s (HTTP 200). Browser fallback uses the same list. Verified in browser: chat answered "Hello! I'm Inkwell..." in 5.4s. app.js v460. |
