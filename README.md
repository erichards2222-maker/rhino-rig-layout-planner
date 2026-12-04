# Rhino Rig Layout Planner

**Community Beta / Experimental — v0.1.0-beta.2.** Plan candidate rig positions from an overhead screenshot. Runs locally; choose a screenshot folder or open an image manually. Images remain on your computer.

**[Download the Runtime ZIP](https://github.com/erichards2222-maker/rhino-rig-layout-planner/releases/download/v0.1.0-beta.2/Rhino-Rig-Planner-Runtime.zip)** · [Release notes](https://github.com/erichards2222-maker/rhino-rig-layout-planner/releases/tag/v0.1.0-beta.2)

Beta.2 is published from reviewed commit [`d93976e`](https://github.com/erichards2222-maker/rhino-rig-layout-planner/commit/d93976e07db96576168cc764017813966edbecbf). It includes outline-and-fill detection with explicit preview acceptance, per-image PML and capture metadata, automatic export names, stronger recovery, and version 3 projects.

The maintainer reports successful use. Automated Windows/Ubuntu source checks and Chrome workflow checks support this release; **full native Windows/Tk, Firefox, native print/PDF-dialog and ordinary capture-session qualification remains incomplete.** Suggested positions are geometric candidates, not guaranteed deployable positions or proven maximum capacity.

## See what the planner does

The **same overhead screenshots**, before analysis (left) and with the planner's suggested positions marked (right). These are illustrations from an earlier beta, not proof that the positions can be deployed in game. All candidate counts are geometric estimates.

**Larger deposit — seven candidate locations** (you can deploy at most six active rigs with one Rhino):

| Original screenshot | Candidate layout |
| :---: | :---: |
| ![Overhead screenshot showing a broad purple deposit before analysis](docs/images/deposit-large-before.jpg) | ![Same deposit with its purple boundary and seven suggested rig locations annotated](docs/images/deposit-large-layout.jpg) |

<details>
<summary><strong>Smaller deposit — one candidate location (second example)</strong></summary>

| Original screenshot | Candidate layout |
| :---: | :---: |
| ![Overhead screenshot showing a small purple deposit before analysis](docs/images/deposit-small-before.jpg) | ![Same small deposit with one suggested rig location annotated](docs/images/deposit-small-layout.jpg) |

</details>

Both older example layouts used nominal **80 m** spacing, a **provisional 12.24 m** Rhino scale reference and **0 m additional boundary inset**. Actual placement depends on terrain, scale accuracy and in-game constraints; the displayed counts are not verified maxima.

## Get the player package

**Players:** Download **[Rhino-Rig-Planner-Runtime.zip](https://github.com/erichards2222-maker/rhino-rig-layout-planner/releases/download/v0.1.0-beta.2/Rhino-Rig-Planner-Runtime.zip)** from the [v0.1.0-beta.2 Community Beta release](https://github.com/erichards2222-maker/rhino-rig-layout-planner/releases/tag/v0.1.0-beta.2). This is the smaller, ready-to-run package; no build is required.

**Developers:** [Rhino-Rig-Planner-Source.zip](https://github.com/erichards2222-maker/rhino-rig-layout-planner/releases/download/v0.1.0-beta.2/Rhino-Rig-Planner-Source.zip) contains the exact release source, build tools, and tests. **Code → Download ZIP** provides the current repository source, which can include later changes. [CHECKSUMS.sha256](https://github.com/erichards2222-maker/rhino-rig-layout-planner/releases/download/v0.1.0-beta.2/CHECKSUMS.sha256) verifies the two release ZIPs.

1. Extract the complete Runtime ZIP into a local folder. Keep the included `src` folder beside `index.html` and `Start Rig Planner.pyw`.
2. On Windows, with **Python 3.10+ including Tk** installed, double-click **Start Rig Planner.pyw**. Choose the screenshot folder and keep the visible status window open; use **Quit** to stop the helper.
3. If the file association is missing, open the launcher with Python's windowed interpreter. **DIAGNOSTICS_RIG_PLANNER.cmd** is the optional console troubleshooting route.
4. Without Python/Tk, open **index.html** and select images manually. This browser-only mode does not monitor folders or read journals.

No account, installation script, administrator rights, Python packages or internet connection is needed to use the downloaded planner. The optional companion connects only to 127.0.0.1 on your computer. Original screenshots are read-only; there is no upload or telemetry.

## Upgrading from an earlier beta

Keep original screenshots and **Save project** backups, then extract beta.2 into a new folder. Reopen a project with the same screenshot; its fingerprint and dimensions must match. Version 1/2 projects migrate to version 3 without changing the original project file or inventing capture metadata. Save a new project copy after reviewing it.

**Older saved masks are preserved, including a mask that contains only the thin purple outline.** To correct an affected image, choose **Detect outline and fill**, click inside the deposit, inspect the filled area, holes and obstructions, then **Accept preview** and recalculate. Existing calibration and exclusions are retained. Updating the planner alone does not rebuild saved geometry.

## Screenshot workflow

1. Enter **Current PML**, then take/load an overhead image. The default stays until changed or cleared; **Saved PML for this image** corrects only the current record. With the companion, choose a journal folder explicitly: matching Screenshot events supply the original capture position, never the player's later position. A newly witnessed image receives the PML saved at its arrival only when its journal capture time corroborates a new capture. Historical/unmatched imports remain unrecorded. For a manually selected new image, explicitly check **This is a new capture — attach Current PML**; leave it unchecked for historical imports.
2. Select a commodity, HUD **Amount**, and HUD **Density**. The 60 SMART names/codes are exact; Amount and Density are separate observations. New images start with all three unrecorded. **Reuse previous deposit selections** is explicit.
3. Fresh images start an unaccepted **Detect outline and fill** preview. Select the enclosed region, inspect any small-gap repair, then **Accept preview**. Sample actual deposit/background patches under difficult lighting; adjust color and brightness tolerance. Paint-add/remove, editable boundary vertices and manual drawing provide corrections without replacing concavities with a convex hull. Existing terrain exclusions remain active. Restored accepted analysis is preserved. Legacy immediate color-pixel selection remains under the clearly labeled advanced controls; it does not fill an enclosed rim.
4. Calibrate with the visible Rhino reference and magnified endpoint crosshair. The default **12.24 m is provisional**; camera HUD range is not ground scale. Calibrate each image. BMP, PNG, JPEG and WebP use the same working-image transform; original-to-working scales remain recorded.
5. Finish or cancel pending previews, drawing and calibration, then choose spacing and **Calculate layout**. Calculation cannot use an old accepted mask while a replacement preview is pending. **EDGE-ALLOWED — 0 m additional boundary inset** is the new-image default. Select conservative placement explicitly to compare it. Use **Older / Newer / Latest / Refresh / Save** near the canvas; new arrivals do not replace unfinished work.
6. **Export annotated deposit image** appends a wrapping metadata footer beneath the photograph. Standard PNG, print, CSV, layout JSON and portable projects include System, Body, PML, capture Latitude/Longitude, Amount, Density and Commodity. Structured outputs preserve capture time, record identity and provenance. Missing values stay explicit; incomplete and zero-candidate records can be saved.

Export filenames automatically use the saved System, Body, PML, Commodity, planned candidate count and abbreviated capture coordinates, with a record/revision suffix to distinguish multiple saves. An uncalculated layout is labeled `PlannedRigs-NotCalculated`. Filenames and exported contents use the same saved snapshot, so later edits do not change an export already in progress.

Completed edits have per-image local recovery, and **Save project** remains the portable backup. Version 1/2 projects migrate without acquiring today's PML or location; the original project stays unchanged and the screenshot fingerprint must still match. Review the recovery status, particularly when browser storage is unavailable. Journal capture coordinates are the Rhino's capture position, separate from deposit centers and candidate image-plane offsets.

Thumbnail browsing and individually movable/locked candidate markers are not included in beta.2. Actual rig-placement outcomes remain outside the geometric planner. Native Windows/browser workflow qualification is still required.

Keep original images and projects. Inspect visible screenshot content before sharing. Report reproducible problems with synthetic examples and no private site details.

Read the [Quick start](QUICKSTART.md), [Beta testing guidance](BETA_TESTING.md) and [Local operation and security notes](SECURITY.md) for setup, limitations and safe feedback.

## Development

Use Python 3.10+ and a modern Node.js runtime:

```
python -B tools/build.py
python -B -m unittest discover -s tests -p "test_*.py" -v
node --test
python -B tools/build.py --check
python -B tools/package.py --output ../packages
```

`src/shell.html`, `toolkit.css`, `png_export.js`, `rig.js`, `rig_session.js`, `detection.js`, `deposit_metadata.js` and `app.js` generate both self-contained pages. The template differs only at its two image placeholders. Players need no build step. Packages use explicit allowlists, fixed ZIP attributes and per-file hash inventories. Keep package output outside the source folder. The Source package includes the beta and security guidance and the MIT license notice; the Runtime package also includes the license notice.

Use synthetic fixtures only. Preserve exact exclusion semantics, bounded solver work, cancellation and scenario defaults. Continuous circle/polygon constraints complement raster masks. Freehand simplification uses 1.5 working pixels; malformed/self-intersecting drafts remain available for correction. Undo history is bounded and session-local. Legacy masks retain unrecoverable erased pixels until explicit boundary rebuilding.

Local projects keep a functional screenshot fingerprint for exact reconnection. **Standard exports deliberately include location and deposit metadata.** PNG sanitation removes unnecessary encoded ancillary chunks, but retains the requested visible footer and screenshot pixels. Treat screenshots, exports, recovery records and journal-derived metadata as private unless deliberately reviewed for sharing; they are not automatically redacted.

Commodity names and codes follow the SMART Field Command Picker. Credit: **SMART — Pseudo6626 / pseudonymous_cypher**, [pseudo-sci.com/smart](https://www.pseudo-sci.com/smart). Annotation does not require chat commands or network submission.

Inspired by Fumlop/Grumlop's EDRhinoSpotter screenshot-planning precedent. No third-party code is included. The illustrative Elite Dangerous gameplay screenshots were provided by the maintainer; game art and marks remain the property of their respective rights holders. This is an unofficial community utility, with no endorsement claimed. This software is available under the [MIT License](LICENSE); retain the copyright and permission notice when distributing copies or substantial portions.

See [development scope and qualification notes](CANDIDATE_NOTES.md) for the pre-release implementation history and remaining optional features. Those notes and the frozen beta.2 Source package retain development-era status text; the release status and download links above are current.
