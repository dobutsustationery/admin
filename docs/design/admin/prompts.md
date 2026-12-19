# Mockup prompts

[Admin design](README.md) · Built-in imagegen · [Saved PNGs](images/)

The initial Today study used the [shop hedgehog](../../../static/hedgehogs/HedgehogV6ColourTransparentBG.png) as a visual reference. The other studies used the initial Today image. Each revision used that screen’s first image. Only the final studies are included. The word “approved” in an early art direction prompt referred to the visual reference for the generator. All screen designs await review.

For each desktop study combine the shared direction, the reference instruction where specified, and the individual scene in that order. The final three studies use standalone prompts. Each revision is a separate edit.

## Shared direction

```text
Use case: ui-mockup. Create one complete high-fidelity desktop web app screenshot, landscape 3:2, edge to edge. Dobutsu is a small Japanese stationery shop, this is its staff workbench. Precise Swiss typography with Japanese stationery charm. Warm ivory canvas #f8f7f2, dark ink charcoal text, crisp white surfaces and fine warm grey rules, a strong vermilion red #d84228 for the primary action and active underline, pine green for success, muted amber for attention. Refined compact sans serif, tabular numbers, monochrome thin line icons, modest 8px corners. No giant cards, no gradients, no sidebar, no browser frame, no hero banner or explanatory captions outside UI. Excellent readability with generous separation between sections and compact detail within lists. A thin white header spans full width. Left: four-square icon with bold black 'Dobutsu' then 'Menu' with small down chevron. Middle: one wide rounded light warm-gray omnibox with magnifier and placeholder 'Find by JAN, item key or description' plus small / keycap. Right: tiny brown hedgehog icon beside 'Activity', then round soft apricot avatar 'A'. No dynamic counts in header. Keep entire header visible. Body inset 6% left and right. Render genuine product photos when requested, studio lit on clean white. Treat every quoted string as literal interface copy, without quote marks. No watermark, no decorative filler, no lorem ipsum.
```

## Reference instruction

```text
The attached screenshot is the visual reference for this exercise. Reproduce its header, hedgehog Activity control, content insets, colors, spacing and type faithfully. Replace everything below the header as described.
```

## [home](images/home.png)

Shared direction

```text
Use supplied hedgehog image only as a tiny Activity icon in the header. Design the home page. Upper left large bold 'Today' with small grey 'Friday, 18 December' next to it. At upper right two buttons outlined 'Receive stock' and solid vermilion 'Open orders'. Below a wide single white panel on left 62% width headed 'Needs attention' listing four distinct icon-led work queues with short secondary text, a bold right-aligned number and arrow. 'Orders to pack' 6 / 'Across three stores', 'Unmatched order lines' 2 / 'Find the right inventory item', 'Listings with stock differences' 11 / 'Last checked on Amazon UK', 'Drafts to review' 4 / 'Photos and copy ready'. At right smaller 'Continue working' panel with two large photoreal thumbnails, a blue stationery letter set with aquarium fish and pastel handled scissors. 'Aquarium Letter Set' with 'Edit draft' and 'Senshu delivery' with 'Resume receipt'. Below both show 'Start a task' horizontal strip of four equal-width restrained line icon links 'Import photos', 'Create listings', 'Import event sales', 'Check listings'. At bottom a single small inline inventory summary '2,415 SKUs  ·  18,260 units on hand' and subtle 'View inventory →'. No other content, at most one primary button. Deliberately calm visual hierarchy.
```

Revision

```text
Use case: ui-mockup. Edit one existing proposed staff UI screenshot. Preserve this Today image down to the last detail but change the small secondary text 'Last checked on Amazon UK' under 'Listings with stock differences' to 'Shopify and Etsy · Check Amazon UK'. Keep the number 11 in place. Nothing else changes.
```

## [menu](images/menu.png)

Shared direction

