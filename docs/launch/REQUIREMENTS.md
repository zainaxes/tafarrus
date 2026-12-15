# Taffarus release requirements

All 75 checks are mandatory. Priority indicates sequencing. Start with [the handoff](HANDOFF.md). Record results against a build, date, reviewer and evidence. A written requirement is never proof that it passed. A20 stays open until all other checks have passed on the same candidate and a human approves release.

## Scorecard

### A01 · Product originality

Product + research

Complete Listen → Study → Save → Resume across a recitation, lecture and book. Preserve position, reference, edition and language through a restart.

**Verify** — Usability recordings and state comparisons from two devices, including offline return.

### A02 · Islamic content ecosystem

Scholarly editorial lead

Audit every public collection and verification claim. Distinguish source text, commentary, translation and generated summaries. Provide traceable provenance, a correction route and a review record.

**Verify** — Catalog completeness report, reviewed examples per source family and an end-to-end correction test. Unreviewed items cannot carry a verified label.

### A03 · Brand identity

Design lead

Use the same mark, naming, navigation vocabulary and semantic colors across the app, installers, icons, documents, embeds, links and public pages. Keep the distinct paper reader.

**Verify** — Approved light and dark contact sheets, manifest inspection and live URL checks.

### A04 · Home screen

Discovery team

Offer a first useful action immediately, correct resume for returners and stable content during partial failure.

**Verify** — Fresh, returning, offline and interrupted sessions. Confirm the correct recording and saved position.

### A05 · Explore

Discovery + editorial

Use real content to lead each section. Test every category, collection, chart and mood for meaningful titles, valid links and playable inventory.

**Verify** — Editorial inventory and route tests including no artwork, duplicates and removed items.

### A06 · Search

Search team

Test English, Urdu, Arabic, Roman Urdu, typos, exact citations and ambiguous names. Require correct first result for every supported exact reference, no false empty state and at least 95% relevant top-three hits in each agreed non-exact query group.

**Verify** — Freeze a versioned, human-judged benchmark before tuning. Report each script and intent separately. Repeat under partial service failure.

### A07 · Audio player

Playback team

Use one playback session across mini, full and desktop players. Match transcript, lyrics or Mushaf to the content. Retain queue, rate and position through navigation, interruption and restart.

**Verify** — Record transport, headset, lock-screen and recovery tests. Resume within two seconds on seekable media and at the same reference for study.

### A08 · Clips

Media team

Make startup, buffering and recovery explicit. Preserve duration and audio. Every successful video export is a verified playable MP4 with only the Taffarus watermark added. No PNG or WebM fallback.

**Verify** — Inspect container, audio, sync and sampled frames on each supported system. Include uploaded video, missing codecs, canceled export and a 45-second catalog clip. A graceful error alone cannot pass a promised export.

### A09 · Tadabbur

Study team

Keep the shelf and reading identity. Restore position, language, theme and saved references across all study sections. Provide progress and manual recovery for recognition.

**Verify** — Navigate every hub destination, switch language, relaunch, return from search and confirm identical references.

### A10 · Quran reader

Study + scholarly reviewers

Keep the current passage readable with Arabic marks intact, even after resizing. Keep recitation, text, translation and Tafseer aligned.

**Verify** — Compare text against approved edition. Test first and last ayah, chapter transitions, enlarged fonts and the selected ayah after rotation.

### A11 · Hadith and Fiqh

Scholarly reviewers

Keep numbers, edition, grading attribution or school, translation and original page tied to the text through search, copy, sharing and return.

**Verify** — Editorial review and round-trip citation tests. Check ambiguous and unsupported results separately.

### A12 · Books

Library + editorial

Remove file names from display titles, supply an intentional cover fallback, show size and availability, preserve page, zoom, search and notes.

**Verify** — Test scans, large PDFs, slow links, offline reading, missing pages and interrupted transfers.

### A13 · Library

Library team

Use one model for saved, liked, followed, downloaded and queued items. Never lose guest material during sign-in or account switching.

**Verify** — Compare inventories before and after merge, offline edit, reconnect and two-device conflict. Confirm account separation.

### A14 · Creator Studio

Creator team

Keep anonymous users out of empty analytics. No synthetic activity. Make upload, moderation, rights, rejection, appeal and payout eligibility explicit.

