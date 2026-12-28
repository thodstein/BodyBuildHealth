# Attribution — arm-muscles.glb

`public/models/arm-muscles.glb` is an adapted work built from **BodyParts3D 4.0**.

## Credit line

> Anatomy: BodyParts3D © The Database Center for Life Science (DBCLS),
> licensed under Creative Commons Attribution 4.0 International (CC BY 4.0).
> Modified by BodyBuildHealth (`scripts/build-arm-muscles-glb.mjs`): subset of
> individual arm/shoulder-girdle muscles and arm bones, converted from OBJ to
> a single GLB, re-centred and converted to metres/Y-up.

Source: https://dbarchive.biosciencedbc.jp/data/bodyparts3d/LATEST/
(`isa_BP3D_4.0_obj_99.zip`, `isa_element_parts.txt`). Licence:
https://creativecommons.org/licenses/by/4.0/legalcode

## What is in the asset

- 55 muscles per side (110 meshes, names `<muscle>_r` / `<muscle>_l`):
  biceps brachii (long/short head), triceps brachii (long/lateral/medial head),
  coracobrachialis, brachialis, brachioradialis, anconeus,
  deltoid (acromial/clavicular/spinal part),
  supraspinatus, infraspinatus, teres minor, teres major, subscapularis,
  serratus anterior, trapezius (ascending/transverse/descending part), levator scapulae,
  pronator teres (humeral/ulnar head), pronator quadratus, supinator,
  flexor carpi radialis, flexor carpi ulnaris (humeral/ulnar head), palmaris longus,
  flexor digitorum superficialis (2 parts), flexor digitorum profundus, flexor pollicis longus,
  extensor carpi radialis longus/brevis, extensor carpi ulnaris (2 parts),
  extensor digitorum, extensor indicis, extensor pollicis longus/brevis,
  abductor pollicis longus, abductor pollicis brevis, flexor pollicis brevis
  (including superficial head), opponens pollicis, adductor pollicis (oblique/transverse head),
  abductor digiti minimi, flexor digiti minimi brevis, opponens digiti minimi,
  dorsal interossei, lumbricals, palmar interossei.
- 5 arm bones per side (10 meshes): humerus, radius, ulna, scapula, clavicle.
- 120 meshes total, ~400k triangles, ~9.5 MB. No decimation is applied; normals come
  from the source OBJ files. Coordinates are metres, Y-up, centred on the muscle
  bounding box (anchors for shoulder/elbow/wrist are written to
  `src/data/biomechanics/arm-muscles-meta.json`).

Not included: latissimus dorsi and trunk muscles (`back_pressure`, `core_anchor`
stay as text notes in the UI).

## Rebuild

```bash
node scripts/build-arm-muscles-glb.mjs
```

The script downloads the BodyParts3D zip to `%TEMP%/opencode/bp3d` once, extracts
only the needed FJ objects (pure Node, no external deps), and regenerates
`public/models/arm-muscles.glb` and `src/data/biomechanics/arm-muscles-meta.json`.

Note: visible UI text does not show source or licence brand names (the app keeps
attribution in this file, as with `OPEN_ANATOMY_ATTRIBUTION.md`).