```text
The attached screenshot is the approved visual reference for this exercise. Reproduce its header, hedgehog Activity control, content insets, colors, spacing and type faithfully. Replace everything below the header as described. Show the Menu OPEN. Retain the reference Today page dimmed beneath a big opaque white navigation panel anchored just below the header with no sidebar. Three spacious columns separated by a hairline, black left-aligned simple links with monochrome small line icons and muted small uppercase headings. First column header 'Orders & stock', links in this exact order 'Customer orders', 'Receive stock', 'Customs summary', 'Import event sales', 'Inventory', 'Inventory value'. Second column header 'Products', links 'Photos', 'Create listings', 'Product catalog', 'Amazon categories'. Third column header 'Listing sync', links 'All channels', 'Shopify', 'Etsy', 'Amazon'. Highlight 'Receive stock' on pale peach with a strong dark focus outline. Single footer row on white 'Activity' 'Audit log' 'Account' and right-aligned 'Legacy admin ↗'. A small Esc keycap. Do not repeat entries. Quiet utilitarian menu.
```

## [search](images/search.png)

Shared direction

```text
The attached screenshot is the approved visual reference for this exercise. Reproduce its header, hedgehog Activity control, content insets, colors, spacing and type faithfully. Replace everything below the header as described. Show search focused, menu closed, the reference Today page dimmed beneath a white results popover, attached to the bottom of the input and aligned to its left edge. In the input replace the placeholder with '4542804151619' and the keycap with a small X. In the popover a small header '2 matches' with 'On hand' on right. Two stacked options. On the first highlighted pale peach row show the same item's small illustrated blue envelope photo, bold 'Aquarium Letter Set · Blue', small monospaced '4542804151619Blue' below, large 7 aligned at right. On second white row same envelope but green, 'Aquarium Letter Set · Green', '4542804151619Green', large 6 aligned at right. Below in a thin footer show small keyboard keycaps for up down 'Choose', return 'Open history', Esc 'Close'. No other options. Background resembles the supplied Today page unchanged.
```

## [history](images/history.png)

Shared direction

```text
The attached screenshot is the approved visual reference for this exercise. Reproduce its header, hedgehog Activity control, content insets, colors, spacing and type faithfully. Replace everything below the header as described. A precise single item history screen. Tiny breadcrumb 'Inventory / Item history'. Show medium realistic stationery photo of green envelope with aquarium fish on left and title 'Aquarium Letter Set · Green' with subtitle 'Amifa   4542804151619Green' and a small outlined 'View listing' button on the right. Underneath a thin summary strip of five values ‘Received  8’, ‘Shipped  2’, ‘On hand  6’, ‘Unit cost  ¥120’, ‘Price  €4.00’. Then underlined local tabs 'History' active, 'Cost ledger', 'Other variants'. Main body one wide white panel, three clean entries in a time line, subtle outlined parcel or arrow icons each with clickable source and running balance on right. From top to bottom: '15 Dec   Etsy order #2846' with '−1' and '6 on hand', '04 Dec   Shopify order #1764' with '−1' and '7 on hand', '12 Nov   Senshu receipt #62' with '+8' and '8 on hand'. Understated action link 'View receipt' on the last entry. No graphs or charts or bottom nav.
```

## [orders](images/orders.png)

Shared direction and reference instruction

```text
Title 'Customer orders', outline 'Refresh Amazon orders'. Below, tabs 'To pack 6' underlined, 'Needs matching 2', 'Completed', 'All orders'. Search order number, channel dropdown. A crisp work list with six rows separated by hairlines. Each row order number in bold, small channel and date, destination country, lines, text status and action. First row #2846 Etsy Greece 3 items, Ready, red 'Pack order'. Second #1764 Shopify Italy 2 items, amber '1 unmatched', 'Match item'. Third Amazon UK Spain 5 items Ready. No customer names. Include small line icons.
```

Revision

```text
Use case: ui-mockup. Edit one existing proposed staff UI screenshot. Preserve the supplied Customer orders screen exactly, but fix two safety-critical rows. Replace the red 'Pack order' buttons for BOTH Amazon rows #2839 and #2826 with outlined 'Seller Central ↗' links. Keep the other four row actions. Make every date December 2026 and change the active tab 'To pack 6' to 'All orders 6'.
```

## [packing](images/packing.png)

Shared direction and reference instruction

