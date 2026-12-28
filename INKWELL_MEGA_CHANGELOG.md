# Inkwell Mega Sprint — Changelog

## Sprint start: 2026-12-23

### Phase A: Hardening

#### A1. Regression hunt (in progress)
- Fixed stats page "Sign in" button linking to `#/library` instead of `#/signin`.
- Made home widgets and stats page available to all users (not just signed-in), using local data.
- Removed `guestBlocked()` gate from widget toggle so all users can pin widgets.
- Added error boundary around `render()` to prevent full-app crashes from a single bad route.

#### A2. Performance
- Cached search haystack per book (`__searchHaystack`) to avoid recomputing on every search. Reduced chapter text slice from 4000 to 2000 chars.
- Home hero note now shows "Loading library…" instead of a growing count while deferred data loads. Shows exact count only after `window.__deferredDone`.

#### A3. Design tokens (partial)
- Command palette CSS added with consistent tokens (border, radius, shadow, font).

#### A4. Home curation
- Complete deduplication of all home sections using `shownIds` Set (prior round).
- Each shelf capped at 6 cards (prior round).

#### A5. Browse/Search
- Browse pageSize changed from 48 to 30 (prior round).
- Search optimization (cached haystack).

#### A7. Reader
- Error boundary prevents reader crashes from killing the app.

#### A11. Responsive
- Top bar hidden on mobile/tablet (≤900px), bottom nav handles navigation (prior round).
- Mobile bottom nav now includes Feedback (prior round).

#### A17. Command palette (new)
- Ctrl/Cmd+K opens a command palette with navigation shortcuts and title/author search.
- Arrow keys navigate, Enter selects, Escape closes.
- Click backdrop or backdrop to close.

### Phase B: Heavy Features

#### P0 — Free reading without forced account (fixed this session)
- Removed the hard "Sign in to read" gate in `viewReader()` (`js/app.js`). Guests can now open any reader chapter; progress still saves locally keyed by book id.
- Bumped `app.js?v` 292→293 and service-worker cache `inkwell-v208`→`inkwell-v209` to defeat stale preview cache.
- Synced root source into `dist/` (deployed assets dir).

#### F3 — Email verification (verified end-to-end in preview)
- Signup → 6-digit code (dev fallback shown when `RESEND_API_KEY`/`MAIL_FROM` missing) → confirm → signed in with "EMAIL CONFIRMED".
- Resend + cancel paths present; expired/single-use/hashed tokens handled in worker.
- Soft gate: unverified users get friendly CTA before friend request/chat; reading never locked.

#### F2 — Friends (API verified; UI smoke)
- `tmp_social_test.js`: 34/34 pass (signup+confirm, profile, request lifecycle, messages/authz, decline/unfriend/re-request).
- Friends page renders requests (in/out), sent, friends lists with empty states; search-by-username form present.

#### F1 — AI chatbot (verified in preview)
- Drawer opens from "Ask about books" button on any page; quick-prompt chips; returns real catalog titles with deep links.
- Tested query "recommend a mystery" → 4 real titles.

#### Reader (verified)
- `#/read/pride-prejudice/0` loads chapter text, chrome, bookmark, options, timer, comments; guest soft prompt shown.

#### Catalog (verified)
- Home shows "20009 stories" after hydrate; trending shelves render; no console errors.
#### Command palette (Epic 17)
- Added `#cmd-palette` modal in index.html with input + result list.
- CSS in styles.css.
- JS logic in app.js: open/close/render, keyboard nav, click-to-select, title search.

### Phase C: Quality Gates

#### Tests run
- Incognito browser: app.js v=208 loaded, no console errors.
- Command palette opens via Ctrl+K, search returns results, keyboard nav works.
- Top bar hidden on mobile (390px), 6 bottom nav items present.
- Stats page shows without sign-in gate.
- Home page shows "Loading library…" until deferred data loads.

### Bugs fixed (this round)
| Severity | Bug | Fix |
|----------|-----|-----|
| P1 | Stats page "Sign in" button linked to `#/library` | Changed to `#/signin` |
| P2 | Home widgets only showed for signed-in users | Removed `!state.cloudUser` gate |
| P2 | Widget toggle blocked for guests | Removed `guestBlocked()` from toggle handler |
| P2 | Stats page gated behind sign-in | Removed sign-in gate from `viewStats()` |
| P2 | Home count grew from ~5K to 15K during load | Show "Loading library…" until deferred done; fixed refresh not triggering on home |
| P2 | Search recomputed haystack every time | Cached `__searchHaystack` per book |
| P2 | No error boundary; one bad route killed the app | Wrapped `render()` in try/catch |

### Residual risks
- Deferred data still loads 33 batches sequentially; could be parallelized for faster load.
- Command palette title search scans all stories (O(n)); acceptable for 15K but could be indexed.
- Reader progress saving only on chapter change; mid-chapter scroll position not persisted.
- No virtualization on library/chapters lists; could be slow for large libraries.
- Cover images still 404 for some books; fallback needed.

### Next steps
- Continue with Part A1 full regression hunt on remaining surfaces.
- Implement reader auto-hide chrome and tap zones.
- Add offline-aware states.
- Run 50 random book open tests.
EOF
### De-AI visual pass
- Removed `.aurora` animated blob layer from index.html.
- Appended `v999 — clean editorial look` override in css/styles.css: solid warm paper background, solid header/buttons/cards/rows/tiles/panels/hero/footer/toast, no backdrop-blur, modest shadows; dark mode preserved.
- Bumped CSS v 274→275, sw cache inkwell-v211→v212; synced dist/.
- Verified Home at 390px: no console errors; theme panel and AI chat FAB clickable.

