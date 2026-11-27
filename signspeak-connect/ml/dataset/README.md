# Dataset
`landmarks.csv` is created by `ml/collect_landmarks.py`: one row per frame, `label` + 126 numbers
(left-hand 63 + right-hand 63, wrist-relative and scale-normalised). No images or video are stored.
To use an existing ISL image dataset instead, run MediaPipe Hands over its images and write rows with
`app.features.build_features(hands, width/height)` so the format matches.