```text
Breadcrumb 'Customer orders / Etsy #2846'. Large 'Pack order' and '1 of 3 packed' thin progress line. Left two thirds a focused barcode scan box 'Scan or enter JAN' with barcode glyph. Three list rows with different stationery photos, requested variant label and JAN, packed counts. 'Aquarium Letter Set' Green 1 / 1 with green check, 'Mini scissors' Grey 0 / 1, 'Flower stickers' Pink 0 / 1. Right narrow white panel 'Choose a variant' for a shared barcode 4571207041654. Three distinct thumbnails of blue, grey, pink mini scissors and colour names as radio options. Grey selected, bold red 'Add Grey'. Disabled 'Finish packing' below list.
```

## [receiving](images/receiving.png)

Shared direction and reference instruction

```text
Breadcrumb 'Receive stock / Senshu'. Heading 'Senshu delivery' with subtle saved state. Horizontal stages '1 Receipt & payment', '2 Count & inspect' active, '3 Review & post'. Left list of lines showing 'Mini scissors' 4571207041654 selected, 'Flower stickers', 'Aquarium Letter Set', quantity expected and review checkmarks. Right white focused form 'Mini scissors' with small product image, 'Expected 24', counted 24, damaged 0. Compact allocation fields Blue 8, Grey 8, Pink 8 with color swatches and '24 of 24 allocated'. Vermilion 'Save inspected line'.
```

## [customs](images/customs.png)

Shared direction and reference instruction

```text
Title 'Customs summary'. Beside it 'December shipment' and saved check. Steps 'Sources', 'Cartons', 'Preview & export' active. White sheet with 'Carton 01' and '4.6 kg · 42 × 32 × 24 cm', fine rows with English item names for stationery, HS codes, unit counts and ¥ amounts. A linked expandable 'Carton 02'. Right summary '2 cartons' with a single amber issue '1 HS code to review' and strong red 'Review code', disabled 'Export to Google Sheets'.
```

## [event-sales](images/event-sales.png)

Shared direction and reference instruction

```text
Heading 'Import event sales', date '13 Dec 2026'. 'Paste rows' completed, 'Review sales' active, 'Record sales' next. White lined list with headers 'Item', 'Taken', 'Returned', 'Sold', 'Review'. 4 illustrative stationery lines with miniature product thumbnails, first Aquarium Letter Set · Green 10 7 3 approved with check, second Mini scissors · Grey 8 7 1 checked, third ambiguous JAN 'Choose variant' amber and fourth 'Flower stickers' 5 2 3 unchecked. Bottom action bar with '2 rows approved • 4 units' and red 'Record 2 approved rows'. Secondary 'Approve valid rows'.
```

Revision

```text
Use case: ui-mockup. Edit one existing proposed staff UI screenshot. Preserve the screenshot exactly other than the following edits. Change the second row 'Checked' label to 'Approved' like the first row. Change the first row JAN to 4542804151619 and the second row JAN to 4571207041654. Preserve all other text, counts, layout and colors.
```

## [inventory](images/inventory.png)

Shared direction and reference instruction

```text
Title 'Inventory', upper right 'Export' dropdown and 'Receive stock'. Tabs 'Stock' active, 'Variants', 'SKU review', 'Saved names'. Secondary filters 'In stock' 'Supplier' 'Issues'. White fine lined list of five Japanese stationery items with photos, item title, variant, JAN, on hand, unit cost in ¥, price €, history chevron. First is 'Aquarium Letter Set' with Blue 7 Green 6 stacked child rows with different thumbnails and JAN 4542804151619, then 'Mini scissors' with 3 variants collapsed then 'Flower stickers'. Include status 'Missing cost' for one item.
```

## [value](images/value.png)

Shared direction

```text
The attached screenshot is the approved visual reference for this exercise. Reproduce its header, hedgehog Activity control, content insets, colors, spacing and type faithfully. Replace everything below the header as described. Title 'Inventory value'. Right 'Copy TSV' and 'Download TSV'. Segmented 'Month' selected, 'Quarter', 'Receipt'. A horizontal band with '31 Oct 2026', '30 Nov 2026' and '18 Dec 2026' as dates along a subtle fine trend line, beneath a large prominent '€12,400' and '¥1,984,000' labelled 'Stock on hand · 18 Dec'. Below a clean white financial report listing period, receipts, on hand, cumulative sold with aligned euro and smaller yen equivalents, December visibly marked partial. Link 'Review cost issues'.
```

## [photos](images/photos.png)

Shared direction

