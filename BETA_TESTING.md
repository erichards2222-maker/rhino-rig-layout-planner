# Community beta — Rhino Rig Layout Planner

**Status: scoped version 3 development candidate / Experimental. Owner acceptance, merge and release are pending.** The existing published `v0.1.0-beta.1` remains separate. Synthetic source tests do not qualify the complete final Windows/browser editor workflow on the maintainer's gaming PC. Reviewers should report reproducible bugs without disclosing mining sites or private data.

## What it does

- Load an overhead Elite Dangerous screenshot; preview a purple perimeter and select its enclosed fill, or sample real deposit/background colors under difficult lighting.
- Correct the outline with paint or boundary handles, add editable polygon/freehand/circle exclusions, undo/redo changes and reset individual analysis layers.
- Keep a continuing manual Current PML while preserving each image's own saved PML, commodity and independent HUD Amount/Density observations.
- Optionally attach original Screenshot journal capture position/provenance. Ambiguous/unmatched images never receive a guessed recent position.
- Calibrate using a visible Rhino reference (default 12.24 m **provisional**, not verified by Frontier).
- Display finite geometric candidate rig centers with **EDGE-ALLOWED — 0 m additional boundary inset** by default; compare against optional conservative inset.
- Recover per-image edits locally, migrate old supported projects, save/reopen portable projects, and export metadata-complete PNG, print, candidate CSV and layout JSON.

**The numbers are not verified rig capacity, guaranteed deployable sites, or accurate terrain/legal footprints.** The camera HUD range is not an image ground scale. Use normal in-game judgment.

## Running it

Download the Runtime ZIP associated with the beta release; extract all files together. On Windows, with Python 3.10+ and Tk installed, launch `Start Rig Planner.pyw`, choose a local screenshots folder once and use Older / Newer / Latest. Keep the small local launcher window open. Without Python, open `index.html` in a browser and select screenshots manually. No network account, extension, admin privileges, or external service is needed.

The optional Python companion reads the selected screenshot directory and, only after selection, the local journal directory. It serves the viewer on **127.0.0.1 only**, requiring an ephemeral local authorization token. Originals remain unchanged. Recovery and manual PML defaults persist in separate local settings/records. No screenshot or journal upload occurs. Review source and run it only if comfortable. **Do not disable Windows security settings to run it.**

## Sharing feedback safely

Useful feedback: operating system, Python version, browser version, precise reproduction steps, and whether an item affected screenshot navigation, metadata, detection, scale, export or save/reopen. Use synthetic screenshots and journals. Standard PNG/print/CSV/JSON/project outputs intentionally contain capture location and deposit metadata; the PNG footer is visible, and structured files retain provenance. They are not automatically redacted. Never post private screenshots, journal events, identifying derivatives or local recovery records in public issues/CI. The application does not send diagnostics automatically.

Known validation gap: final Windows/Firefox image-editor, folder-picker, print, save/reopen and keyboard-focus GUI testing remains incomplete. If those fail, report them as bugs, not as verified working behavior.

For candidate acceptance, check the PML 4 → images A/B → PML 7 → image C sequence; revisiting/correcting A must not change B, C or the next default. Simulate delayed Screenshot events, reused names, incomplete writes and old copied images. Unmatched/historical imports should remain unrecorded unless explicitly entered; manual new captures require the **This is a new capture** checkbox. Check the body-change reminder, all SMART commodity distinctions, independent Amount/Density controls, and explicit reuse.

Compare all eight required fields across annotated PNG, print, candidate CSV, layout JSON and reopened projects, including long names, incomplete records and zero candidates. Check recovery after restart, image fingerprint refusal, and v1/v2 migration without today's location/PML. Verify that a fresh outlined image begins with no accepted mask: select its interior, inspect the preview, then explicitly accept. Calculate must stay disabled and reject direct calls during replacement previews, zero-vertex drawing, active drags and unfinished calibration. Cancel must retain accepted analysis; saved/recovered masks must bypass fresh detection. Compare the legacy advanced color-pixel mask separately, without adjusting scale or spacing to target a count. Inspect outline previews, small-gap repairs, sampled colors, paint/vertex corrections, exclusions, Undo/Redo and the endpoint loupe. Original screenshots must remain unchanged. Thumbnail browsing and moving/locking candidate markers are not implemented in this candidate.

## Attribution

This is an unofficial Elite Dangerous community utility and is not associated with or endorsed by Frontier Developments. The Rhino vehicle/game assets and names belong to their respective rights holders. The general idea of screenshot-guided rig planning acknowledges the prior public work of **Fumlop/Grumlop (EDRhinoSpotter)**; no source code or imagery from that project is included.

Commodity labels/codes follow the SMART Field Command Picker. Credit: **SMART — Pseudo6626 / pseudonymous_cypher**, [pseudo-sci.com/smart](https://www.pseudo-sci.com/smart). Metadata annotation does not require sending an Elite chat command or submitting anything online.

## Source licensing

Released under the [MIT License](LICENSE). Redistributions must preserve its copyright and permission notice. The license covers the author's software, not third-party game assets or trademarks.
