import type { LayerDefinition } from '../types';

const planetMagnetospheres: LayerDefinition = {
  id: 'planet-magnetospheres',
  label: 'Planets’ magnetic fields',
  section: 'Sky',
  order: 56.5,
  legend: 'linear-gradient(90deg, #4d66ff, #4de6ff, #ffed99)',
  caption:
    'each planet’s own field from its published model, and the boundary the solar wind presses it into · drawn 40× life size, like the discs · 100 nT blue – 60,000 nT and more warm, the Earth’s own scale · models: the far field is bent in ways not drawn, and which way Neptune’s faces today is not known',
  credits: [
    {
      what: 'Magnetic field models of Mercury, Jupiter, Uranus and Neptune, as coefficient files',
      source:
        'Anderson et al. 2012; JRM33, Connerney et al. 2022; AH5, Herbert 2009; O8, Connerney et al. 1991; files from libinternalfield, © 2022 Matt James',
      licence: 'MIT',
      url: 'https://github.com/mattkjames7/libinternalfield',
    },
    {
      what: 'Magnetic field of Saturn (Cassini 11+)',
      source: 'Cao et al. 2020, Icarus 344, 113541',
      licence: 'published coefficients',
      url: 'https://doi.org/10.1016/j.icarus.2019.113541',
    },
    {
      what: 'Rotation of Uranus’s field',
      source: 'Lamy et al. 2025, Nature Astronomy, from Hubble’s views of its aurorae',
      licence: 'published value',
      url: 'https://doi.org/10.1038/s41550-025-02492-z',
    },
    {
      what: 'Shape of Mercury’s magnetopause',
      source: 'Winslow et al. 2013, J. Geophys. Res. Space Physics 118, from MESSENGER',
      licence: 'published formula',
      url: 'https://doi.org/10.1002/jgra.50237',
    },
    {
      what: 'Place of Venus’s bow shock',
      source: 'Russell et al. 1988, J. Geophys. Res. 93, from Pioneer Venus',
      licence: 'published values',
      url: 'https://doi.org/10.1029/JA093iA06p05461',
    },
    {
      what: 'Shape of Mars’s bow shock',
      source: 'Trotignon et al. 2006, Planet. Space Sci. 54, from Phobos 2 and Mars Global Surveyor',
      licence: 'published formula',
      url: 'https://doi.org/10.1016/j.pss.2006.01.003',
    },
    {
      what: 'Shape of Jupiter’s magnetopause',
      source: 'Rutala et al. 2025, arXiv:2502.09186',
      licence: 'published formula',
      url: 'https://arxiv.org/abs/2502.09186',
    },
    {
      what: 'Shape of Saturn’s magnetopause',
      source: 'Pilkington et al. 2015, J. Geophys. Res. Space Physics 120, from Cassini',
      licence: 'published formula',
      url: 'https://doi.org/10.1002/2015JA021290',
    },
    {
      what: 'Magnetopause crossing at Uranus',
      source: 'Ness et al. 1986, Science 233, from Voyager 2',
      licence: 'published value',
      url: 'https://doi.org/10.1126/science.233.4759.85',
    },
    {
      what: 'Magnetopause crossing at Neptune',
      source: 'Ness et al. 1989, Science 246, from Voyager 2',
      licence: 'published value',
      url: 'https://doi.org/10.1126/science.246.4936.1473',
    },
  ],
  load: async (context) => (await import('./magnetospheres')).createPlanetMagnetospheresLayer(context),
};

export default planetMagnetospheres;