```text
The attached screenshot is the approved visual reference for this exercise. Reproduce its header, hedgehog Activity control, content insets, colors, spacing and type faithfully. Replace everything below the header as described. Title 'Photos', outline 'Repair photos', red 'Select in Google Photos' with chevron. Local tabs 'Organize' active, 'Processing', 'Ready'. Photo contact sheet grouped into two white horizontal strips. First 'Aquarium Letter Set' 4542804151619, six large square realistic tabletop photographs showing Japanese paper stationery featuring illustrated aquarium fish, blue and green envelope variants, package, barcode. Small editable group labels 'Blue', 'Green'. Second 'Mini scissors' 4571207041654, three large distinct photos of mini scissors in blue, grey and pink on warm paper, small checked boxes. Right end 'Process 3 photos'. Include 'Edit grouping'. Strong image-first layout.
```

Revision

```text
Use case: ui-mockup. Edit one existing proposed staff UI screenshot. Keep all photos and layout. Edit the FIRST action 'Process 3 photos' beside Aquarium Letter Set only to read 'Process 6 photos' as six photos are selected. Leave 'Process 3 photos' beside Mini scissors intact.
```

## [repair](images/repair.png)

Shared direction

```text
The attached screenshot is the approved visual reference for this exercise. Reproduce its header, hedgehog Activity control, content insets, colors, spacing and type faithfully. Replace everything below the header as described. Title 'Repair photos'. Filter chips 'Needs original', 'Review 3' selected, 'Completed'. White row with title 'Aquarium Letter Set' 13 in stock, three photo thumbnails, one selected with red border. Expanded directly beneath, two equal large carefully aligned photo panels of the same blue illustrated aquarium stationery envelope on white, left slightly blurred 'Current · 796 × 557', right crisp 'Candidate · 2400 × 1680'. Footer 'IMG_5422.HEIC' 'Choose another original', 'Process again' outlined and red 'Approve replacement'.
```

## [create](images/create.png)

Shared direction

```text
The attached screenshot is the approved visual reference for this exercise. Reproduce its header, hedgehog Activity control, content insets, colors, spacing and type faithfully. Replace everything below the header as described. Title 'Create listings', red 'Find drafts'. Horizontal stages 'Select drafts', 'Review batch' active, 'Approve'. Headline '4 drafts to review' with understated 'Back to photos'. A white list with four photographic rows of Japanese stationery. Mini scissors 4571207041654 '3 variants · 24 units' amber 'Check allocation' action 'Review'. Aquarium Letter Set '2 variants · 13 units' 'Ready to review', Flower stickers 'Writing description' with small inline progress, Origami paper 'No description' with error 'Retry'. Include thin batch status and 'Edit selected' disabled until selection.
```

## [catalog](images/catalog.png)

Shared direction

```text
The attached screenshot is the approved visual reference for this exercise. Reproduce its header, hedgehog Activity control, content insets, colors, spacing and type faithfully. Replace everything below the header as described. Title 'Product catalog' with outline 'Export CSV' and red 'Create listings'. Filter by title or handle and product status. Compact white bulk editor with checkboxes and sharp real thumbnail photos of Japanese stationery. Header 'Product', 'Category', 'Variants', 'Price', 'Status'. Two checked rows: Aquarium Letter Set, Mini Letter Set. Other rows mini scissors, flower stickers, memo pad. A subtle bottom action strip '2 products selected', 'Edit category', 'Edit price', 'Clear'. Quiet functional visual hierarchy.
```

Revision

```text
Use case: ui-mockup. Edit one existing proposed staff UI screenshot. Keep entire catalog design except change Price values from Japanese yen to euros, exactly in order €4.00, €3.50, €4.90, €2.20, €3.00. Variants for Aquarium Letter Set should say 2, for Mini Scissors 3. Keep the selection and all other details identical.
```

## [product](images/product.png)

Shared direction