**Verify** — Use authorized accounts with no data, real data, rejected submissions and payout restrictions. Reconcile displayed metrics with source events.

### A15 · Typography

Design + localization

Document a scale per script, real fallback fonts, line heights, numeric alignment, truncation policy and readable long titles. No clipped marks or inaccessible content at 200% enlargement.

**Verify** — Native-reader sign-off on Latin, Arabic, Urdu and mixed-script specimens in both themes. Check each additional supported language.

### A16 · Accessibility

Accessibility QA

Meet WCAG 2.2 AA on web. Require equivalent operability on installed apps. No nested actions, invisible focus or inaccessible dialogs. Target 44–48 logical units for frequent touch controls.

**Verify** — Automated reports plus keyboard, zoom, reduced motion, VoiceOver, TalkBack, NVDA and Linux screen-reader tests. Record labels, order, focus return and announcements.

### A17 · Loading and error states

Product engineering

Every data surface distinguishes loading, ready, partial, stale, offline, empty, permission denied and failed outcomes where applicable. Preserve input and offer recovery.

**Verify** — Inject timeout, offline, empty success, partial result, session expiry, denial and retry. Assert no false zero, data loss or duplicate mutation.

### A18 · Cross-screen consistency

Design systems

Inventory every route, sheet, menu, dialog and private surface. Establish reusable navigation, rows, cards, typography, icons, buttons, fields, confirmations and status patterns.

**Verify** — Map every surface to approved components and test examples. Review comparison images for both themes and responsive layouts.

### A19 · Micro-interactions

Interaction design

Define resting, hover, keyboard focus, pressed, selected, busy, disabled, success, error and undo states. Motion must be interruptible. Keep status legible without color, vibration or motion.

**Verify** — Record fast repeated taps, cancel, drag alternatives, disabled reasons, focus restoration, reduced motion and background transitions.

### A20 · Overall launch polish

Release lead

Every preceding requirement applies to the same candidate. No unresolved audit finding, untested required path, unexplained regression or failed mandatory pipeline. No undisclosed scope exclusion.

**Verify** — A signed release decision with build IDs, evidence index, owner sign-offs, outstanding risks, monitored rollout and tested rollback. This final decision requires human approval.

## Screen audit

### S01 · Home & returning listeners

Discovery · P1

Give returning users a single resume row with position, remaining time and source. Give newcomers one curated starting point and visible Listen and Read paths. Preserve available content during refresh. Test with no network and no history.

**Verify** — Reopen after a partial listen, then disconnect while refreshing. Verify the same item is still actionable.

Baseline location • `src/screens/HomeScreen.tsx:1146`

### S02 · Explore

Discovery · P1

Put one playable release above the fold, compress the section links, and move the waitlist below available content. Design a fallback cover with a short title, script-aware type and edition or speaker.

**Verify** — At phone width locate a playable release before the course signup. Remove its art and verify the fallback remains identifiable.

Baseline location • `src/screens/ExploreScreen.tsx:403`

### S03 · New releases

Discovery · P2

Give each card a title, one secondary attribution and a single play target. Put format and release date in a consistent metadata row. Preserve full names in the detail sheet.

**Verify** — Compare two releases from the same creator with long bilingual titles and no cover.

### S04 · Charts

Discovery · P2

Keep the last completed chart visible while changing filters. Show the selected scope, update time and a plain explanation of ranking. Never render an empty ranking as zero popularity.

**Verify** — Change region and period on slow internet. Ensure stale rankings cannot masquerade as the new chart.

Baseline location • `src/screens/ExploreScreen.tsx:135`

### S05 · Moods & genres

Discovery · P2

Let long labels wrap to two lines and allow each row to grow. Distinguish occasions from listening goals. Preserve the selected mood when returning from a track.

**Verify** — Inspect the longest occasion in both directions. Navigate away and back to the same shelf.

### S06 · Courses

Discovery · P2

Use “Get an email when courses open” and one sample syllabus if available. Only promise a release window that the team can stand behind. Test repeat signup and network failure.

**Verify** — Test a successful signup, a duplicate and a failed request in staging. Confirm the message reflects the actual result.

Baseline location • `src/pages/CoursesComingSoonPage.tsx:80`

### S07 · Search entry

Discovery · P1

Use “Search audio, books and references…” and one voice action. Offer examples in Arabic, Urdu and Latin script. Show recent searches with a clear-history control.