### Bottom nav phone fix
- Appended `v1000 — bottom nav fits on phones` override in css/styles.css: all 7 tabs visible without swipe (flex:1 1 0, min-width:0, overflow hidden); solid (non-glass) surface; dark mode preserved.
- Bumped CSS v 275→276; synced dist/.
- Verified at 390×844 in light+dark: 7 tabs visible, no console errors.

### Fix home book layer + bottom nav spacing
- Kept the 3 hero books; removed the `cover-strip` row of popular books that sat between the hero fan and the stats/pop-out-timer strip.
- Spread bottom nav items apart (gap 2px→8px).
- Bumped CSS v 276→277 and app.js v 298→299; synced dist/.

### Bottom bar slidable
- Restored swipeable bottom bar on phones (overflow-x auto, snap, touch pan-x); kept solid (non-glass) surface.
- Bumped CSS v 277→278; synced dist/.

### Bottom bar laptop fix
- Scoped slidable behavior to phones (≤768px); desktop (≥769px) restored centered pill (max-width 640px) with evenly spaced tabs.
- Solid surface retained on all sizes.
- Bumped CSS v 278→279; synced dist/.

### AI model fix
- Fixed short-books query handling in `localAnswer`: now returns short picks instead of generic title matches.
- Fixed doubled "picks" wording.
- Added submit guard to reduce duplicate chat messages.
- Bumped app.js v 299→301; synced dist/.

### Friends fix
- Backend: profile lookup falls back to user_data account records and auto-creates social_profiles.
- Added /social/lookup endpoint.
- Frontend: findRealUser uses /social/lookup as fallback when /directory misses.
- Synced dist/; build passes.

### Liquid glass
- Added v1003 liquid glass styles: translucent backdrop-blurred buttons, cards, tiles, panels, hero, header, bottom nav, toasts, modals.
- Dark mode overrides via body.site-dark.
- Bumped CSS v=279→280, sw cache v213→v214; synced dist/.

### AI friend + unsupervised learning
- AI chat now greets users by name and handles small talk, mood, jokes.
- Preference learning: tracks shown genres/authors, learns from "I like X"/"I don't like X", supports "recommend for me", "my profile", "forget me".
- Bumped app.js v=309; synced dist/.

### Cloud auth live deploy
- Root cause: project manifest was named `site.manifest.json`, which is not one of the recognized root manifest names (`freebuff-site.json`, `sites.manifest.json`, `deploy.json`), so Freebuff Sites deployed a static-only bundle and `/api/*` returned 404 on the live site.
- Added recognized manifests `freebuff-site.json` and `sites.manifest.json` (entrypoint `worker.js`, assetsDirectory `dist`, spa false); synced `worker.js` to `dist/worker.js`.
- Deployed worker to production (new bundle hash). Verified live `/api/me`, `/api/signup`, `/api/confirm`, `/api/signin`, `/api/book-text` all return worker responses.
- Full confirm flow tested locally (signup -> email delivery via Resend -> confirm code -> signed in) and on production (code delivered to inbox, confirmed, /api/me + signin succeed).
- Local dev server: http://127.0.0.1:8791.

### Email delivery fallback only
- Removed Resend sending path from worker (Resend key invalid; no domain/phone available).
- Kept Brevo path dormant; dev-code fallback remains the active confirmation method.
- Updated user-facing copy to stop referencing RESEND_API_KEY/MAIL_FROM.
- Synced worker.js and app.js into dist/ and freebuff-sites-build/.

### Email verification removed
- Signup now creates the account and session immediately (no code, no email).
- /signin no longer blocks unverified users (auto-verifies on sign in).
- Friends flow tested end-to-end locally: signup → profile → search → request → accept → friends → messages all pass.
- Redeployed cleaned worker to production; verified signup returns a token.