```text
The attached screenshot is the approved visual reference for this exercise. Reproduce its header, hedgehog Activity control, content insets, colors, spacing and type faithfully. Replace everything below the header as described. Breadcrumb 'Create listings / Review batch / 1 of 4'. Heading 'Mini scissors', pill 'Draft', under heading '4571207041654'. Secondary top actions 'Previous' and 'Next'. Local tabs 'Details', 'Variants & stock' active, 'Photos'. Strong heading '24 of 24 units allocated' small secondary '12 + 12 received'. Wide white ruled editor with three distinct studio photo thumbnails of mini scissors, blue handles first, grey handles second, pink handles third. Corresponding labels 'Blue', 'Grey', 'Pink' in editable fields, item keys 4571207041654Blue, 4571207041654Grey, 4571207041654Pink and separate quantity inputs 8, 8, 8. 'Add variant'. Footer 'Save draft' and primary red 'Approve listing'.
```

## [sync](images/sync.png)

Shared direction

```text
The attached screenshot is the approved visual reference for this exercise. Reproduce its header, hedgehog Activity control, content insets, colors, spacing and type faithfully. Replace everything below the header as described. Title 'Listing sync'. Tabs 'All channels' active, 'Shopify', 'Etsy', 'Amazon'. Top right 'Check all stores'. Secondary field 'Filter by title, SKU or ASIN'. Single white panel of three rows with store name and freshness, summary and arrow action. 'Shopify' checked 10:24, '6 stock differences' 'Review stock'. 'Etsy' checked 10:27, '5 stock differences' 'Review stock'. 'Amazon UK' amber 'Last full check 2 days ago' 'Stock unknown' 'Check UK catalog'. Disclosure 'Other Amazon stores'. Below 'Recent results' compact job Etsy '8 updated · 1 failed' and 'View failure'. No all-store write action.
```

## [shopify](images/shopify.png)

Shared direction

```text
The attached screenshot is the approved visual reference for this exercise. Reproduce its header, hedgehog Activity control, content insets, colors, spacing and type faithfully. Replace everything below the header as described. Title 'Listing sync'. Tabs 'All channels', 'Shopify' active, 'Etsy', 'Amazon'. Upper right 'Check Shopify'. Local filter line 'Stock 6' selected, 'Images 2', 'Product details 3', 'Only in Shopify 1'. White list header 'Stock' and 'Quantities only. Photos and prices stay unchanged.' red 'Sync stock (2 selected)'. Rows with tick boxes, real paper product thumbnails, product and variant name, bold 'Shopify → Inventory' values '9 → 6' and '5 → 0', 'Sync stock' outlined per row. First two selected. Third Mini scissors 'Match variant' amber. Bottom link 'View activity'.
```

Revision

```text
Use case: ui-mockup. Edit one existing proposed staff UI screenshot. Keep the entire Shopify UI. Important edit all 3 small repeated 'Shopify → Inventory' captions to read 'On Shopify → Proposed' to clarify that this updates Shopify. Change 9 → 6 to 9 → 7. On the unmatched last row, replace the quantity '12 → 12' with 'Unknown'. Preserve selected checkboxes and red button.
```

## [etsy](images/etsy.png)

Shared direction

```text
The attached screenshot is the approved visual reference for this exercise. Reproduce its header, hedgehog Activity control, content insets, colors, spacing and type faithfully. Replace everything below the header as described. Title 'Listing sync'. Tabs 'All channels', 'Shopify', 'Etsy' active, 'Amazon'. 'Check Etsy'. Local filters 'Stock 5', 'Deactivate 1' active, 'Match variants 2', 'Failed 1'. White expanded row 'Amifa Animal Notepad' with photo of animal stationery. Status Active. Spacious before and after 'Etsy' '40 saved · Active' arrow 'After change' '0 for sale · Inactive'. Warm amber note 'Etsy keeps the saved quantity of 40. Buyers cannot order while inactive.' Red 'Deactivate on Etsy'. Link 'View on Etsy'. Compact previous result below with explicit failure 'Mini scissors · Grey has no matching SKU' and 'Match variant'.
```

## [amazon](images/amazon.png)

Shared direction

```text
The attached screenshot is the approved visual reference for this exercise. Reproduce its header, hedgehog Activity control, content insets, colors, spacing and type faithfully. Replace everything below the header as described. Title 'Listing sync'. Tabs 'All channels', 'Shopify', 'Etsy', 'Amazon' active. Filter 'United Kingdom' 'All brands' and link 'Category mapping'. Wide warm pale amber callout 'UK catalog last checked 2 days ago' and 'Check the full UK catalog to enable stock sync.' Red 'Check UK catalog'. Local tabs 'Stock', 'Add offers', 'New listings', 'Missing data', 'Compliance'. One white expanded listing with photo of Japanese pen 'Pilot ILMILY' SKU 4902505526077, columns 'Last known on Amazon 3' and 'Inventory 2'. In-row feedback green check 'Listing checked 10:42 · No stock sent'. Disabled 'Sync stock' with lock glyph and visible text 'Waiting for UK catalog'. Link 'View activity'.
```

