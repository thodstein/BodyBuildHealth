---
license: cc-by-4.0
language:
  - en
pretty_name: SportsReflector Open Biomechanics Dataset (v1.0)
size_categories:
  - n<1K
task_categories:
  - tabular-classification
  - question-answering
tags:
  - biomechanics
  - fitness
  - sports-science
  - pose-estimation
  - mediapipe
  - mcp
  - exercise
configs:
  - config_name: form_faults
    default: true
    data_files: "form-faults-108.csv"
  - config_name: substitutions
    data_files: "exercise-substitutions-108.csv"
---
# SportsReflector Open Biomechanics Dataset (v1.0)

Open-source **Form-Fault Taxonomy** (304 rules) and **Exercise Substitution Graph** (648 directed swap edges) covering **108 gym & strength exercises**, grounded in 5thâ€“95th percentile 3D MediaPipe joint-angle baselines under **CC BY 4.0**.

- **Interactive 3D Gallery & Live Pose Overlay:** [sportsreflector.com/animations](https://sportsreflector.com/animations)
- **3D Pose & Joint-Angle Dataset (20,603 frames):** [benjaminpires/sportsreflector-open-pose-3d](https://github.com/benjaminpires/sportsreflector-open-pose-3d)
- **npm Package (`@sportsreflector/animations`):** [npmjs.com/package/@sportsreflector/animations](https://www.npmjs.com/package/@sportsreflector/animations)
- **Remote MCP Server for AI Agents:** [sportsreflector.com/developers/mcp](https://sportsreflector.com/developers/mcp)
- **AI-Score Your Own Lifts (iOS):** [SportsReflector AI Coach](https://sportsreflector.com/go/score-lift?utm_source=github_biomechanics&utm_medium=readme)

## Files Included

| File | Description | Records |
| --- | --- | --- |
| `form-faults-108.json` / `form-faults-latest.json` | Exercise-specific form faults, MediaPipe angle detection rules, coaching cues, injury risk areas, and regression links | 108 exercises / 304 fault rules |
| `form-faults-108.csv` | Flat tabular export of all form-fault rules | 304 rows |
| `exercise-substitutions-108.json` / `exercise-substitutions-latest.json` | Verified substitute graph ranked by movement pattern, muscle overlap, and 3D ROM cosine similarity | 108 exercises / 648 directed edges |
| `exercise-substitutions-108.csv` | Flat tabular export of all substitute pairs and swap tags | 648 rows |

## Live CDN Endpoints (Auto-Sync Friendly)

```text
https://cdn.jsdelivr.net/gh/benjaminpires/sportsreflector-open-biomechanics@main/form-faults-latest.json
https://cdn.jsdelivr.net/gh/benjaminpires/sportsreflector-open-biomechanics@main/exercise-substitutions-latest.json
```

## Swap Tags

Substitutes include machine-readable biomechanical and equipment tags:
`same_movement_pattern`, `home_bodyweight_swap`, `dumbbell_only_swap`, `machine_guided_swap`, `cable_constant_tension`, `lower_back_friendly`, `knee_friendly`, `shoulder_friendly`, `beginner_regression`, `load_progression`.

## License & Attribution (CC BY 4.0)

Free for research, apps, AI agents, and commercial products with attribution to **SportsReflector (https://sportsreflector.com/animations) â€” CC BY 4.0**.