**Verify** — Try a voice request with permission denied, then enter a mixed-script query without losing focus.

### S08 · Search results

Discovery · P0

Show a direct Sahih al-Bukhari collection shortcut alongside media matches. Track loading, failed, complete and partial results independently per source. Keep the query and show “Retry books” when that source fails. Verify بخاری, Bukhari and Bukhari 6116.

**Verify** — Repeat Bukhari, بخاری and Bukhari 6116 with each source delayed separately. Never show zero for an unavailable source.

Baseline location • `src/screens/SearchScreen.tsx:1076`

### S09 · Scholars & Qaris

Discovery · P0

Never present a failed fetch as a verified count. Show the last good list, update status and Retry. Only offer Clear when filters are active. Give names two lines and expose the basis for a verification badge.

**Verify** — Load with and without a role filter. Simulate an outage and verify the count is unknown or cached, with useful recovery.

Baseline location • `src/screens/ScholarsScreen.tsx:212,321`

### S10 · Quran audio

Discovery · P1

Show reciter and scope before playing. Distinguish the total canon from the recordings available here. Offer a named reciter, a Surah index and a route to the same passage in Tadabbur.

**Verify** — Start an explicitly named recitation and jump to the same Surah in the reader. Check totals match the label.

### S11 · Bayans, naats and azkar

Discovery · P2

For talks lead with subject and scholar. For naats lead with performer and title. For azkar expose morning, evening and duration. Explain what the large Play button starts.

**Verify** — Choose content by scholar, performer and morning or evening use. Verify the primary action matches its label.

Baseline location • `src/components/CategoryBrowseView.tsx:246`

### S12 · Live radio

Discovery · P1

Show station, current program and connection state. Only claim live playback after a successful connection. Test buffering, reconnect, offline and switching stations without overlapping audio.

**Verify** — Disconnect and switch stations during reconnect. Check active status and ensure no double playback.

### S13 · Track detail

Playback · P1

Use one hero portrait. Show title, speaker and duration once. Omit the one-row copy of a single track. Lead related rows with the distinct subject. Keep one overflow action beside the duration on narrow screens.

**Verify** — At 390 px distinguish three related talks from the same speaker without opening each one.

Baseline location • `src/components/encore/EncoreTrackRow.tsx:288,337`

### S14 · Now playing & queue

Playback · P1

Label spoken word “Transcript”, Quran “Mushaf” and sung material “Lyrics” when available. Use the side panel for queue, chapters or transcript. Explain Save versus recommendation feedback. Preserve playback position through navigation and restart.

**Verify** — Change speed, queue two items, interrupt, reopen and verify the queue and spoken-word label.

Baseline location • `src/components/encore/EncorePlayerBar.tsx:269,1420`

### S15 · Track actions

Playback · P1

Start with Play next, Save, Download and Share. Group playlist actions, use “Playback details” under More, and keep Report reachable. Confirm exactly where each save went and offer Undo.

**Verify** — Navigate actions by keyboard. Save and undo. Confirm opening More never starts playback.

Baseline location • `src/components/encore/ContextMenuModal.tsx:724`

### S16 · Clips feed

Playback · P0

Give the first frame an immediate poster, title and one explicit playback state. Provide Retry and Exit for a failed feed. Reserve Back to For You for filtered feeds. Distinguish saved, downloaded and liked. Exported MP4 should keep only the Taffarus watermark.

**Verify** — Test filtered and unfiltered feed failures, a stalled first frame and an MP4 export on each promised platform.

Baseline location • `src/components/LamhatPlayer.tsx:3741,3761`

### S17 · Embedded playback

Playback · P2

Test it inside real 280, 360 and 600 px frames. Check focus, a long Urdu title, unavailable content, timecode links and explicit playback after a browser blocks autoplay.

**Verify** — Embed at 280, 360 and 600 px. Verify title, focus, play and unavailable states.

### S18 · Library & collection

Library · P1

Choose Library as the shared destination. Label objects Tracks, Books, Playlists, Following and Downloads. Explain the difference between Saved and Liked or merge them. Test whether a new user can retrieve an item from a different device.

**Verify** — Ask a first-time listener to retrieve a saved track and book on another device without hints.

Baseline location • `src/screens/LibraryScreen.tsx:553`

### S19 · Offline storage

Library · P1

