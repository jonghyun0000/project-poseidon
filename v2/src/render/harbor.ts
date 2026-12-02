import * as T from 'three';
import { mergeGeometries } from 'three/examples/jsm/utils/BufferGeometryUtils.js';
import {
  projectHarborGeometry, projectHarborLine, toHarborLocal,
  type HarborPack, type HarborOrigin, type HarborFeature,
} from '../harbor';

/** Display offsets keep a footprint legible over the ocean. They are not elevations. */
export const HARBOR_DISPLAY = Object.freeze({ basePlaneM: .3, outlineLiftM: .035, coveragePlaneM: .4 });
export const HARBOR_KIND_COLORS: Readonly<Record<string, string>> = Object.freeze({
  building: '#b2a183', pier: '#b7b3a2', breakwater: '#8b9e98',
  bridge: '#bda993', lighthouse: '#c7b892', terminal: '#acada2', coastline: '#bccbb9',
  industrial: '#83978c', port: '#97a89b', harbour: '#97a89b', other: '#989e9e',
});

type HeightStatus = HarborFeature['vertical']['status'];
type Bounds = { minX: number; maxX: number; minY: number; maxY: number; minZ: number; maxZ: number };
type FeatureDiagnostic = {
  id: string; kind: string; name: string; sourceUrl: string | null;
  geometryType: HarborFeature['geometry']['type']; renderMode: 'source-line' | 'flat-footprint' | 'declared-extrusion';
  heightStatus: HeightStatus; heightM: number | null; minHeightM: number | null;
  nominalGroundUsed: boolean; polygonCount: number; holeCount: number;
  triangleCount: number; vertexCount: number; bounds: Bounds;
  firstSourcePoint: { lon: number; lat: number }; firstLocalPoint: { x: number; z: number };
  firstBufferPoint: { x: number; y: number; z: number }; projectionRoundingErrorM: number;
};
type GeometryBatch = { kind: string; status: HeightStatus; geometries: T.BufferGeometry[]; featureIds: Set<string> };

function boundsJSON(box: T.Box3): Bounds {
  return { minX: box.min.x, maxX: box.max.x, minY: box.min.y, maxY: box.max.y, minZ: box.min.z, maxZ: box.max.z };
}
const flatBiasUnits = (kind: string) => kind === 'building' ? -8 : kind === 'pier' ? -6 : kind === 'industrial' || kind === 'port' || kind === 'harbour' ? -2 : -4;
function colorFor(kind: string, status: HeightStatus) {
  const color = new T.Color(HARBOR_KIND_COLORS[kind] || HARBOR_KIND_COLORS.other);
  if (status === 'source-declared-osm') color.lerp(new T.Color('#91b9b1'), .5);
  if (status === 'invalid') color.lerp(new T.Color('#a47866'), .4);
  return color;
}

export interface HarborModel {
  root: T.Group;
  origin: HarborOrigin;
  /** Anchor-local geometry bounds; includes facilities and the source extraction rectangle. */
  bounds: T.Box3;
  updatePlacement(renderCenter: HarborOrigin): void;
  inspect(): HarborInspection;
  dispose(): void;
}
export type HarborInspection = {
  schemaVersion: 'poseidon-harbor-render/1'; packId: string; portId: string; portName: string;
  origin: HarborOrigin; renderCenter: HarborOrigin; groupTranslation: { x: number; y: number; z: number };
  coordinateConvention: string; coverage: HarborPack['coverage']; geometryExtent: HarborPack['geometryExtent'];
  bounds: Bounds; facilityBounds: Bounds | null; coverageBounds: Bounds;
  displayOffsets: typeof HARBOR_DISPLAY; verticalDatum: 'ground-unverified';
  depthHandling: { polygonOffsetFactor: number; flatBiasUnitsByKind: Record<string, number>; flatOutlinesAndSourceLinesOverlay: boolean; coverageOverlay: boolean };
  renderedFeatureCount: number; renderedPolygonCount: number; renderedHoleCount: number; renderedLineCount: number;
  inputFeatureCount: number; acceptedFeatureCount: number; rejectedFeatureCount: number;
  outsideCoverageFeatureCount: number; heightGrades: Record<HeightStatus, number>;
  triangleCount: number; vertexCount: number; drawCalls: number; meshCount: number;
  geometryCount: number; materialCount: number; mergedGroups: Array<{ kind: string; status: HeightStatus; featureCount: number; triangles: number }>;
  rejectedFeatures: HarborPack['rejectedFeatures']; rendererSkips: Array<{ id: string; reason: string }>;
  featureSamples: Array<FeatureDiagnostic & { firstRenderedPoint: { x: number; y: number; z: number } }>;
  missing: string[]; capabilities: HarborPack['capabilities']; sourceCount: number; disposed: boolean;
};

