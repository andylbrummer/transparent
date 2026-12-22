# Chicxulub impact: data sources and verification

What the `chicxulub-impact` layer draws, where it comes from and what was
checked, as of 2026-12-22. Nothing is fetched from outside at run time.

## The simulation

Collins et al. 2020, *A steeply-inclined trajectory for the Chicxulub
impact*, Nature Communications 11, 1480, doi:10.1038/s41467-020-15269-x. The
authors' output is on Zenodo, doi:10.5281/zenodo.3667833, CC BY 4.0. The layer
uses run `A60_v12`: an impactor 17 km across, at 12 km/s, 60° from the
horizontal.

Baked by `tools/pipeline/generate_chicxulub.py` from the five published
output files (0, 20, 180 and 300 s, and `tfinal`, whose time the file name
does not give, so the app says "the end of the simulation") into
`app/public/geo/chicxulub/`:

| File | What |
| --- | --- |
| `section-<key>.png` | The kinds of rock in the upright plane along the path, −140 to 140 km by −60 to 70 km |
| `surface-<key>.bin` | The surface of the rock on one side of that plane, on a 1 km grid, with its temperature |
| `chicxulub.json` | The moments, their sizes and the axes |

Nothing is drawn between the five moments: the authors published none.

## What is ours, not the authors'

- The place and direction. The run has neither. Its middle is put on the
  crater's (21.333° N, 89.5° W, Schmieder & Kring 2020) and its path is
  turned to come from the northeast, as the paper concludes. Others
  have argued for other directions.
- The ground it stands in is today's Yucatán. The run has no sea.
- The rock's colours. Hot rock is coloured by its temperature on a scale of
  our own, which is not its true glow.

## Checked

- `cmc` in the output is the share of a cell that is *filled*. Read as the
  empty share, it turns the section inside out.
- The impactor of the first file measures 17.0 km across, as the paper says.
- The bowl at 20 s is 30.5 km deep. Morgan et al. 2022
  (doi:10.1038/s43017-022-00283-y) give about 30 km for the deepest it got.
- `tools/pipeline/test_chicxulub.py` checks the surface on a ball and on flat
  ground.

## The waves

`seismic-waves` offers the impact as a source (`quake=chicxulub`): its place
is the crater's, its size (Mw about 10 to 11) that of DePalma et al. 2019,
doi:10.1073/pnas.1817407116, and its travel times those of today's Earth.
