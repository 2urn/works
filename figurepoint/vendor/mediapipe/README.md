# MediaPipe Tasks Vision 0.10.21 (pinned copy) and the hand model

Used by `airdraw.js` (Point Player's Draw) (pinch to draw), so hand tracking works with no internet at a venue.

- `vision_bundle.mjs`, `wasm/`: from the npm package `@mediapipe/tasks-vision@0.10.21`, unchanged.
- `hand_landmarker.task`: Google's Hand Landmarker model (float16, version 1), fetched unchanged from
  `storage.googleapis.com/mediapipe-models/hand_landmarker/hand_landmarker/float16/1/hand_landmarker.task`
  by the workflow **Hand model** (`.github/workflows/hand-model.yml`); run it again to refresh.

Both are © Google LLC, licensed under the Apache License 2.0 (`LICENSE` beside this file).
Source: https://github.com/google-ai-edge/mediapipe · Model card: https://ai.google.dev/edge/mediapipe/solutions/vision/hand_landmarker
If the model file is missing, airdraw.js falls back to jsDelivr and Google's copy.