/**
 * Creates only the supplied, validated Polygon/MultiPolygon surfaces. No coast,
 * bathymetry, crane, floor count or terminal layout is inferred. Vertex positions
 * use one fixed WGS84 source anchor; movement is the negative offset of the render
 * centre in that same frame. +x is east and +z is north, matching the voyage scene.
 */
export function buildHarbor(pack: HarborPack): HarborModel {
  const root = new T.Group(); root.name = `harbor:${pack.packId}`;
  const origin = { ...pack.origin };
  let renderCenter = { ...origin }, disposed = false;
  const bounds = new T.Box3(), facilityBounds = new T.Box3(), coverageBounds = new T.Box3();
  const ownedGeometries = new Set<T.BufferGeometry>(), ownedMaterials = new Set<T.Material>();
  const batches = new Map<string, GeometryBatch>(), outlines = new Map<string, number[]>(), sourceLines = new Map<string, number[]>();
  const diagnostics: FeatureDiagnostic[] = [], rendererSkips: Array<{ id: string; reason: string }> = [];
  const heightGrades: Record<HeightStatus, number> = { 'source-declared-osm': 0, missing: 0, invalid: 0 };
  let renderedPolygonCount = 0, renderedHoleCount = 0, renderedLineCount = 0, triangleCount = 0, vertexCount = 0;
  const mergedGroups: HarborInspection['mergedGroups'] = [];

  for (const feature of pack.features) {
    if (feature.geometry.type === 'LineString') {
      const points = projectHarborLine(feature.geometry, origin), key = `${feature.kind}:${feature.vertical.status}`;
      const positions = sourceLines.get(key) || [], lineBounds = new T.Box3();
      for (const point of points) lineBounds.expandByPoint(new T.Vector3(point.x, HARBOR_DISPLAY.basePlaneM, point.z));
      for (let i = 1; i < points.length; i++) positions.push(points[i-1].x, HARBOR_DISPLAY.basePlaneM, points[i-1].z, points[i].x, HARBOR_DISPLAY.basePlaneM, points[i].z);
      sourceLines.set(key, positions); facilityBounds.union(lineBounds);
      const [lon, lat] = feature.geometry.coordinates[0], first = points[0], firstBufferPoint = { x: Math.fround(first.x), y: Math.fround(HARBOR_DISPLAY.basePlaneM), z: Math.fround(first.z) };
      diagnostics.push({ id: feature.id, kind: feature.kind, name: feature.name, sourceUrl: feature.sourceUrl,
        geometryType: 'LineString', renderMode: 'source-line', heightStatus: feature.vertical.status,
        heightM: feature.vertical.heightM, minHeightM: feature.vertical.minHeightM, nominalGroundUsed: true,
        polygonCount: 0, holeCount: 0, triangleCount: 0, vertexCount: (points.length - 1) * 2,
        bounds: boundsJSON(lineBounds), firstSourcePoint: { lon, lat }, firstLocalPoint: { ...first }, firstBufferPoint,
        projectionRoundingErrorM: Math.hypot(first.x - firstBufferPoint.x, first.z - firstBufferPoint.z),
      });
      heightGrades[feature.vertical.status]++; renderedLineCount++; vertexCount += (points.length - 1) * 2;
      continue;
    }
    const polygons = projectHarborGeometry(feature.geometry, origin);
    const featureBounds = new T.Box3(), featureGeometries: T.BufferGeometry[] = [], featureLines: number[] = [];
    const { heightM, minHeightM, status } = feature.vertical;
    // Unknown base elevation is deliberately not substituted with terrain/survey data.
    const extruded = status === 'source-declared-osm' && heightM !== null && heightM > 0;
    const nominalBase = extruded ? minHeightM ?? 0 : 0;
    const baseY = HARBOR_DISPLAY.basePlaneM + nominalBase;
    const topY = HARBOR_DISPLAY.basePlaneM + (extruded ? heightM : 0);
    let holes = 0, failure: string | null = null;
    try {
      for (const polygon of polygons) {
        const shape = new T.Shape(polygon.outer.map(p => new T.Vector2(p.x, -p.z)));
        for (const ring of polygon.holes) shape.holes.push(new T.Path(ring.map(p => new T.Vector2(p.x, -p.z))));
        const raw = extruded
          ? new T.ExtrudeGeometry(shape, { depth: heightM! - nominalBase, bevelEnabled: false, steps: 1, curveSegments: 1 })
          : new T.ShapeGeometry(shape, 1);
        raw.rotateX(-Math.PI / 2); raw.translate(0, baseY, 0);
        const geometry = raw.index ? raw.toNonIndexed() : raw;
        if (geometry !== raw) raw.dispose();
        geometry.clearGroups();
        const position = geometry.getAttribute('position');
        if (!position.count || !Array.from(position.array).every(Number.isFinite)) {
          geometry.dispose(); throw new Error('Triangulation returned empty or non-finite geometry');
        }
        geometry.computeBoundingBox(); featureBounds.union(geometry.boundingBox!); featureGeometries.push(geometry);
        holes += polygon.holes.length;
        for (const ring of [polygon.outer, ...polygon.holes]) {
          const addEdge = (a: { x: number; z: number }, b: { x: number; z: number }, y: number) => featureLines.push(a.x, y, a.z, b.x, y, b.z);
          for (let i = 1; i < ring.length; i++) {
            addEdge(ring[i - 1], ring[i], topY + HARBOR_DISPLAY.outlineLiftM);
            if (extruded) addEdge(ring[i - 1], ring[i], baseY + HARBOR_DISPLAY.outlineLiftM);
          }
          if (extruded) for (const p of ring.slice(0, -1)) featureLines.push(p.x, baseY, p.z, p.x, topY, p.z);
        }
      }
    } catch (error) { failure = error instanceof Error ? error.message : String(error); }
    if (failure || featureBounds.isEmpty()) {
      featureGeometries.forEach(g => g.dispose());
      rendererSkips.push({ id: feature.id, reason: failure || 'No renderable polygons' });
      continue;
    }
    const key = `${feature.kind}:${status}`;
    let batch = batches.get(key);
    if (!batch) { batch = { kind: feature.kind, status, geometries: [], featureIds: new Set() }; batches.set(key, batch); }
    batch.geometries.push(...featureGeometries); batch.featureIds.add(feature.id);
    const lineArray = outlines.get(key) || []; for (const coordinate of featureLines) lineArray.push(coordinate); outlines.set(key, lineArray);
    const featureVertices = featureGeometries.reduce((n, g) => n + g.getAttribute('position').count, 0);
    const coordinates = feature.geometry.type === 'Polygon' ? feature.geometry.coordinates[0][0] : feature.geometry.coordinates[0][0][0];
    const firstSourcePoint = { lon: coordinates[0], lat: coordinates[1] }, firstLocalPoint = toHarborLocal(origin, firstSourcePoint);
    let nearestDistance = Infinity, firstBufferPoint = { x: NaN, y: NaN, z: NaN };
    for (const geometry of featureGeometries) {
      const position = geometry.getAttribute('position');
      for (let i = 0; i < position.count; i++) {
        const error = Math.hypot(position.getX(i)-firstLocalPoint.x, position.getY(i)-baseY, position.getZ(i)-firstLocalPoint.z);
        if (error < nearestDistance) { nearestDistance = error; firstBufferPoint = { x: position.getX(i), y: position.getY(i), z: position.getZ(i) }; }
      }
    }
    diagnostics.push({
      id: feature.id, kind: feature.kind, name: feature.name, sourceUrl: feature.sourceUrl,
      geometryType: feature.geometry.type, renderMode: extruded ? 'declared-extrusion' : 'flat-footprint',
      heightStatus: status, heightM, minHeightM, nominalGroundUsed: !extruded || minHeightM === null,
      polygonCount: polygons.length, holeCount: holes, triangleCount: featureVertices / 3, vertexCount: featureVertices,
      bounds: boundsJSON(featureBounds), firstSourcePoint, firstLocalPoint, firstBufferPoint, projectionRoundingErrorM: nearestDistance,
    });
    heightGrades[status]++; renderedPolygonCount += polygons.length; renderedHoleCount += holes;
    vertexCount += featureVertices; triangleCount += featureVertices / 3; facilityBounds.union(featureBounds);
  }

  for (const [key, batch] of batches) {
    const merged = mergeGeometries(batch.geometries, false);
    batch.geometries.forEach(g => g.dispose());
    if (!merged) throw new Error(`항만 ${key} 형상 병합에 실패했습니다.`);
    merged.computeBoundingBox(); merged.computeBoundingSphere(); ownedGeometries.add(merged);
    const material = new T.MeshStandardMaterial({
      color: colorFor(batch.kind, batch.status), roughness: .91, metalness: .02, side: T.DoubleSide,
      polygonOffset: true, polygonOffsetFactor: 0, polygonOffsetUnits: flatBiasUnits(batch.kind),
    });
    ownedMaterials.add(material);
    const mesh = new T.Mesh(merged, material); mesh.name = `harbor-facilities:${key}`;
    mesh.castShadow = batch.status === 'source-declared-osm'; mesh.receiveShadow = true;
    mesh.userData = { kind: batch.kind, heightStatus: batch.status, measured: false, displayBasePlaneM: HARBOR_DISPLAY.basePlaneM, featureIds: [...batch.featureIds] };
    root.add(mesh);
    mergedGroups.push({ kind: batch.kind, status: batch.status, featureCount: batch.featureIds.size, triangles: merged.getAttribute('position').count / 3 });
    const segments = outlines.get(key)!;
    const lineGeometry = new T.BufferGeometry().setAttribute('position', new T.Float32BufferAttribute(segments, 3));
    lineGeometry.computeBoundingSphere(); ownedGeometries.add(lineGeometry);
    const lineMaterial = new T.LineBasicMaterial({ color: colorFor(batch.kind, batch.status).multiplyScalar(.56), transparent: false, depthWrite: false, depthTest: batch.status === 'source-declared-osm' });
    ownedMaterials.add(lineMaterial);
    const lines = new T.LineSegments(lineGeometry, lineMaterial); lines.name = `harbor-outlines:${key}`; lines.renderOrder = 6; root.add(lines);
  }

  for (const [key, positions] of sourceLines) {
    const features = diagnostics.filter(f => `${f.kind}:${f.heightStatus}` === key && f.renderMode === 'source-line');
    const geometry = new T.BufferGeometry().setAttribute('position', new T.Float32BufferAttribute(positions, 3));
    geometry.computeBoundingSphere(); ownedGeometries.add(geometry);
    const material = new T.LineBasicMaterial({ color: colorFor(features[0].kind, features[0].heightStatus), depthWrite: false, depthTest: false }); ownedMaterials.add(material);
    const lines = new T.LineSegments(geometry, material); lines.name = `harbor-source-lines:${key}`; lines.renderOrder = 6;
    lines.userData = { featureIds: features.map(f => f.id), noInferredWidthOrLandFill: true, displayBasePlaneM: HARBOR_DISPLAY.basePlaneM };
    root.add(lines);
  }

  const [west, south, east, north] = pack.coverage.bbox;
  const coverageCorners = [[west, south], [east, south], [east, north], [west, north], [west, south]].map(([lon, lat]) => {
    const p = toHarborLocal(origin, { lon, lat }); return new T.Vector3(p.x, HARBOR_DISPLAY.coveragePlaneM, p.z);
  });
  for (const point of coverageCorners) coverageBounds.expandByPoint(point);
  const coverageGeometry = new T.BufferGeometry().setFromPoints(coverageCorners); ownedGeometries.add(coverageGeometry);
  const coverageMaterial = new T.LineDashedMaterial({ color: '#e2c88c', dashSize: 35, gapSize: 20, depthTest: false, depthWrite: false }); ownedMaterials.add(coverageMaterial);
  const coverage = new T.Line(coverageGeometry, coverageMaterial); coverage.name = 'harbor-source-extraction-coverage'; coverage.renderOrder = 8; coverage.computeLineDistances();
  coverage.userData = { definition: 'Source extraction bbox; not an official port boundary or verified navigable region', displayLiftM: HARBOR_DISPLAY.coveragePlaneM };
  root.add(coverage); bounds.union(coverageBounds); if (!facilityBounds.isEmpty()) bounds.union(facilityBounds);
  root.userData = { packId: pack.packId, sourceCRS: pack.crs, verticalDatum: 'ground-unverified', sourceGeometryOnly: true };

  function updatePlacement(center: HarborOrigin) {
    if (disposed) return;
    const position = toHarborLocal(origin, center); renderCenter = { ...center };
    root.position.set(-position.x, 0, -position.z);
  }
  function inspect(): HarborInspection {
    // Include a bounded representative selection, preferring named/height/hole records.
    const samples = [...diagnostics.filter(f => f.name || f.heightM !== null || f.holeCount > 0), ...diagnostics];
    const unique = [...new Map(samples.map(f => [f.id, f])).values()].slice(0, 24);
    return {
      schemaVersion: 'poseidon-harbor-render/1', packId: pack.packId, portId: pack.portId, portName: pack.portName,
      origin: { ...origin }, renderCenter: { ...renderCenter }, groupTranslation: { x: root.position.x, y: root.position.y, z: root.position.z },
      coordinateConvention: 'WGS84 ellipsoidal inverse: fixed source anchor; x=east, z=north; group=-offset(anchor,renderCenter)',
      coverage: structuredClone(pack.coverage), geometryExtent: pack.geometryExtent ? [...pack.geometryExtent] : null,
      bounds: boundsJSON(bounds), facilityBounds: facilityBounds.isEmpty() ? null : boundsJSON(facilityBounds), coverageBounds: boundsJSON(coverageBounds),
      displayOffsets: HARBOR_DISPLAY, verticalDatum: 'ground-unverified',
      depthHandling: { polygonOffsetFactor: 0, flatBiasUnitsByKind: Object.fromEntries([...new Set(pack.features.map(f => f.kind))].map(kind => [kind, flatBiasUnits(kind)])), flatOutlinesAndSourceLinesOverlay: true, coverageOverlay: true },
      renderedFeatureCount: diagnostics.length, renderedPolygonCount, renderedHoleCount, renderedLineCount,
      inputFeatureCount: pack.stats.inputFeatureCount, acceptedFeatureCount: pack.stats.acceptedFeatureCount,
      rejectedFeatureCount: pack.stats.rejectedFeatureCount, outsideCoverageFeatureCount: pack.stats.outsideCoverageFeatureCount,
      heightGrades: { ...heightGrades }, triangleCount, vertexCount, drawCalls: root.children.length,
      meshCount: mergedGroups.length, geometryCount: ownedGeometries.size, materialCount: ownedMaterials.size,
      mergedGroups: structuredClone(mergedGroups), rejectedFeatures: structuredClone(pack.rejectedFeatures), rendererSkips: structuredClone(rendererSkips),
      featureSamples: unique.map(f => ({ ...structuredClone(f), firstRenderedPoint: { x: f.firstBufferPoint.x + root.position.x, y: f.firstBufferPoint.y + root.position.y, z: f.firstBufferPoint.z + root.position.z } })),
      missing: [...pack.missing], capabilities: { ...pack.capabilities }, sourceCount: pack.sources.length, disposed,
    };
  }
  function dispose() {
    if (disposed) return;
    disposed = true; root.removeFromParent();
    ownedGeometries.forEach(g => g.dispose()); ownedMaterials.forEach(m => m.dispose());
    ownedGeometries.clear(); ownedMaterials.clear(); root.clear();
  }
  return { root, origin, bounds, updatePlacement, inspect, dispose };
}