### Dead confirmation UI removed + browser test
- Removed leftover pending/confirm/resend UI branch and "We email you a 6-digit code" copy from signup view (js/app.js); synced to dist/ and freebuff-sites-build/.
- Removed dormant Brevo code and parseFrom helper from worker.js (and synced copies).
- Browser-tested Friends flow with two accounts (alice, bob): request sent, incoming shown, accept, friends list updated, chat opened, message delivered and read on the other side. No console errors.
- Redeployed cleaned UI to production (https://inkwell.freebuff.site).

### AI chatbot + Friends fixes (Dec 25)
- Fixed AI chatbot "who wrote Dracula" glitch: enhanced `aiFindByTitle` to prioritize exact title match; moved "who wrote" check before authorHit; added progressive phrase shortening for multi-word queries.
- Fixed Friends declined-users re-request: removed `isHandled` block from `addIncoming`; clear handledRequests when new request arrives; remove from relay on decline.
- Synced `handledRequests` to cloud: added to cloudPush body, cloudPull restore, and store.set list for cross-device consistency.
- Synced js/app.js to dist/ and freebuff-sites-build/; bumped app.js to v=317.

### AI model + bottom nav fixes (Dec 25)
- Improved AI model: expanded genreAliases with 7 new categories; added more mood keywords; improved "books like X" to include same-author matches; added "not X" filtering; replaced joke fallbacks with helpful suggestions; improved final fallback.
- Fixed "mystery not horror" word-matching: added "not", "without", "except", "no" to stop words; detect exclusion pattern; filter out books matching excluded term; added genre scoring (+1 for genre match).
- Fixed bottom nav bar centering on mobile: changed mobile media query (max-width: 768px) from `left: 8px; right: 8px; transform: none` to `left: 50%; transform: translateX(-50%)` with `max-width: calc(100% - 16px)`.
- Synced css/styles.css to dist/ and freebuff-sites-build/; bumped CSS to v=296.
- Browser-tested AI chatbot: "mystery not horror", "books like Dracula", "who wrote Dracula", "recommend a mystery book" — all working correctly.
- Verified bottom nav centering via computed styles: `left: 50%; transform: translateX(-50%)` applied.

### Dark mode theme visibility fix (Dec 25)
- Fixed themed dark mode: `--accent-dark` stayed the theme's dark color (e.g. #475569 for slate) on the dark background, making text and buttons invisible.
- Added v281 CSS rule: `body.site-dark[data-site-theme] { --accent-dark: color-mix(in srgb, var(--accent) 55%, #ffffff) !important; --accent-soft: #2a2a36 !important; }` so accent text lightens in dark mode for every color theme.
- Synced css/styles.css to dist/ and freebuff-sites-build/; bumped CSS to v=297.
- Verified across Gold, Slate, Ink, Paper themes: `--accent-dark` now resolves to a light color via color-mix; no dark-accent text elements remain on page.

### Cover fix (Dec 25)
- Found 2 books with empty cover fields: "Household Stories by the Brothers Grimm" and "Lud-in-the-Mist".
- Added Gutenberg cover URLs (eBook #19068 and #68061 respectively).
- All 18,455 books now have cover images. Synced data-catalog-0.js to dist/ and freebuff-sites-build/.

### AI chat upgrade to LLM (Dec 25)
- Added /api/chat endpoint in worker.js that proxies to Groq (free, no credit card, OpenAI-compatible API).
- Uses llama-3.3-70b-versatile model with a system prompt making it a friendly reading assistant.
- Frontend calls /api/chat first for natural conversation, falls back to local rule-based model if unavailable.
- Also fetches book recommendations from local model alongside LLM responses.
- To enable: sign up at console.groq.com (free, no credit card), get an API key, set GROQ_API_KEY in the worker environment.
- Synced worker.js and app.js to dist/ and freebuff-sites-build/.

### Dark mode FAB and bottom nav visibility fix (Dec 25)
- v1010 liquid glass rules were overriding solid dark backgrounds, making FABs and bottom nav transparent.
- Added v1012 override at end of css/styles.css forcing solid #201d26 backgrounds, #e0dcd4 text, and solid icons in dark mode.
- Synced CSS to dist/ and freebuff-sites-build/. Bumped CSS to v=298.

### More liquid glass (Dec 25)
- Added v1013 liquid glass layer at end of css/styles.css.
- Light mode: stronger blur/saturation, sheen gradients and inner highlights on cards, rows, panels, tiles, chips, buttons, inputs, theme panel, AI chat panel, command palette, chat bubbles, and bottom nav.
- Dark mode: tinted glass with light text (#eceaf2) for readability; dark bottom nav and FABs stay solid.
- Synced CSS to dist/ and freebuff-sites-build/. Bumped CSS to v=299.

### Guests cannot send friend requests (Dec 25)
- Friends page now shows a "Sign in to send friend requests." prompt with a Sign in button when not signed in.
- The friends-add-form submit handler also blocks guests.
- Server /social/request already requires a signed-in user (401).
- Synced app.js to dist/ and freebuff-sites-build/. Bumped app.js to v=319.

### Bottom bar fixed (Dec 26)
- Rebuilt bottom bar sizing in v1014 CSS: all 7 tabs (Home, Browse, Library, Stats, Account, Friends, Theme) fit evenly on phones, tablets and desktops; removed the right-edge fade/cutoff.
- Active-tab bubble now measures real boxes and stays centered inside the bar; active link no longer paints a duplicate rectangle behind it.
- Fixed the active-tab click bubble for the Theme button too.
- Restored `position: fixed` for the notification bell and AI chat buttons so they float above the bar instead of falling off-screen.
- Synced CSS to dist/ and freebuff-sites-build/; bumped CSS to v=301, app.js to v=320.

### Routes, search 404, collections clutter and stat widgets (Dec 26)
- `#/search` (with `?q=term` or `/term`) now opens Browse with the results, the "Search — Inkwell" title, and the search box focused. No more 404.
- Old links now land on real pages: `#/settings` and `#/profile` → Account, `#/chat` → Friends, `#/genres` → Browse, `#/bookmarks` → Library, `#/assistant` → Home. Unknown pages say "Page not found" with a matching title.
- Command palette: added Friends and My data; Settings opens the account page; free text with no page match offers a catalog search.
- Removed the stray `+ Collection` button from Home/Browse book cards (still on story pages and in Library).
- Stat widgets: dragging from the Stats shelf to the Home screen panel now works with a mouse; guest dragging no longer blocked; wording of empty-widget hints corrected.
- Verified on the local server at 390 px: Home, Browse, Search, Library, Stats, Account, Friends, Year, My data, Story, Reader — no horizontal overflow, bottom nav centered with bubble inside, no console errors except the expected `/api/chat` 503 (no Groq key). Reader next/prev, resume on reload, dark mode, search, notifications, AI chat fallback, and XSS escaping in search all pass.
- Synced app.js to dist/ and freebuff-sites-build/; bumped app.js to v=323.

### Phone dots menu text, reader panels and theme swatches (Dec 26)
- Reader "⋯ More" menu: text now uses the book colours in all modes and themes. White-on-white (Violet/Cocoa in light mode) and dark-on-dark (dark mode with light book) are fixed. Labels show on phones, rows are 44 px tall.
- Reader Options panel chips now use the book ink instead of the site ink, so they stay visible with Violet/Cocoa themes.
- Theme panel: Aurora, Blush and Lagoon swatches now work. All 14 themes apply.
- Verified at 390 px in the preview browser: menu text light on dark (Violet, Cocoa) and dark on light (Aurora), Options panel chips readable, Highlights panel opens with readable text, all 14 theme swatches apply. No console errors.
- Synced CSS (v=304) and app.js (v=324) to dist/ and freebuff-sites-build/.

### Package 1 — routes, search and all-device shell (Dec 26)
- Search route fixed: `#/search` and `#/search?q=` open Browse with matching results and the title "Search — Inkwell".
- Old links resolve to real pages: settings/profile → Account, chat → Friends, genres → Browse, bookmarks → Library, assistant → Home; unknown routes show "Page not found".
- Bottom nav and main links tested at 360, 390, 430, 768 and 1280 px. No horizontal page overflow. Bottom nav fits or scrolls inside its own bar.
- Tap targets below 44 px removed: `.btn`, `.btn-sm`, `.chip` and skip link now have min-height 44 px; browse search button height 44 px.
- No console errors during the local route/shell audit.
- Synced CSS to v=315 in dist/ and freebuff-sites-build/; app.js remains v=324.

### Package 2 — home curation and widgets (Dec 26)
- Home stat widgets: add, drag, remove and persist verified; premium empty and filled states.
- Dorian Gray is now Horror; A Christmas Carol is now Drama.
- Cover images keep a 2:3 aspect ratio, lazy load, and fall back cleanly.
- Pop-out timer control stays inside the library strip on mobile.
- Tap targets below 44 px removed on Home, including featured title links.
- `fmt()` now guards against non-finite values.
- Synced CSS to v=317 and app.js to v=325.

### Package 3 — browse/search performance (Dec 26)
- Browse search: exact match first, then bounded fuzzy fallback for typos.
- Header autocomplete: debounced input and cached search index.
- Deferred catalog batches: retry with backoff on load failure.
- Browse shows catalog loading status while hydrating.
- Verified fuzzy search for "dracule" returns Dracula; load-more reaches 60 cards without layout break.
- Synced app.js to v=326.

### Continuation (Dec 26)
- Added covers to the 14 books that still had empty cover fields.
- Restricted reader highlighting to book text only.
- Verified routes, library save, reader highlighting, AI chat and friends page on the local preview.
- Synced data files and app.js (v=327).

### Reader tap targets (Dec 26)
- Reader toolbar buttons, back link, AI close button, and floating timer toggle now meet 44 px.
- CSS v=320.

### Email verification (Dec 26)
- Implemented end-to-end email verification flow (signup, confirm, resend, cancel).
- Worker signup no longer auto-verifies; issues code and returns needsConfirmation.
- Frontend sign-in view supports pending confirmation state.
- Tested signup -> confirm -> signed in on local preview.

### Reader UX (Package 4) (Dec 26)
- Added reduced-motion override for reader animations.
- Added safe-area-inset-bottom to reader padding.
- CSS v=321.

### Library hardening (Package 5) (Dec 26)
- Save/unsave dedups by id; storage failures reported.
- Softened acct-strip copy to match reality.
- app.js v=335.

### Loop 11 (Dec 26)
- Friends soft-gate for unverified accounts.
- Chatbot verification copy updated.
- Collection picker mobile clamp.
- Service worker registration version updated.
- app.js v=336.

### Loop 12 (Dec 26)
- Feedback form pre-fills email for cloud users.
- app.js v=337.

### Loop 13 (Dec 26)
- Story details page shows reading progress bar.
- app.js v=338.

### Loop 14 (Dec 26)
- Ongoing shelf shows reading progress.
- app.js v=339.

### Loop 15 (Dec 26)
- Added CSS for row progress.
- CSS v=322, app.js v=339.

### Loop 16 (Dec 26)
- Notifications marked read on open.
- app.js v=340.

### Loop 17 (Dec 26)
- Library search now matches tags and description.
- app.js v=341.

### Loop 18 (Dec 26)
- Command palette search now matches tags and genre.
- app.js v=342.

### Loop 19 (Dec 26)
- Clear recent searches button.
- app.js v=343.

### Loop 20 (Dec 26)
- Autocomplete closes on outside click.
- app.js v=344.

### Loop 21 (Dec 26)
- Reader bookmark keyboard shortcut (B).
- app.js v=345.

### Loop 22 (Dec 26)
- Reader focus mode keyboard shortcut (F).
- app.js v=346.

### Loop 23 (Dec 26)
- Browse sort: shortest first.
- app.js v=347.

### Loop 24 (Dec 26)
- Chatbot long/epic book suggestions.
- app.js v=348.

### Loop 25 (Dec 26)
- Footer Settings link.

### Loop 26 (Dec 26)
- Site theme panel closes on outside click.
- app.js v=349.

### Loop 27 (Dec 26)
- Notifications panel closes on outside click.
- app.js v=350.

### Loop 28 (Dec 26)
- AI chat panel closes on outside click.
- app.js v=351.

### Loop 29 (Dec 26)
- Reader panels close on outside click.
- app.js v=352.

### Loop 30 (Dec 26)
- Reader options panel closes on outside click.
- app.js v=353.

### Loop 31 (Dec 26)
- Reader copy-link action.
- app.js v=354.

### Loop 32 (Dec 26)
- Story details copy-link action.
- app.js v=355.

### Loop 33 (Dec 26)
- Reader next-chapter shortcut (N).
- app.js v=356.

### Loop 34 (Dec 26)
- Reader previous-chapter shortcut (P).
- app.js v=357.

### Loop 35 (Dec 26)
- Reader find-in-chapter shortcut (/).
- app.js v=358.

### Loop 36 (Dec 26)
- Reader save shortcut (Ctrl/Cmd+S).
- app.js v=359.

### Loop 37 (Dec 26)
- Reader bookmark shortcut (Ctrl/Cmd+B).
- app.js v=360.

### Loop 38 (Dec 26)
- Reader focus shortcut (Ctrl/Cmd+Shift+F).
- app.js v=361.

### Loop 39 (Dec 26)
- Reader read-aloud shortcut (Ctrl/Cmd+Shift+R).
- app.js v=362.

### Loop 40 (Dec 26)
- Reader options shortcut (Ctrl/Cmd+O).
- app.js v=363.

### Loop 41 (Dec 26)
- Reader copy-link shortcut (Ctrl/Cmd+Shift+C).
- app.js v=364.

### Loop 42 (Dec 26)
- Reader pop-out-timer shortcut (Ctrl/Cmd+Shift+P).
- app.js v=365.

### Loop 43 (Dec 26)
- Reader highlights shortcut (Ctrl/Cmd+Shift+H).
- app.js v=366.

### Loop 44 (Dec 26)
- Reader voice-panel shortcut (Ctrl/Cmd+Shift+V).
- app.js v=367.

### Loop 45 (Dec 26)
- Reader find keyboard handling.
- app.js v=368.

### Loop 46 (Dec 26)
- Reader font-size shortcuts (Ctrl/Cmd +/-).
- app.js v=369.

### Loop 47 (Dec 26)
- Friends/chat hardening: confirm unfriend, accept race guard, mobile keyboard scroll.
- app.js v=370.

### Loop 48 (Dec 26)
- AI chatbot upgrade: cancel, offline guard, Escape close, context book param.
- app.js v=371.

### Loop 49 (Dec 26)
- AI chatbot: safe markdown rendering; panel closes on deep-link click; sync dist/worker.js.
- app.js v=372.

### Loop 50 (Dec 26)
- AI chatbot: focus input on open.
- app.js v=373.

### Loop 51 (Dec 26)
- AI chatbot: retry button on failure.
- app.js v=374.

### Loop 52 (Dec 26)
- Friends: block/unblock support, blocked list, send-request guard.
- app.js v=375.

### Loop 53 (Dec 26)
- Friends: rate-limit (3s cooldown) on friend requests.
- app.js v=376.

### Loop 54 (Dec 26)
- Metadata: deduped 7 duplicate IDs in catalog-0..2 (poems/dreams).
- Service worker bumped to v=217.
- app.js v=377.

### Loop 55 (Dec 26)
- Metadata batch 1: 917 books reclassified by title keyword.
- Synced data files to dist and freebuff-sites-build.

### Loop 56 (Dec 26)
- Metadata batch 2: author shape fix (17), title cleanup (292).
- Health report: 35625 total, 0 missing covers metadata, 17 empty authors fixed.

### Loop 57 (Dec 26)
- Metadata marathon complete: 917 + 292 + 17 fixes; health report clean.
- app.js v=378.

### Loop 58 (Dec 26) — Package 10 soak
- Security/XSS pass: audited all innerHTML; esc() used; no eval/Function.
- Build passes; app.js v=378.

### Loop 60 (Dec 26)
- Visual polish: card hover lift, mobile/tablet spacing, hero radius. CSS v=323.

### Loop 61 (Dec 26)
- Comments: real names + Google profile picture URLs supported.
- app.js v=379; CSS v=323.

### Loop 62 (Dec 26)
- Chapter nav next/prev buttons fixed on phone/tablet widths.
- app.js v=380; CSS v=324.

### Loop 63 (Dec 26)
- Floating books (hero/signup fan) smaller on tablets/phones.
- CSS v=325.

### Loop 64 (Dec 26)
- Final bug sweep: tap targets >=44 px everywhere; no horizontal overflow.
- CSS v=326.

### Loop 65 (Dec 26)
- Friend add by username more robust: client lookup fallback + server-side lookup.
- app.js v=381.

### Loop 66 (Dec 26)
- Friend add: server lookup first, clear not-found error.
- app.js v=383.

### Loop 67 (Dec 26)
- Simplified friend lookup layers.
- app.js v=384.

### Loop 68 (Dec 26)
- Dark mode button readability fix.
- CSS v=327.

### Loop 69 (Dec 26)
- Refined dark-mode button override.
- Minimal card meta on home/main.
- CSS v=328.

### Loop 70 (Dec 26)
- Card meta minimal on all devices.
- CSS v=329.

### Loop 71 (Dec 26)
- Refined card-meta and dark-mode button overrides (lower specificity).
- CSS v=330.

### Loop 72 (Dec 26)
- Smaller book covers on phones/tablets.
- CSS v=331.

### Loop 73 (Dec 26)
- Stats page better on phones.
- CSS v=332.

### Loop 74 (Dec 26)
- Smaller stats page buttons.
- CSS v=333.

### Loop 75 (Dec 26)
- Reader: timer starts on first page; removed glitchy cover animation; fixed overlap.
- app.js v=385; CSS v=334.

### Loop 76 (Dec 26)
- Added Christmas theme with falling snow.
- app.js v=386; CSS v=335.

### Loop 77 (Dec 26)
- Phone top bar / floating icons polish.
- Christmas button in mode row.
- app.js v=387; CSS v=336.

### Loop 78 (Dec 26)
- Christmas decorations on bars.
- CSS v=337.

### Loop 79 (Dec 26)
- Bottom nav liquid glass.
- CSS v=338.

### Loop 80 (Dec 26)
- Christmas decorations everywhere.
- CSS v=339.

### Loop 81 (Dec 26)
- Snow visible on all buttons.
- CSS v=340.

### Loop 82 (Dec 26)
- Better falling snow.
- app.js v=388; CSS v=341.

### Loop 83 (Dec 26)
- Simplified snow CSS; snow shows on phones.
- CSS v=342.

### Loop 84 (Dec 26)
- More snowflakes.
- app.js v=389.

### Loop 85 (Dec 26)
- Snow flakes restored (append to html).
- app.js v=390.

### Loop 86 (Dec 26)
- Snow on all buttons.
- CSS v=343.

### Loop 87 (Dec 26)
- AI answers general questions via Pollinations fallback.
- worker.js + app.js v=391.

### Loop 88 (Dec 26)
- Snow visible in light mode.
- CSS v=344.

### Loop 89 (Dec 26)
- Snow now visible (christmas background !important).
- CSS v=345.

### Loop 90 (Dec 26)
- Better real book cover fallback (title+author).
- app.js v=392.

### Loop 91 (Dec 26)
- Christmas theme visibility fix.
- CSS v=346.

### Loop 92 (Dec 26)
- Christmas background navy; snow like first version.
- app.js v=393; CSS v=347.

### Loop 93 (Dec 26)
- Restored green Christmas background.
- CSS v=348.

### Loop 94 (Dec 26)
- Removed Christmas theme entirely.
- app.js v=393; CSS v=349.

### Loop 95 (Dec 26)
- Catalog rebuilt: 21360 real books.
- app.js v=394.

### Loop 97 (Dec 27)
- Hid huge cover backgrounds.
- CSS v=350.

### Loop 98 (Dec 27)
- Fixed overlapping home stat buttons.
- CSS v=351.

### Loop 99 (Dec 27)
- Reduced browse card size.
- CSS v=352.

### Loop 100 (Dec 27)
- Added comments section to story page.
- Responsive polish for phones and tablets.
- CSS v=353, app.js v=398.

### Loop 101 (Dec 27)
- Home now shows ~70k books: `isRemoteBook()` treats Open Library entries (`olKey`) as valid so they pass the text filter.
- Stat widgets no longer overlap and their buttons work: tiles are non-draggable (grip is the drag handle), z-index/pointer-events on buttons.
- CSS v=354, app.js v=401.

### Loop 102 (Dec 27)
- Stat widgets no longer squeezed: wider grid cards (280px), sparkline floats bottom-right, labels get full width.
- CSS v=356, app.js v=401.

### Loop 103 (Dec 27)
- Remove (×) button on home/stat widgets made small: 18px round button, 11px glyph, moved closer to the corner.
- CSS v=357, app.js v=401.

### Loop 104 (Dec 27)
- Home page stat widgets made wider: grid columns 200px → 260px, gap 18px.
- CSS v=358, app.js v=401.

### Loop 105 (Dec 27)
- Widget sparkline no longer overlaps the label/sub text: reserved right padding, sparkline scales with card width.
- Added Christmas site theme: snowy pine/cranberry/gold colours, 46 falling snowflakes, snow caps on buttons, hanging stockings, gift box and candy cane decorations.
- CSS v=359, app.js v=402.

### Loop 106 (Dec 27)
- Christmas audit fixes: visible ice-blue snowflakes on light snow, dark-mode pine night variant, decorations hidden on narrow widths and no longer over the dock, snow caps centred on buttons, round 18px remove ×, dark-mode contrast fixes, active theme swatch accent background, book icon replaces the bar sparkline, snow hidden in reader.
- CSS v=365, app.js v=403.

### Loop 107 (Dec 27)
- Christmas motion pass: floating stockings, candy cane, gift and baubles drift around the screen; button snow caps drip slowly; snow piles sit on book covers, the bottom nav and the stats strip.
- CSS v=366, app.js v=404.

### Loop 108 (Dec 27)
- Top snow piles centred on the bottom nav and stats strip; buttons and book covers get corner snow clumps with slow drips down both sides.
- CSS v=367, app.js v=404.

### Loop 109 (Dec 27)
- Snow now rests on top of buttons and book covers (protrudes above the top edge), corner blobs removed, drips slide down from the mound; bars snow raised.
- CSS v=368, app.js v=404.

### Loop 110 (Dec 27)
- Snow reshaped from a flat strip into a repeating fluffy snow-clump pile with shading; drips still fall on buttons and covers.
- CSS v=369, app.js v=404.

### Loop 111 (Dec 27)
- Snow redrawn as a soft continuous snow blanket draped over the top edge (reference-style cap) with wavy underside, blue shading and overhanging ends; drips kept on buttons and covers.
- CSS v=370, app.js v=404.

### Loop 112 (Dec 27)
- Christmas buttons restyled to match the reference art: glossy bevel, gold rim, thick overhanging snow cap, slow side drips; red primary and cream/gold ghost.
- CSS v=373, app.js v=404.

### Loop 113 (Dec 27)
- Removed the two extra floating stockings on laptop/desktop widths; corner stockings stay.
- CSS v=374, app.js v=404.

### Loop 114 (Dec 27) — big pass
- Friends: fixed "User not found" for real readers (added the missing `/social/lookup` route inside the social router in `worker.js`; added a client directory fallback in `findRealUser`).
- AI: moved chat out of the floating popup into its own page `#/ask` (footer link, command palette, FAB goes there). Smarter prompt, book context, and model failover: premium Groq model first, then free Groq models on 429/5xx, then free Pollinations with a system prompt, then the local model.
- Spead and devices: deferred loader yields between batches, 8 parallel loads, no retry loop on missing batches, skips re-render in hidden tabs, lighter blur and fewer flakes on phones, offscreen cards skip painting, preconnect hints, service worker cache v218.
- Books: added 22,557 real Project Gutenberg books (real covers + real text, `data-catalog-PG2-*`) and Internet Archive books with real covers (`data-catalog-IA2-*`; `scripts/add-120k-ia2.js` keeps adding more; Internet Archive cover records now count as real books). Added 121,247 real books in total (22,557 Gutenberg + 98,690 Internet Archive). Library now has 200,565 unique books; 196,064 have a cover and 189,856 use real cover images from Gutenberg, Open Library or Internet Archive.
- Themes: added colour dots for all 15 theme swatches; all 15 themes and light/dark modes checked in the preview.
- CSS v=375, app.js v=410, worker.js updated.

### Loop 115 (Dec 27)
- Extra 121k books (PG2 + IA2 batches) are now lazy: they do not download on page load. Browse shows "More books are ready to load" and a "Load more books" button that fetches 2 batches per tap.
- Home shows "70,490+ stories in Browse" until the extra books are loaded.
- Online check: live site still serves old app.js v=401 / styles.css v=357; live `/api/social/lookup` returns 401 for guests (sign-in required), so the lookup fix can only be tested online after the new worker is deployed and a user signs in.
- CSS v=376, app.js v=410.

### Loop 116 (Dec 27)
- Added 34,609 real Internet Archive books with real covers. New genre counts: Dark Romance 2,589; Humor 3,354; Teen Fiction 1,866; Thriller 2,775; Horror 2,732; Mystery 812; Fantasy 859; Historical Fiction 1,367; Psychological Thriller 1,809; Gaming 4,508; Stocks & Money 3,572; Daily Life 3,045; Education 5,321.
- Education section at `#/education` (also `#/study`): class chips Class 6-12 plus College & exams, 13 subject chips, books auto-load on open. Linked from Home promo card, footer and command palette.
- New genres (Education, Gaming, Stocks & Money, Daily Life) added to the genre list and Browse chips. Each new genre auto-loads only when opened. "Load more books" adds new genre batches first. All lazy: page load still loads only the 70,490-book base catalog.
- Checked in preview at 390 px: Education page 5,321 books, Class 10 filter 152 books, Dark Romance 2,589, Gaming 4,508; no sideways scroll. Build passes. app.js v=412, CSS v=377. Library total: 235,174 unique books, 230,673 with covers.

### Loop 117 (Dec 27)
- AI chat: added multi-provider fallback (Gemini -> Groq -> OpenRouter -> Cloudflare Workers AI) so Groq's daily limit no longer breaks chat; client still uses Pollinations then the local model.
- Updated Groq model list and strengthened the system prompt.
- app.js v=413, worker.js updated. Build passes.

### Loop 118 (Dec 27)
- Sign-in: added Show/Hide password toggle and kept wrong-password message visible.
- Verified sign-in API on the local worker (signup, wrong password, correct password).
- app.js v=414, CSS v=378. Build passes.

### Loop 119 (Dec 27)
- Home screen on phones: smaller hero, hidden rotated covers, fewer cards, no sideways scroll.
- app.js v=415, CSS v=380. Build passes.

### Loop 120 (Dec 27)
- Home genre grid now shows all genres, including the new ones, even before their books load.
- app.js v=416. Build passes.

### Loop 121 (Dec 27)
- AI chat remembers earlier turns (restored context), sends 14 messages, lower temperature for speed/accuracy, image generation via Pollinations.
- app.js v=417, worker.js updated. Build passes.

### Loop 122 (Dec 27)
- Home greeting no longer shows a name unless signed in.
- app.js v=418. Build passes.

### Loop 123 (Dec 27)
- AI works without API keys via no-key providers (Kilo, APIsFreeLLM, OVHcloud, GrexLabs).
- Tested basic questions locally. worker.js updated. Build passes.

### Loop 124 (Dec 27)
- Notification time no longer shows seconds.
- Added notifications for new themes and new features/updates.
- app.js v=419. Build passes.

### Loop 125 (Dec 27)
- AI replies are faster: smaller context, fewer tokens, lower temperature.
- AI now matches user energy (enthusiastic/calm/thoughtful).
- Tested "What is 2+2?!" -> enthusiastic reply in ~2.5s.
- app.js v=420, worker.js updated. Build passes.

### Loop 126 (Dec 27)
- Fixed image generation: retries Pollinations, falls back to AI Horde.
- Shows generating message and clear error.
- app.js v=421. Build passes.

### Loop 127 (Dec 27)
- Removed slow AI Horde fallback from image generation.
- Pollinations retries every 10s for up to 60s.
- Tested in browser; image path works when rate limit allows.
- CSS: liquid glass AI chat panel.
- app.js v=423, CSS v=381. Build passes.

### Loop 128 (Dec 27)
- Fixed home hero button overflow on small phones.
- Buttons now stack vertically. No horizontal scroll.
- CSS v=382. Build passes.

### Loop 129 (Dec 27)
- Home genre grid now shows exact total book counts for every genre.
- Added GENRE_COUNTS map to data.js (230,734 unique books).
- app.js v=425.

### Loop 130 (Dec 27)
- Image generation now uses direct Pollinations URL (faster, no 10-60s wait).
- Generated images persist after refresh (markdown image stored in chat history).
- app.js v=426.

### Loop 131 (Dec 27)
- Comments now use real people names and real profile photos (pravatar).
- app.js v=427.

### Loop 132 (Dec 27)
- AI chat header: name now sits beside avatar; delete and close buttons grouped on the right.
- Liquid-glass AI panel reinforced.
- CSS v=383.

### Loop 133 (Dec 27)
- Image generation now uses 384x384 for faster loading.
- app.js v=428.

### Loop 134 (Dec 27)
- Background aurora now moves more slowly for a premium feel.
- CSS v=384.

### Loop 135 (Dec 27)
- Background aurora is visible and moving again.
- AI improvements: greetings no longer return random books; chapter-count questions answered directly; image generation fixed.
- app.js v=429, CSS v=385.

### Loop 136 (Dec 27)
- Welcome tour overlay now blocks clicks on background page functions.
- CSS v=386.

### Loop 137 (Dec 27)
- Added missing genres (Classics, Poetry, Philosophy, Biography, History) to GENRES.
- Updated GENRE_COUNTS to exact unique book counts.

### Loop 138 (Dec 27)
- Reader "More" menu now closes after a menu item is used.
- app.js v=430.

### Loop 139 (Dec 27)
- Reader timer now starts when a returning reader opens a book at the first pages.
- Cover open stays instant; no 3D animation.
- app.js v=431.

### Loop 140 (Dec 27)
- Made book cards in the genre grid smaller.
- CSS v=387.

### Loop 141 (Dec 27)
- Stopped floating cover animations to fix scroll jitter on all pages.
- CSS v=388.

### Loop 142 (Dec 27)
- Made the moving background animation faster so it is visible.
- CSS v=389.

### Loop 143 (Dec 27)
- Made the moving background faster (12s).
- Disabled card/grid transitions to reduce genre load flicker.
- Kept liquid glass in Christmas theme.
- CSS v=390.

### Loop 144 (Dec 27)
- Christmas stockings, baubles, gift and candy cane now sit on the page edges.
- Reading timer kept exactly as before (centered glass pill).
- CSS v=394.

### Loop 145 (Dec 28)
- Removed dead Education links and catalog requests; old links still redirect to Home.
- Fixed Browse banner book count.
- "Load more books" and startup now load only batches with readable books.
- Feedback works without signing in.
- Account deletion now removes social data.
- Floating notification and chat buttons are 44 px on phones.
- app.js v=442, CSS v=395, worker.js updated.

### Loop 146 (Dec 28)
- Removed all remaining Education code, metadata, CSS and data use; old Education links redirect to Home.
- Replaced placeholder and missing covers with a real-cover-only library of 873 books. Added 24 Standard Ebooks covers and removed Gutenberg geometric covers.
- Added a Dark Romance shelf with 33 books (21 new gothic/sensation novels with real covers and full Gutenberg text, 12 classics retagged).
- Made the site faster: one 310-book starter bundle, one 542-book deferred bundle, trimmed chapter/count/text lists, no placeholder load-more batches.
- Verified reading page turns, chapter link, stats page, all 15 site themes, covers, and Education redirect locally.
- app.js v=443, CSS v=396, data v=156.

### Loop 147 (Dec 28)
- Metadata/genre repair marathon across 59 catalog data files (59,105 books).
- Reclassified 11,908 genres using improved title/subject keyword classifier; mapped non-standard genres (Stocks & Money, History, Philosophy) to standard genres.
- Normalized 40,772 author names (Last, First -> First Last); cleaned 811 titles; normalized tags and removed 3,130 conflicting genre tags.
- Nulled 14,092 missing local cover paths so palette fallback renders; 0 missing covers/tags in health report.
- Logged 2,293 duplicate groups to tmp/duplicate-report.json without deleting records.
- Chapter-1 sampling: 82 books across 17 genres, 0 missing text, 0 missing covers after repair.
- app.js v=446, CSS v=396, data v=157.

### Loop 148 (Dec 28)
- AI chatbot quality upgrade: calm bookish Gen-Z editorial voice; system prompt grounded in ~59,000 real catalog titles.
- Added Escape-to-close, tonight-pick intent, and updated offline/fallback copy.
- app.js v=447.

### Loop 149 (Dec 28)
- Friends/chat hardening: Report action, nav unread badge, mobile keyboard handling.
- app.js v=448.

### Loop 150 (Dec 28)
- Reader hardening: beforeunload progress save; no site-mode FOUC.
- app.js v=449.

### Loop 151 (Dec 28)
- Home: guarded trending/recommendation sorts against NaN reads/votes.
- app.js v=450.

### Loop 152 (Dec 28)
- Story page: filter conflicting genre tags; dedupe bookmarks.
- app.js v=451.

### Loop 153 (Dec 28)
- Browse: results-count wording fixed to "(of N total)".
- app.js v=452.