## [mapping](images/mapping.png)

Shared direction

```text
The attached screenshot is the approved visual reference for this exercise. Reproduce its header, hedgehog Activity control, content insets, colors, spacing and type faithfully. Replace everything below the header as described. Title 'Amazon categories' with breadcrumb 'Listing sync / Amazon'. Main panel two columns 'Shopify category' and 'Amazon UK product type' editable dropdowns and right status. First 'Stickers' to 'STICKER' saved. Second 'Writing paper' to 'WRITING_PAPER' suggested with small 'Save mapping'. Third 'Gift bags' blank 'Choose product type'. 'Save 1 suggestion' button. At right small price panel 'Pricing' clearly labelled 'GBP per EUR' input '1.00', example '€4.00 → £4.00', 'Save rate'.
```

## [offers](images/offers.png)

Shared direction

```text
The attached screenshot is the approved visual reference for this exercise. Reproduce its header, hedgehog Activity control, content insets, colors, spacing and type faithfully. Replace everything below the header as described. Breadcrumb 'Listing sync / Amazon UK / Add offers'. Title 'Choose an ASIN'. White horizontal strip with photo of single black Japanese gel pen, 'Pilot gel pen · Black', '4902505465628', '1 pen · 0.5 mm'. Below two side by side real catalog match options with radio buttons. Left 'Single pen' matching photo of 1 pen, 'ASIN B0EXAMPLE1' selected with red outline. Right 'Pack of 10' with ten black pens and 'ASIN B0EXAMPLE2' unselected. Bottom white bar 'UK offer · 7 units · £3.50' and red 'Add offer'.
```

## [activity](images/activity.png)

Shared direction

```text
The attached screenshot is the approved visual reference for this exercise. Reproduce its header, hedgehog Activity control, content insets, colors, spacing and type faithfully. Replace everything below the header as described. Title 'Activity' with small hedgehog illustration beside title. Tabs 'All', 'Running', 'Needs attention', 'Finished'. Left white list with 'Check UK catalog' thin progress line '120 of 400 checked', below selected row 'Sync Etsy stock' amber '1 failed', and 'Process photos' green 'Complete'. Right 'Sync Etsy stock' with time, '8 updated · 1 failed' and prominent inline failure 'Mini scissors · Grey' 'SKU missing on Etsy' and primary 'Match variant'. Expandable 'Request details' and link 'Audit log'.
```

Revision

```text
Use case: ui-mockup. Edit one existing proposed staff UI screenshot. Preserve the entire reference Activity screen exactly EXCEPT move the active tab underline and strong weight from Running to All so the tabs read 'All' active and red underlined, 'Running', 'Needs attention', 'Finished' inactive. Keep the failed Etsy job selected.
```

## [account](images/account.png)

Shared direction

```text
The attached screenshot is the approved visual reference for this exercise. Reproduce its header, hedgehog Activity control, content insets, colors, spacing and type faithfully. Replace everything below the header as described. Title 'Account'. Left compact panel avatar 'A', 'Alex', 'Signed in', 'Sign out'. Larger right panel 'Google access', three rows 'Drive' connected, 'Photos' amber 'Access expired', 'Sheets' connected. Red button 'Reconnect Google', outline 'Test Drive access'. Below single low emphasis 'App version' 'Build 8f62167d' and 'Local data' disclosure closed. Keep white space.
```

## [audit](images/audit.png)

Shared direction

```text
The attached screenshot is the approved visual reference for this exercise. Reproduce its header, hedgehog Activity control, content insets, colors, spacing and type faithfully. Replace everything below the header as described. Heading 'Audit log'. Controls '18 Dec 2026' with previous and next, Day / Week / Month, scope 'Business', search '4542804151619Green', 'Export'. Vertical fine timeline rows grouped by hour. Selected '10:42 · Order recorded' 'Etsy #2846'. Expanded calm white detail 'Aquarium Letter Set · Green' 'Stock 7 → 6', link 'Item history'. Disclosure 'Original event'. Other entries 'Price edited', 'Stock received'. Restrained forensic reading layout.
```