Lead with downloads and pending transfers. Distinguish app storage from browser quota, show human-readable GB, and show a real remaining estimate only when known. Include pause, retry and delete with the reclaimed size.

**Verify** — Fill storage, interrupt and retry a download, delete it and reconcile displayed storage against measured values.

Baseline location • `src/screens/LibraryScreen.tsx:661–707`

### S20 · Playlists, albums and saved items

Library · P2

Focus the editable name, provide Cancel or Undo and lead with Add tracks. Each empty tab should link to the matching catalog. Preserve named lists and selection through sign-in and refresh.

**Verify** — Create, rename, cancel, reorder and recover a playlist after sign-in. Inspect all empty collection tabs.

### S21 · Import

Library · P2

Start with one URL field. Offer paste-list and picker as alternatives. Before committing show matched, ambiguous, duplicate and missing counts with an editable preview.

**Verify** — Use a list with duplicates, unavailable items and ambiguous matches. Cancel before import and verify zero writes.

### S22 · Halqah & Blend

Library · P2

Use “Listen together now” and “Make a shared playlist” as task labels. Explain what guests can see and control before generating a link. Test expired invites, host departure and reconnect.

**Verify** — Run two authorized sessions. Join, disconnect, rejoin, revoke the link and let the host leave.

### S23 · Listening recap

Library · P0

Use measured playback seconds. If unavailable, show recent titles or a clearly labeled estimate without invented minimums. Suppress the shareable time card until enough genuine data exists.

**Verify** — Play ten seconds of an hour-long talk. Ensure the recap counts measured listening only and handles no history.

Baseline location • `src/components/RecapStories.tsx:67–94,147`

### S24 · Tadabbur language & hub

Study · P1

Show the suggested language and a clear way to change it without blocking the shelf. Use one label when both names match. Keep cover art, add a useful resume line when progress exists, and give the dot a visible purpose.

**Verify** — Start in Urdu, switch language, reopen the hub and resume reading the same reference.

### S25 · Quran index & reader

Study · P1

Keep reference and recitation visible. Group type and paper options under Reading settings. Show the full Surah name on the page. Use a larger hit area without enlarging the glyph. Test enlarged Arabic with diacritics and preserve the exact ayah after reflow.

**Verify** — Increase type at phone width, change orientation, open translation, return and replay the same ayah.

Baseline location • `src/modules/tadabbur/classical-engine/ClassicalTopBars.tsx:322,366`

### S26 · Pagination, themes & bookmarks

Study · P2

Keep the ornament. Add a clear page-jump affordance and a spoken name matching the visible page number. Test page 1, last page, invalid page, RTL order and focus return after closing the popover.

**Verify** — Jump to the last page in RTL, enter an invalid page and verify focus returns with the correct announcement.

Baseline location • `src/modules/tadabbur/classical-engine/ClassicalBottomPaginationBar.tsx:273`

### S27 · Hadith collection & narration

Study · P1

Suppress identical translations. Use that width for range and source. Keep collection, book, number, attributed grading and translator available when copying or sharing. Verify deep links and adjacent chapters.

**Verify** — Copy a numbered narration, open the shared link and compare source, narrator and translation.

### S28 · Fiqh index & ruling

Study · P1

Distinguish catalog count, loaded items and filtered matches. Keep school, source edition, page and reviewer within reach. Returning from the PDF should restore the same ruling and scroll position.

**Verify** — Open a source PDF, return to the exact ruling and compare total versus filtered counts.

### S29 · Ibadah guides & duas

Study · P2

Differentiate Arabic, transliteration and meaning with persistent labels. Open a detail panel when it adds audio, source or copying options. Keep the active step when returning.

**Verify** — Resume a guide mid-step and copy one dua. Check Arabic, pronunciation, meaning and attribution independently.

### S30 · Names & spelling

Study · P1

Default to a readable name and short meaning. Move display choices to a labeled sheet. Support pronunciation and copy per script. Show references near claims about origin or meaning.

**Verify** — Test the longest name, meaning and spelling in two scripts at 200% enlargement.

### S31 · Books, contents & PDF

Study · P1

Normalize titles, edition, volume, author and script. Give missing covers a designed spine. Reserve fixed image space. Show file size and progress. Keep search highlights, bookmark, zoom and page through resume. Where only page anchors exist label them as pages.

