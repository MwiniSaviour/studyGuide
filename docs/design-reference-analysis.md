# Design reference analysis: `Design_test`

Sources: `C:\Users\pc\Downloads\Design_test` — `taste8.jpg`, `test4.jpg`, `taste7.jpg`, `taste6.jpg`, `taste5.jpg`, `test1.jpg`, `test3.jpg`, `test2.jpg`.

Method: three parallel agents analyzed all eight images independently: color/typography, layout/components, and craft/creative patterns. This report synthesizes their findings. These are mobile lock-screen concept posters, not landing pages. The transferable unit is a compositional device, not a page template.

## Design read

Reading these as: editorial, type-led, high-variance visual systems for design-conscious audiences, with near-monochrome palettes, one accent used as punctuation, asymmetric grids, and real material texture. Dials inferred: `DESIGN_VARIANCE 8-9`, `MOTION_INTENSITY 4-6`, `VISUAL_DENSITY 3-4`.

## What makes them great

### 1. Extreme type-scale contrast, no middle tier
Every strong image has one dominant display numeral/word at roughly 4-10x the body size, then micro-copy. There is almost no "subhead" middle band. This creates instant hierarchy and makes the empty space feel intentional.

### 2. Near-monochrome palette with one disciplined accent
Seven of eight UIs are achromatic or warm-paper monochrome. Accent color appears as one job only: an orange arc, a red hairline tick, a pink numeral, a single colored word. Neutral temperature is deliberate: warm paper/charcoal pairs with orange/red editorial accents; true black/white/silver pairs with pink/red or no accent for a colder technical feel.

### 3. Structure by hairlines, rails, and negative space
Cards are rare. Structure comes from 1px rules, dashed guides, vertical rails, crosshair grids, and edge anchoring. Negative space is active: 40-60% of the composition is empty, with content hugging a left, right, or bottom edge.

### 4. One authored idea per composition
Each poster has one memorable device: a radial app orbit, a foggy railway photo, an S-curve wave, a handwritten scribble over a grid, a waveform scrubber, a pen casting a real shadow, a blurred walking figure. This is the strongest separator from generic template output.

### 5. Texture and material truth
Paper grain, film grain, photographic fog, fabric surfaces, matte plastic, glass blur, and real cast shadows give depth. Even minimal compositions are not perfectly smooth. Texture is art-directed, not a generic noise overlay.

### 6. One kinetic affordance in a still
The waveform, progress arc, fill level, blur trail, or floating object with shadow implies motion without animating everything. This is a useful bridge between visual design and motion intensity.

### 7. Icons as a system, not decoration
Uniform outline strokes, consistent spacing, and deliberate structures: icon rails, docks, pagination dots, segmented toggles, or loose constellations. Active states are communicated by weight, fill, or a pill, not a new hue.

### 8. Atmospheric images, not thumbnails
When photography appears, it bleeds to an edge, is desaturated, fogged, or motion-blurred, and supports the type rather than competing with it. The environment carries mood color; the UI stays neutral.

## Per-image highlights

- `taste8.jpg`: warm charcoal-to-ember gradient, radial launcher, dashed guide, ghost numeral, single orange accent. Strong "motion implied by arc" device.
- `test4.jpg`: cream paper, enormous `08`, vertical weekday, hairline spine, foggy rail photo bleeding off the bottom. Best editorial calm.
- `taste7.jpg`: dark fintech glass panels and charts. Useful for layered depth and data-as-texture, but also the clearest slop warning: generic glass, fake precise numbers, low-contrast micro text.
- `taste6.jpg`: black field, giant `7`, crosshair hairlines, rotated date, handwritten scribble. Brutalist-editorial, one human imperfection.
- `taste5.jpg`: black/white S-wave, giant `31`, tiny red ticks. Sculptural and gallery-clean.
- `test1.jpg`: B&W mountain photo, thin stacked numerals, red playhead in waveform. Strongest implied-motion component.
- `test3.jpg`: white field, `TO DAY` with one orange word, real pen casting a shadow, loose icon constellation. Best physical-object hero device.
- `test2.jpg`: cream field, stacked `15 / 29`, blurred photo column, vertical caption rail, uniform dark icon shelf. Poetic, atmospheric.

## Anti-patterns observed

- Broken or corporate-poetry copy: "Seems with temperature 15°C", "IT'LL BE HEAVY INTENSITY RAIN", repeated weather formulas.
- Rotated body copy and tiny low-contrast micro text.
- `3ZO FEB` style gimmicks that read as typos.
- Multiple accent hues or accent used as a full background.
- Glassmorphism-as-design: overlapping translucent panels, meaningless rings, invented precise numbers.
- Vivid mesh blur used as a UI background instead of an environment layer.
- Radial/icon constellations without labels, logical DOM order, or accessibility.

## Concrete skill additions

1. Add a new section **4.12 Editorial Concept-Art Translation** with the transfer rules: extreme type scale, one accent punctuation, hairline structure, one authored idea, one kinetic affordance, art-directed texture, environment/warm-cool split, real object hero option, controlled rotation, spatial icon systems, and named anti-patterns.
2. Strengthen existing color/typography rules with cross-image specifics: one neutral family + at most one accent hue; warm/cool temperature pairing; uppercase only for short labels; display numerals at 4-10x body.
3. Add named anti-patterns to Section 9: *Glass-Panel Fintech Montage*, *Mesh-Blur-as-UI*, *Corporate Poetry Copy*, and *Rotated Body Copy*.
4. State explicitly that lock-screen concept art is a source of compositional devices, not a layout template library.

## Outcome

The `design-taste-frontend` skill has been updated with these rules. Because skill files load at startup, restart opencode before relying on the updated skill in a new session.
