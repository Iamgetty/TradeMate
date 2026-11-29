# Native verification engine selection — research decision record

**Reviewed:** 2026-11-29  
**Scope:** local, stateless engines for document authenticity, 1:1 face matching, and presentation-attack detection (liveness)  
**Status:** research only — no model selected, downloaded, bundled, activated, or approved for production

## Decision

Keep the native pipeline fail-closed. Do not emit a positive verification result from a research/demo model or from OCR/MRZ parsing alone. The current four-stage orchestration contract remains the boundary; this record does not claim that the three missing engines exist.

No candidate reviewed on this date clears all legal, technical, privacy, and evaluation gates for production use. Continue with a replaceable local-engine interface and synthetic-only qualification work. Do not use real identity documents, real faces, customer evidence, or external provider sandboxes in this phase.

## Candidate review

### 1. Face matching (1:1)

**OpenCV Zoo SFace — conditional research candidate; not approved.**

- Upstream model directory describes SFace as a MobileFaceNet-derived model and publishes an Apache-2.0 license for the directory and model files: https://github.com/opencv/opencv_zoo/tree/main/models/face_recognition_sface
- The model README reports its own evaluation figures, but these are not a substitute for independent evaluation on the intended population, capture devices, image-quality distribution, and operating thresholds.
- Public upstream issues #313 and #318 (opened 2026) ask for explicit clarification of the exact checkpoint's training-data provenance and upstream authorization for commercial use: https://github.com/opencv/opencv_zoo/issues/313 and https://github.com/opencv/opencv_zoo/issues/318
- **Disposition:** do not bundle or use for decisions until the rights holder/upstream maintainers provide written, checkpoint-specific confirmation covering commercial inference and any redistribution, and training-data provenance has been reviewed. A directory-level license is useful evidence but does not resolve the outstanding provenance questions.

**InsightFace buffalo_l / antelopev2 — not approved without separate commercial license.**

- InsightFace states that its code is MIT, while its published pretrained models are for non-commercial research; it directs commercial users to obtain a separate model license: https://github.com/deepinsight/insightface#license and https://www.insightface.ai/solutions/face-recognition-licensing
- **Disposition:** exclude public pretrained weights from commercial builds unless a signed license for the exact model artifacts is obtained and recorded. The code license must not be mistaken for a model-weight license.

### 2. Liveness / presentation-attack detection

**Faceplugin Open-Source Face Liveness Detection SDK — limited research candidate; not approved.**

- Repository: https://github.com/Faceplugin-ltd/Open-Source-Face-Liveness-Detection-SDK
- The repository declares MIT-0 for code and weights and describes a MobileNetV2 classifier for a single image. It explicitly has no face-detection step; it resizes the whole image to 224×224 and exposes an adjustable threshold.
- The public repository currently presents a very small history and does not provide independent PAD test evidence in the reviewed material.
- A single-image RGB classifier cannot by itself establish robust resistance to video replay, virtual-camera injection, masks, deepfakes, or other attack instruments.
- **Disposition:** at most a synthetic/local engineering experiment after source, dependency, and weight hashes are pinned. Never treat its default threshold or README claims as a production decision threshold. Production consideration requires independent PAD evaluation (including attack-presentation classes, bona-fide error rates, device/camera variation, and demographic analysis) and an accredited lab report or equivalent evidence. Assess ISO/IEC 30107-3 alignment and applicable iBeta PAD test evidence; do not claim certification unless independently documented.

### 3. Document authenticity

**No production model selected.**

- PhotoHolmes is a useful image-manipulation-forensics research framework, but its listed datasets cover generic splicing, copy-move, object removal, and acquisition-pipeline changes; that is not equivalent to validating passports or national identity cards: https://github.com/photoholmes/photoholmes
- FantasyID is a relevant ID-document manipulation research dataset and its paper describes commercial-use availability, but it is a dataset, not a validated production authenticity model: https://publications.idiap.ch/attachments/papers/2025/Korshunov_IJCB-2_2025.pdf
- **Disposition:** do not convert generic image-forensics scores into `DOCUMENT_AUTHENTICITY_CONFIRMED`. Build a synthetic-only evaluation harness first. Separate (a) image tamper/manipulation signals, (b) template/layout and security-feature checks, and (c) authoritative issuer/registry validation. These are different claims and require different evidence. No security-feature claim may be made without country/document-type-specific reference material and validation.

