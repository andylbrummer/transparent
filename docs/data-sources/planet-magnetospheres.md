# Planets' magnetic fields: data sources and verification

What the `planet-magnetospheres` layer draws, where it comes from and what
was checked, as of 2026-12-22. Nothing is fetched at run time.

## The fields

Spherical harmonic models of each planet's internal field, baked by
`tools/pipeline/generate_planet_fields.py` into
`packages/core/src/magnetic/planet-field-data.ts`.

| Planet | Model | Citation |
| --- | --- | --- |
| Mercury | Anderson et al. 2012 | doi:10.1029/2012JE004159 |
| Jupiter | JRM33 | Connerney et al. 2022, doi:10.1029/2021JE007055 |
| Saturn | Cassini 11+ | Cao et al. 2020, doi:10.1016/j.icarus.2019.113541 |
| Uranus | AH5 | Herbert 2009, doi:10.1029/2009JA014394 |
| Neptune | O8 | Connerney et al. 1991, doi:10.1029/91JA01165 |

The coefficient files are those of
[libinternalfield](https://github.com/mattkjames7/libinternalfield) (MIT,
© 2022 Matt James), except Saturn's, which are the paper's.

Uranus's field turns with the period of Lamy et al. 2025
(doi:10.1038/s41550-025-02492-z), 17 h 14 min 52.310 s, from its place at
Voyager 2's visit. NAIF's frame kernel `vg2_uls_v01.tf` gives the turn
between that longitude system and the IAU's.

## The boundaries

| Planet | Drawn | Source |
| --- | --- | --- |
| Mercury | magnetopause, nose 1.45 radii from the dipole's centre | Winslow et al. 2013, doi:10.1002/jgra.50237 |
| Venus | two rings where the bow shock crosses the terminator, 2.14 and 2.40 radii | Russell et al. 1988, doi:10.1029/JA093iA06p05461 |
| Mars | bow shock, a conic | Trotignon et al. 2006, doi:10.1016/j.pss.2006.01.003 |
| Jupiter | magnetopause, form S97*, at a solar wind pressure of 0.071 nPa | Rutala et al. 2025, arXiv:2502.09186, table 2 |
| Saturn | magnetopause, nose at 27.1 radii | Pilkington et al. 2015, doi:10.1002/2015JA021290, table 1 |
| Uranus | a small ring at 18.0 radii, one crossing | Ness et al. 1986, doi:10.1126/science.233.4759.85 |
| Neptune | a small ring at 26.5 radii, one crossing | Ness et al. 1989, doi:10.1126/science.246.4936.1473 |

These are typical places, not today's: no spacecraft measures the solar
wind at every planet. Pilkington's table does not state its unit of
pressure where we read it; nanopascals are assumed.

## What is not right, or not drawn

- **Neptune's facing.** Its rotation is not known well enough to carry the
  field's direction from 1989 to now. Its tilt and shape are the model's;
  which way it is turned today is arbitrary.
- **The far field.** The models hold only what the planet itself makes. Far
  out, the solar wind and the giants' ring currents bend the lines. Lines
  are followed through the inner part only, and those that leave fade out.
- **Saturn's magnetopause** is 19% flatter over the poles in the same paper;
  the surface drawn is round.
- **Jupiter's bow shock** is left out: the published fit puts it almost on
  the magnetopause at this pressure.
- **Mars's magnetised crust** is not drawn.

## Drawing choices

Everything is 40× life size, as the planets' discs are. The colours are the
Earth's field layer's scale, 100 nT to 60,000 nT: Jupiter goes far past its
end. Lines start in rings of twelve about the dipole.

## Verification

`planet-fields.test.ts` holds the dipole tilts and strengths, that each
field has no divergence, and Uranus's epoch and period.
`magnetospheres.test.ts` holds that the lines close, stay inside the
boundary, and that each boundary's nose is where its paper puts it. The
harmonic sum is the one the Earth's field uses, tested against NOAA's values.
