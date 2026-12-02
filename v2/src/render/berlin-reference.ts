/** Public dimensions are separate from uncalibrated photographic proportions. */
export const BERLIN_REFERENCE = {
  schemaVersion: 'poseidon-berlin-reference/2',
  shipId: 'berlin',
  imo: '9540118',
  yearBuilt: 2023,
  sources: {
    vesselIdentity: 'https://www.hapag-lloyd.com/en/services-information/cargo-fleet/vessels/vessel/berlin-express.html',
    brochure: 'https://www.hapag-lloyd.com/content/dam/website/downloads/pdf/23291_Broschuere%2BPressekit_HamburgExpress_Class_e_final.pdf',
    broadside: 'https://www.hapag-lloyd.com/content/dam/website/images/press_and_media/HLAG_16-9_BerlinExpress-OS260923.jpg',
    oblique: 'https://www.hapag-lloyd.com/content/website/en/company/press/photos-videos/vessels/jcr%3Acontent/par/medialibrarymodule_e/mediapar/imagemodule_7a15/desktop.image.img.transform/lightbox/c-1759762764765.jpg/a-1759760151000.jpg/HLAG_BerlinExpress_1280x800.jpg',
  },
  published: {
    lengthM: 399, beamM: 61, keelToMainDeckM: 33.2, referenceDraftM: 16.3,
    propellerDiameterM: 10.3, propellerBlades: 6, rudderAreaM2: 115,
    anchorLengthM: 6.2, anchorWidthM: 4.2,
    provenance: 'Hapag-Lloyd Berlin Express brochure, printed pages 8–9; dimensions, not a lines plan',
  },
  photographicEstimates: {
    bridgeCenterZOverLength: .156, bridgeRatioUncertainty: .020,
    bridgeCenterRangeZOverLength: [.140, .175],
    funnelCenterZOverLength: -.324, funnelRatioUncertainty: .020,
    funnelCenterRangeZOverLength: [-.340, -.305],
    cargoForeEndZOverLength: .415, cargoAftEndZOverLength: -.493,
    bridgeRoofAboveDeckM: 39.2, mastAboveRoofM: 7.0,
    containerHeightM: 2.896, containerBayTierRange: [8, 11], visibleRowTierRange: [6, 11],
    rangeProvenance: 'reports/stage2/references.json photoAnchors interpretationRangeU minus 0.5; +/-0.020 is a conservative envelope, not calibrated measurement error',
    provenance: 'OS260923 broadside and official oblique photograph; perspective and loading-state uncertainty, not measured CAD',
  },
  unresolved: [
    'Published maximum height 76 m and bridge height 31.5 m have an unclear vertical datum; neither is treated as a geometry acceptance target.',
    'Hull offsets, hydrostatics, bulb profile, rudder aspect ratio, bay numbers, cargo rows and loading condition have no dimensioned GA/lines plan.',
    'The visible cargo is a deterministic illustrative loading; no claim of actual TEU carried or safe stowage.',
  ],
} as const;