## Mandatory acceptance gates before any model can emit a positive reason code

1. **Artifact identity:** exact upstream repository, release/commit, model architecture, file inventory, SHA-256 for every weight, tokenizer/config/runtime asset, and reproducible offline packaging. No mutable `latest` downloads or runtime network fetches.
2. **Rights and provenance:** separate code, weight, and training-data review; written commercial-use and redistribution permissions where needed; notices/attribution; export and privacy review; no unresolved dataset restrictions.
3. **Input isolation:** bounded image decoding in a constrained worker/process; strict format validation; no network egress; no filesystem/object storage; no model/provider telemetry containing evidence; bounded CPU/memory/time; kill-on-timeout; best-effort buffer/reference clearing.
4. **Evaluation corpus:** synthetic/non-personal fixtures first. Dataset terms, subject rights, geography, and intended-use permissions must be documented before any non-synthetic corpus is considered. No real customer evidence in development or qualification.
5. **Face-match metrics:** independently held-out 1:1 pairs; ROC/DET; false-match and false-non-match rates at the selected operating point; threshold calibration; image quality and demographic subgroup analysis; pose, lighting, camera, age and compression variation. No generic accuracy percentage as the sole acceptance metric.
6. **PAD metrics:** bona-fide presentation classification error and attack presentation classification error by attack instrument; print, screen/video replay, masks and relevant injection/deepfake threats; device/camera and subgroup analysis; independent lab evidence. A single still image cannot be represented as active or challenge-response liveness.
7. **Document metrics:** held-out authentic and manipulated synthetic documents; false acceptance and false rejection by document family, manipulation type, image quality, capture path and language; localization/traceability of signals; no claim of issuer validation unless an authorized issuer source is actually checked.
8. **Decision policy:** calibrated thresholds, explicit inconclusive/manual-review bands, conservative aggregation, documented fallback, and independent security review. No model may self-assert a positive reason code without the stage adapter validating its output schema and policy.
9. **Release gates:** threat-model review, privacy/legal approval, reproducible qualification run in CI, immutable model manifest, dependency/SBOM/license inventory, and explicit product-owner approval before deployment.

## Integration constraints

- Preserve the current stage keys and normalized reason-code contract.
- Keep engines behind injected adapters; do not add provider activation, external sandbox access, real-data paths, or deployment configuration as part of this research record.
- Evidence is transient and in-memory only. No database, cache, queue, object storage, filesystem spool, durable idempotency, or evidence-bearing logs/traces/metrics.
- Return only normalized outcomes and allowlisted reason codes. Do not return embeddings, biometric templates, MRZ fields, model internals, raw provider/model responses, or confidence values that reveal sensitive data.
- Managed runtimes do not guarantee physical memory erasure; document clearing as best-effort only.
- If any mandatory gate fails or an engine is unavailable, return `inconclusive`, `manual_review`, or `not_supported` as appropriate — never a positive verification.

## Immediate next engineering work

1. Add synthetic-only contract and adapter tests for each missing stage, including timeout, malformed output, invalid score, and fail-closed behavior.
2. Build a repeatable benchmark harness that accepts only synthetic fixtures and produces aggregate metrics with no image retention or image-derived identifiers.
3. Resolve SFace checkpoint rights/provenance before any face model asset is acquired.
4. Compare liveness candidates only after obtaining pinned artifacts and independent PAD evidence; do not equate a permissive code license with model quality.
5. Keep document authenticity unimplemented until document-specific signals and a defensible evaluation corpus are available.

## Source notes

All candidate statements above are preliminary desk research as of the review date, not legal advice, certification, independent performance validation, or vendor approval. Re-check upstream licenses, commits, and artifacts at the point of any future selection.
