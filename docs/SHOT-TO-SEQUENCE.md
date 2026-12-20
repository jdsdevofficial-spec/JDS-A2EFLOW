# Shot-to-sequence workflow

Director Studio stores ordered, revisioned shot snapshots inside the workflow's `previzScene`. Previsualization, review, comments, and approval are local workflow operations and do not submit a model request. Only an explicitly approved revision can be prepared as a generation node. Preparing it creates a canvas node and links the shot ID/revision; it is **not** a paid submission. The node uses the existing run approval flow, which must show the live estimate, denomination, and request settings before a user confirms. Unknown or ambiguous A2E request variants stay unpriced and blocked; any optional USD equivalent uses the user's per-profile rate and is never derived from Cheap.dev prices.

## Run and result linkage

Each generated canvas node carries `previzShotId` and `previzShotRevision` in its persisted node data. The shot stores the associated run node ID and result links. Canvas runtime remains authoritative for submitted/processing/failed/completed status, estimates, and reported charges. A failed run is not silently retried; start another run only after reviewing the existing run and its gate. A new shot revision is required before preparing another generation for the same shot revision.

## Sequence assembly and interchange

The existing Storyboard Studio is the lightweight timeline and preview. Its clip ordering, per-clip duration overrides, source-in offsets, audio URL/start/gain tracks, selected frame, aspect ratio, and caption-burn preference are persisted in the workflow's optional `storyboardPlan`. The browser WebM exporter seeks to video source-in offsets and mixes placed audio tracks in real time. Remote audio must be fetchable with CORS; if not, export fails with an actionable message rather than silently producing a muted deliverable. The timeline derives playable clips from completed canvas outputs; shot-linked incomplete and failed runs remain listed separately so they do not disappear from the sequence view. Available interchange includes WebM browser export, SRT, JSON EDL (including audio placement metadata), and an FFmpeg concat manifest (video source in/out directives). Audio URLs are not downloaded or bundled by the FFmpeg manifest, and trim points are seconds rather than frame-accurate timecode.

## Shared references and portability limits

Shot references are stored as URL strings with editable per-URL provenance notes in each shot revision. These notes and shot comments are included in the workflow file and travel when that workflow is shared; they are not real-time multi-user collaboration or an independent attribution service. The workflow does not verify ownership, licensing, remote availability, or whether a provider accepts a particular reference type. Providers may require a publicly reachable URL; local-only data URLs are not interchangeable external references. Workflow/EDL exports preserve links and metadata, not a guaranteed self-contained package of remote assets.

## Metrics to evaluate

The persisted shot, approval, node, result, quote, and run-history records provide the raw events for these product metrics. Calculate them from timestamps and linked IDs; do not infer charges where the provider did not report one.

- **Previz-to-shot creation:** captured preview timestamp to saved shot creation timestamp.
- **Approval-to-generation conversion:** approved revisions with a linked submitted run divided by all approved revisions (report by cohort).
- **Approved-to-result time:** first submission timestamp to first successful result timestamp, excluding revisions with no successful result and reporting failures separately.
- **Revision linkage rate:** generated nodes with a valid shot ID/revision that resolves to a saved shot revision divided by all generated nodes created from shots.
- **Estimate-versus-actual variance:** compare estimates and actual charges only when both use the same provider-reported currency/unit and refer to the same run; report missing actuals separately. A user-entered A2E USD equivalent is approximate and must not be compared with an official USD charge as if it were a provider quote.

These are definitions, not a claim that a remote analytics pipeline currently collects or exports the events. Workflow files remain the user-controlled source of truth.