**Verify** — Interrupt a large scan download. Resume offline and return to the bookmarked page at the previous zoom.

### S32 · Identify & recognition

Study · P1

Before downloading show size, privacy and network requirements. Separate model preparation, microphone access, listening, no match and candidate results. Give manual search for denied access.

**Verify** — Cancel model setup and deny microphone permission. Verify retry and manual search without redownloading completed data.

### S33 · Topics & reference verification

Study · P0

Provide a reviewed starting topic or hide the empty index. Add a meaningful error, retry and alternate route. Test exact match, related result, ambiguous quote, unsupported reference and no source. Show which words actually match.

**Verify** — Test empty index, exact match, ambiguous quote and unknown reference. A related quote must never become an exact attribution.

Baseline location • `src/modules/tadabbur/topics/TopicHubScreen.tsx:163–168`

### S34 · Halal scanner & ingredient lookup

Study · P1

Separate ingredients, provenance and campaign information. Put source, date, scope and uncertainty next to each conclusion. Make correction and disputed-result paths visible. This review covers presentation only.

**Verify** — Deny camera permission, enter an unknown code manually and inspect the evidence and correction path for a disputed item.

### S35 · Prayer times & Qibla

Daily tools · P1

Show detected versus chosen city and calculation method. Distinguish device reminders from Android-only features. Provide permission recovery, manual bearing and calibration where supported. Test a city change, timezone change and denied notifications.

**Verify** — Change location and timezone. Test disabled sensors, unavailable alarms and notification denial on hardware.

### S36 · Hijri calendar

Daily tools · P2

Say “Select a Friday or a marked date.” Name the control “Local date adjustment” and expose the chosen offset and its effect. Give significant dates textual labels for assistive technology.

**Verify** — Select a marked date without color cues. Change the local offset and check the displayed date.

Baseline location • `src/screens/companion/HijriScreen.tsx:254,394`

### S37 · Digital tasbih

Daily tools · P2

Keep the count stationary, expose optional feedback and provide a quiet mode. Verify one increment per tap, no accidental double-count, progress after interruption and accessible alternatives to haptics.

**Verify** — Use rapid taps, accidental reset, cancel, background and resume. Verify exact count.

Baseline location • `src/screens/companion/TasbihScreen.tsx:113`

### S38 · Account, sign-in & preferences

Account & publishing · P1

Separate listener identity, creator work and preferences. Confirm the return destination after authentication. Preserve guest saves when signing in. Keep persistent field names and inline errors; test cancellation, recovery and expired sessions.

**Verify** — Try cancelled login, expired session, password recovery and guest merge without losing the starting task.

### S39 · Upload & creator guidelines

Account & publishing · P1

Generate the guidance and input hints from the accepted formats for this workflow. Route book submissions separately if needed. Validate size and duration before upload. Use “Submit for review” when moderation follows. Preserve drafts and retry failed transfers.

**Verify** — Compare accepted formats to actual validation. Interrupt upload and resume with metadata intact.

Baseline location • `src/pages/UploadPage.tsx:329,333,454 • src/screens/CreatorGuidelinesScreen.tsx:22`

### S40 · My uploads, edit & delete

Account & publishing · P1

Keep the reason next to the rejected item, add Fix and resubmit, and move Delete to More. Restore focus after cancel, protect unsaved changes and announce success. Confirmed visually using sample content only.

**Verify** — Test a rejected item, unsaved edit, cancel deletion, successful deletion and focus restoration.

### S41 · Creator Studio & payouts

Account & publishing · P0

Gate private metrics behind sign-in. Remove synthetic activity. Render no-data, pending and failure states. Normalize real data against its own maximum and constrain bar heights. Require a selected release before showing clip tools. Verify payouts with authorized test accounts.

**Verify** — Test guest, empty, populated and restricted roles. Check graph bounds, replay events, source totals and payout eligibility.

Baseline location • `src/components/CreatorStudio.tsx:166–168,466–484`

### S42 · About & marketing

Brand & trust · P0

Choose one canonical About page, one mark and one visual language. Redirect retired duplicates, align Events with its destination and correct the script error. Lead with how sources and corrections are handled. Retain the founder details where useful.

**Verify** — Open all legacy URLs directly and through navigation. Compare logo, destination, page title and browser errors.

Baseline location • `public/marketing/events/index.html:11`

