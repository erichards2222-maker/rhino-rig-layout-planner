# Deposit image workflow candidate

This scoped successor extends the accepted `main` baseline `19df47af6e60e4ea37fe77717bb5f630707349e8`. That baseline differs from `v0.1.0-beta.1` only in release-download documentation. This is a development candidate: owner acceptance, merge and release are separate steps.

## Resulting workflow

Capture or import an image, attach its capture-time journal association, record its manual PML and observed commodity/Amount/Density, inspect the detected boundary, calibrate, calculate and save an annotated deposit image. Each image has its own record and recovery save. The follow-up fixes overlapping asynchronous saves by assigning a capture generation before serialization and ordering companion persistence; explicit Save retains its original captured revision. Identical coordinates do not merge records into a deposit.

- Current PML is a persistent default. Each new capture snapshots it; browsing or correcting an earlier image leaves the future default alone. Historical imports and migrated projects start unrecorded. The companion requires a corroborated new Screenshot event before applying its first-seen PML snapshot. In manual mode, explicitly mark a new capture or enter its saved PML.
- The searchable picker retains all 60 SMART labels/codes, including Helium/Helium-3 and Diamond/Low Temperature Diamonds. Amount and Density are independent observed categories, with Not recorded and explicit reuse. SMART credit remains with Pseudo6626 / pseudonymous_cypher.
- Journal association uses filename, time and dimensions together, or previously matched identical image bytes. Incomplete writes, delayed events, sessions, filename reuse and ambiguity have synthetic coverage. Unknown renamed/copied files remain unassociated. Exact coordinate text and original journal provenance are retained alongside manual corrections. Saved associations survive unavailable journals; conflicting proposals are flagged separately.
- Automatic names use System, Body, saved image PML, Commodity, selected planned count, rounded capture position, stable image identity, revision and output type. Names and contents share one captured snapshot, with Windows-safe bounded names and unique repeated exports. Uncalculated results are explicitly labeled; numerical zero requires a valid calculation.
- PNG, print, candidate CSV, layout JSON and schema-v3 portable projects retain all eight required fields, capture time and identity. CSV includes metadata-only rows for no candidates. PNG/print append a measured, wrapping footer below the unchanged working-image scale. Exports use one frozen state snapshot and distinguish missing fields explicitly.
- Outline mode previews the purple perimeter and bounded small-gap repairs before selecting/filling an enclosed region. Actual median color patches, multiple lighting samples, background exclusions, paint add/remove, boundary vertex previews, opacity controls and a calibration magnifier supplement existing manual tracing and exclusions. There is no convex-hull or circular area invention.
- New BMP/PNG/JPEG/WebP images share the same working transform. Old projects keep their verified original working grid, fingerprints, calibration, exclusions and notes. v1/v2 migrations leave originals unchanged and initialize new metadata as unrecorded.
- The canvas toolbar exposes Older/Newer/Latest/Refresh/Save. Alt+Left, Alt+Right and Alt+End navigate while focused in the canvas viewport. New images remain queued until selected; existing unsaved-work guards remain.

The solver's finite search and edge-allowed **0 m additional boundary inset** default are preserved. Conservative comparison remains optional. Coordinates are image pixels/relative image-plane metres; capture location does not georeference candidates. Results remain geometric candidates, not verified deployable positions or maximum capacity.

## Validation and limitations

Run `node --test`, `python -B -m unittest discover -s tests -p "test_*.py" -v`, and `python -B tools/build.py --check`. Packaging uses the explicit inventory in `distribution.json`; private regression inputs and all generated output stay outside source/CI.

Validation covers PML isolation/recovery, metadata and export agreement, incomplete/zero-candidate records, precision, schema migration, asynchronous recovery/save races, journal matching, geometry, detection and exclusion preservation. Actual Chrome checks cover file import, editing, downloads, portable reopening, print/PDF, narrow layouts and long footer fields. Local private regression evidence is preserved separately and is not included in this repository or CI.

Final native Windows/Tk folder dialogs, Firefox interaction/print/download behavior and an ordinary owner-operated screenshot-session workflow still require qualification. No Elite process experiment or actual rig deployment was performed.

Optional thumbnails, favorite/recent commodity shortcuts, candidate-marker dragging and deployed-rig locking are not implemented. Vertex editing targets the largest outer contour while preserving other islands and holes; complex contours beyond the explicit vertex/work limits require paint or manual tracing. New PML inheritance for unmatched companion arrivals awaits corroboration or explicit user entry. Automatic unique-deposit grouping and camera georeferencing are outside this candidate.

Standard exports intentionally contain complete location/deposit information. There is no automatic redacted export. Review outputs before sharing; private screenshots, journal files, source paths and identifying derivatives must stay out of public issues, commits and CI artifacts.
