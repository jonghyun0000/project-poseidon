/** Individual official facts are separate from the photo-authored display model. */
export const SEATRIUMPH_REFERENCE = {
  schemaVersion: 'poseidon-seatriumph-reference/1', shipId: 'seat', imo: '9783722', yearBuilt: 2017,
  sources: {
    identity: 'https://www.thenamaris.com/fleets/thenamaris-fleet/tankers/',
    dimensions: 'https://www.thenamaris.com/fleets/thenamaris-fleet/tankers/',
    fleetList: 'https://www.thenamaris.com/wp-content/uploads/2023/08/Thenamaris-Tankers-List-2026-10.pdf',
    individualPhotograph: 'https://www.thenamaris.com/wp-content/uploads/2023/08/seatriumph_retouched-540x359.jpg',
  },
  published: {
    lengthM: 333, beamM: 60, lengthDefinition: 'LOA', shipyard: 'Hyundai Heavy Industries',
    capacityM3: 337941, engine: 'MAN B&W 7G80ME-C Mk9.5; scrubber fitted',
    deadweightWebMt: 299227, deadweightPdfMt: 299271,
    deadweightConflict: 'Official current HTML and October 2026 fleet PDF differ by 44 metric tonnes. Neither value is displacement or a dynamics coefficient.',
    referenceDraftM: null, mouldedDepthM: null, propellerDiameterM: null, propellerBlades: null, rudderAreaM2: null,
  },
  photographicEstimates: {
    coordinateConvention: 'z/L=-0.5 stern, +0.5 bow; photo camera and loading are uncalibrated',
    appearance: 'Full parallel midbody, red lower sides and navy upper band, pale open cargo deck with slender pipework and a central walkway, aft white accommodation and dark funnel.',
    interpretation: 'Low covers and pipe/vent fittings replace the old oversized deck hatches. Cranes, equipment counts, deckhouse levels and exact placement are authored interpretations, not a GA or measured photo reconstruction.',
    photoPixelsUsedAsTexture: false,
  },
  authoredAssumptions: {
    depthM: 30, referenceDraftM: 18, freeboardM: 12, navyBandHeightM: 4,
    bridgeCenterZOverLength: -.37, bridgeHouseWidthOverBeam: .42, bridgeWingWidthOverBeam: .72, bridgeHeightM: 22,
    funnelCenterZOverLength: -.435, cargoPipeAftZOverLength: -.27, cargoPipeForeZOverLength: .39,
    catwalkWidthM: 2.4, catwalkHeightAboveDeckM: 2.1, hoseHandlingCraneCount: 2,
    stations: [[-.5,.70],[-.48,.81],[-.44,.95],[-.36,1],[.22,1],[.31,.95],[.39,.78],[.45,.52],[.485,.23],[.5,.008]],
    sheer: '2.2m quadratic rise forward of z/L=.24; .35m aft of -.34. Model reference plane only.',
    propellerAndRudder: 'The preceding generic five-lobed screw and rudder remain illustrative. Their model depth datum changes to18m; real blade count, diameter, shaft position and rudder geometry remain unresolved.',
    provenance: 'Self-authored normalized display geometry. Depth30m and reference draft18m are not published ship particulars or an allowed loading range. User draft is a scenario input without a hidden operational clamp.',
  },
  unresolved: [
    'Individual dimensioned GA, lines plan, hull offsets, hydrostatics and a surveyed vertical datum are unavailable.',
    'Actual depth, design/operational draft, propeller/rudder dimensions, shaft position and blade count are not established.',
    'Official photo camera, loading condition, date, paint values and exact pipe/crane/vent arrangement are uncalibrated.',
    'The official HTML/PDF deadweight conflict is retained; no ship dynamics or mass is inferred from deadweight.',
    'The older SEATRIUMPH IMO9227455 is a different ship and is excluded.',
    'This geometry does not calibrate the existing ship dynamics, display motion, ocean, wake or operational safety.',
  ],
} as const;