Revision

```text
Use case: ui-mockup. Edit one existing proposed staff UI screenshot. Keep the entire audit log image, but correct the last two unrelated events in the 09:00 group to match the search. At 09:47 use 'Order recorded' and 'Shopify #1764' with 'Stock −1'. At 09:15 use 'Price edited' and 'Aquarium Letter Set · Green' with 'Price'. For 10:03 change Stock +10 to Stock +8. Preserve the rest.
```

## [costs](images/costs.png)

Shared direction

```text
The attached screenshot is the approved visual reference for this exercise. Reproduce its header, hedgehog Activity control, content insets, colors, spacing and type faithfully. Replace everything below the header as described. Breadcrumb 'Inventory value / Cost issues'. Heading 'Cost issues'. Local filters 'Missing cost', 'Unmatched receipts' active, 'Oversold', 'Adjustments'. Left hand white list of receipts, Senshu #62 selected. Right 'Senshu #62' and 'Mini scissors' product photo and JAN, 24 ordered, 12 matched, 12 unmatched. 'Review late scan' date and subtle timeline. 'Preview correction' primary and 'Open receipt'. No invented charts.
```

Revision

```text
Use case: ui-mockup. Edit one existing proposed staff UI screenshot. Keep the Cost issues design and all details exactly, except move the strong active underline and bold weight from the Unmatched receipts tab to a new leftmost tab 'All issues' because we show multiple issue types. Keep the selected Senshu #62. The JAN for Mini scissors should read 4571207041654.
```

## [review](images/review.png)

Shared direction

```text
The attached screenshot is the approved visual reference for this exercise. Reproduce its header, hedgehog Activity control, content insets, colors, spacing and type faithfully. Replace everything below the header as described. Breadcrumb 'Inventory / SKU review'. Heading 'SKU review'. Active chip 'Missing weight', 'Missing price', 'No image', 'More issues'. Checked 'In stock only'. White list of stationery with real thumbnails and item keys. Right side panel 'Import weights from Drive' with file 'weights.csv', JAN column selector, Weight (g) column selector, three sample matching rows, '8 matched · 2 need review'. Primary 'Apply 8 weights'.
```

## [welcome](images/welcome.png)

Standalone

```text
Use case: ui-mockup. One polished staff UI screen. The attached screen provides style reference ONLY. Design the signed out page instead. A landscape 3:2 flat edge to edge desktop screenshot. Retain the warm ivory canvas. No navigation or header, no data and no avatar. Compact single white sign-in panel centered with the four square black Dobutsu wordmark. Inside panel a beautiful tiny brown line drawing of the existing hedgehog carrying a letter, small title 'Admin sign in', one single vermilion button 'Sign in with Google'. Below the panel a simple 'Legacy admin ↗' text link.
```

## [loading](images/loading.png)

Standalone

```text
Use case: ui-mockup. One polished staff UI screen. The attached screen provides style reference ONLY. Draw the desktop 3:2 warm ivory signed-in loading screen. Retain only Dobutsu logo on the top left. No search, no navigation, no other data. Small centered white panel with a hedgehog carrying a tiny letter and a heading 'Loading business history' above a slim indeterminate warm grey line with a short moving red dash near center. Underneath show '12,460 actions loaded' and small text 'You can leave this tab open.' No percentage or total. No decorative illustration besides the hedgehog.
```

## [compact](images/compact.png)

Standalone

```text
Use case: ui-mockup. One polished staff UI screen. Design a narrow mobile portrait 9:16 version of the attached Today page at 390 CSS pixels wide. Edge to edge actual app screenshot, no phone frame. Preserve colors, tiny hedgehog by Activity, Menu, Dobutsu wordmark, avatar A. Put the omnibox in a second full-width row 'Find by JAN, item key or description'. Stack sections vertically in one column with large touch targets. Today, primary 'Open orders', Needs attention with four short rows, Continue working with the two photos and links below. Caption beneath stock differences 'Shopify and Etsy'.
```