### S43 · Privacy, terms, contact & copyright

Brand & trust · P0

Use the current mark and shared document header. Preserve static reading and deep links. Underline inline links, enable keyboard scrolling of wide tables and include a clear return path. Keep version and contact details accessible.

**Verify** — Check light and dark, inline links, table keyboard scroll, focus contrast and return to the app.

Baseline location • `public/privacy.html:31,116,151 • public/terms.html:31`

### S44 · Installation & platform claims

Brand & trust · P1

Use one supported-platform list. Say “iPhone and iPad • Add to Home Screen” and name native installers separately. Display file size, update method, signature guidance and other device choices. The 390 px test retained a Linux user agent.

**Verify** — Compare About with Download, device recommendation, release assets, signature instructions and Home Screen guidance.

Baseline location • `src/pages/AboutPage.tsx:22 • src/pages/DownloadPage.tsx:35–41,339`

### S45 · 404 & missing content

Brand & trust · P2

Use the same object names as navigation. Test removed tracks, hidden profiles and expired links separately, preserving privacy and a useful way back.

**Verify** — Open an invalid URL, expired invite, removed recording and private profile as a guest. Verify recovery without private details.

Baseline location • `src/screens/NotFoundScreen.tsx:107`

## Release tests

### R01 · Web

Browser QA

Chrome, Firefox, Safari and Edge. Test keyboard, refresh, history, deep links, offline recovery and responsive layout.

**Verify** — Build hash, browser versions, traces and task videos. Check 320, 360, 390, 768, 1024 and 1440 px plus zoom and landscape.

### R02 · Android

Mobile QA

Test signed APK and Play distribution build. Verify Back, permissions, notification playback, headset interruption, background downloads, MP4 MediaStore save and sharing.

**Verify** — Physical low-memory and current devices. Record OS, install source, signed build and upgrade path.

### R03 · iPhone and iPad

Mobile QA

Test Safari and installed web app, safe areas, audio interruptions, Files, sharing, touch, rotation and keyboard. Track native iOS separately if promised.

**Verify** — Real phone and tablet recordings. A web app cannot satisfy a native iOS distribution claim.

### R04 · macOS

Desktop QA

Use signed installed app. Test shortcuts, VoiceOver, window resize, audio routes, Downloads, QuickTime and update recovery.

**Verify** — Actual macOS versions, architecture, installer, MP4 playback and upgrade results.

### R05 · Windows

Desktop QA

Use signed installer. Test keyboard, NVDA, scaling, media controls, Downloads, default player and upgrade.

**Verify** — Physical or supported Windows test environment. Record 100%, 125% and 150% scaling.

### R06 · Linux

Desktop QA

Use published AppImage and Debian package. Test WebKit, fonts, system codecs, keyboard, media controls, Downloads and upgrade.

**Verify** — Identify distribution, desktop, codec availability and package version. Include a clean installation.

### R07 · Performance and stability

Engineering + operations

Proposed web targets at the 75th percentile are LCP ≤2.5 s, INP ≤200 ms and CLS ≤0.1 separately on mobile and desktop. Target at least 99.9% crash-free native sessions per platform in the pilot.

**Verify** — Lock device mix, network conditions, sample requirements and observation window in advance. Insufficient data stays open. Include long-session memory, battery and playback-start measurements.

### R08 · Real user validation

Research lead

Test unassisted first play, source verification, saving, resuming, downloading, uploading and recovering from a failure. Require at least 95% completion per task and relevant audience, with zero critical data loss or misleading attribution.

**Verify** — Recruit first-time and returning listeners, creators, multilingual readers and assistive-technology users. Predefine cohort sizes and report denominators and confidence intervals. Repeat after fixes.

### R09 · Release controls

Release engineering

Fix the Bun test invocation, resolve underlying failing tests and existing bundle and policy checks. Require green CI, coverage of role boundaries, privacy, backups, migration recovery and signed update manifests.

**Verify** — Attach logs, security review, install and upgrade evidence, restore drill and staged rollout plan with explicit stop conditions.

### R10 · Support and incident recovery

Operations + editorial

Provide an accessible help path, moderation and correction queues, named incident owners, monitoring and a rollback plan preserving saved progress.

**Verify** — Rehearse a catalog outage, an incorrect citation, an account recovery request and a failed update in staging. Verify acknowledgments and resolution tracking.
