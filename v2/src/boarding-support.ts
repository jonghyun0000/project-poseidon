// Verified capabilities for each vessel's separately authored exterior and interior.
const boardingSupport = {
  berlin: { referenceMesh: 'bridge-roof', bearing: true, entry: true },
  seat: { referenceMesh: 'bridge-roof', bearing: true, entry: true },
  aurora: { referenceMesh: 'bridge-roof', bearing: true, entry: true },
  mayeda: { referenceMesh: 'bridge-roof', bearing: true, entry: true },
  spartacus: { referenceMesh: 'bridge-roof', bearing: true, entry: true },
  asd: { referenceMesh: 'bridge-roof', bearing: true, entry: true },
  fcs: { referenceMesh: 'bridge-roof', bearing: true, entry: true },
  stena: { referenceMesh: 'bridge-roof', bearing: true, entry: true },
  queen: { referenceMesh: 'bridge-roof', bearing: true, entry: true },
  okeanos: { referenceMesh: 'bridge-roof', bearing: true, entry: true },
  polarstern: { referenceMesh: 'bridge-roof', bearing: true, entry: true },
} satisfies Record<string, { referenceMesh: string; bearing: boolean; entry: boolean }>;

export function boardingSupportFor(shipId: string) {
  return Object.hasOwn(boardingSupport, shipId)
    ? boardingSupport[shipId as keyof typeof boardingSupport]
    : undefined;
}
