# Solar storms: data sources and verification

What the four `storm-*` layers draw, where it comes from and what was
checked, as of 2026-12-22. Nothing is fetched from outside at run time:
`tools/pipeline/generate_storm_2024.py` bakes it all into
`app/public/space/storm-2024/`.

## The flare and its cloud, 9 May 2024

| Layer | Data | Terms |
| --- | --- | --- |
| `storm-sun-2024` | SDO browse images (HMI and AIA), 1024 px, within ten minutes of the flare's peak; six at 131 Å from 08:45 to 10:05 UT | not copyrighted, credit requested |
| `storm-cloud-2024` | SOHO/LASCO C3 frames, each less the one of 09:18 UT | free for education and non-commercial use, credit requested |

NOAA's event list (goes_xray_event_list_2024.txt, NASA GSFC) has the flare as
X2.2, from 08:45 to 09:36 UT with its peak at 09:13, in active region 13664.

A difference frame shows what grew brighter, not what is there. It is
stretched nine times, after the first two steps of 255 are taken off as grain,
and its colour is ours. Two planets in the field are blanked out.

## The storm, 10 and 11 May 2024

| Layer | Data | Terms |
| --- | --- | --- |
| `storm-shield` | OMNI 5-minute solar wind, doi:10.48322/gbpg-5r77, through the magnetopause model of Shue et al. 1998, doi:10.1029/98JA01103 | public domain; published formula |
| `storm-aurora-2024` | ARCTICS survey, doi:10.5281/zenodo.12732615 | CC BY 4.0 |

The magnetopause is a model, and labelled as one. For 1859 the speed and the
magnetic field are those Tsurutani et al. 2003 (doi:10.1029/2002JA009504)
reckoned from the cloud's travel time. Nobody measured its density, so the
layer draws three edges, for 5, 20 and 50 protons per cm³.

Reports of aurora from before the shock (17:05 UT on 10 May, Hayakawa et al.
2025, doi:10.3847/1538-4357/ad9335) or after 11 May are left out: 637 remain.
They follow the people asked, not the aurora, so a gap means nothing.

## Checked

- The Sun's edge was fitted in the HMI, 1700 Å and 1600 Å images, and its
  centre is within a pixel of the middle of each. The layer uses the
  instruments' own pixel scales; the fits agree with them within 1%.
- The model's nose comes closest at 10:00 UT on 11 May, at 4.7 Earth radii.
  Hayakawa et al. 2025 give about 5.0. Geostationary satellites stand at 6.6.
- `app/src/layers/storm/storm.test.ts` checks the baked files, the clock and
  the model.
