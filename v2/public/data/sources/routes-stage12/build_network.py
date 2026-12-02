"""Reproduce the pinned Eurostat MARNET representation without route simplification.

Run from the project root: .venv/bin/python data/static/routing/build_network.py --offline
The original and this representation remain under the included EUPL-1.2 license.
"""

from __future__ import annotations

import argparse
from collections import Counter
import hashlib
import json
import math
from pathlib import Path
import sqlite3

import httpx
from shapely import from_wkb

ROOT = Path(__file__).resolve().parent
COMMIT = "88a2e568a8e0144d1f5a81c3931a7bc2bcce6901"
RAW_SHA256 = "75ca6cc130b3748f568196a9caf62889e9f096ec358f65223b4095ac070be0e7"
REPO = "https://github.com/eurostat/searoute"
RAW_PATH = "modules/core/src/main/resources/marnet/marnet_plus_5km.gpkg"
URL_BASE = f"https://raw.githubusercontent.com/eurostat/searoute/{COMMIT}/"
SOURCE_FILES = {
    "marnet_plus_5km.gpkg": RAW_PATH,
    "LICENSE-EUPL-1.2.txt": "LICENSE",
    "README-upstream.md": "README.md",
}


def digest(path: Path) -> str:
    return hashlib.sha256(path.read_bytes()).hexdigest()


def canonical_xy(xy: tuple[float, float]) -> tuple[float, float]:
    """Only identify physically identical ±180-degree positions; do not snap gaps."""
    lon, lat = xy
    return (-180.0 if lon == 180.0 else lon, lat)


def build() -> dict:
    raw = ROOT / "marnet_plus_5km.gpkg"
    if digest(raw) != RAW_SHA256:
        raise ValueError("Pinned source GPKG hash mismatch")
    with sqlite3.connect(f"file:{raw}?mode=ro", uri=True) as con:
        geometry_schema = con.execute("SELECT * FROM gpkg_geometry_columns").fetchall()
        if geometry_schema != [("type", "geometry", "LineString", 4326, 0, 0)]:
            raise ValueError("Unexpected source geometry schema or CRS")
        last_change = con.execute("SELECT last_change FROM gpkg_contents").fetchone()[0]
        rows = con.execute('SELECT fid, geometry, "pass" FROM type ORDER BY fid').fetchall()

    features = []
    endpoints = set()
    vertices = 0
    wrapped_longitude_vertices = []
    for fid, blob, passage in rows:
        if blob[:2] != b"GP" or blob[2] != 0:
            raise ValueError(f"Invalid GeoPackage header for {fid}")
        envelope = (blob[3] >> 1) & 7
        if envelope not in (0, 1, 2, 3, 4):
            raise ValueError(f"Invalid envelope for {fid}")
        offset = 8 + {0: 0, 1: 32, 2: 48, 3: 48, 4: 64}[envelope]
        geometry = from_wkb(blob[offset:])
        if geometry.geom_type != "LineString" or geometry.is_empty:
            raise ValueError(f"Invalid LineString for {fid}")
        xy = [tuple(map(float, p)) for p in geometry.coords]
        if len(xy) < 2 or any(
            not math.isfinite(x) or not math.isfinite(y) or abs(x) > 360 or abs(y) > 90
            for x, y in xy
        ):
            raise ValueError(f"Invalid coordinates for {fid}")
        for i, (x, y) in enumerate(xy):
            if abs(x) > 180:
                wrapped = (x + 180) % 360 - 180
                wrapped_longitude_vertices.append({"feature_id": fid, "vertex_index": i, "original_lon": x, "normalized_lon": wrapped})
                xy[i] = (wrapped, y)
        endpoints.update((xy[0], xy[-1]))
        features.append((fid, xy, passage))
        vertices += len(xy)

    keys = sorted({canonical_xy(p) for p in endpoints})
    index = {p: i for i, p in enumerate(keys)}
    nodes = [{"lon": x, "lat": y} for x, y in keys]
    edges = [
        {
            "id": fid,
            "u": index[canonical_xy(xy[0])],
            "v": index[canonical_xy(xy[-1])],
            "coordinates": xy,
            "passage": passage,
        }
        for fid, xy, passage in features
    ]
    parent = list(range(len(nodes)))

    def find(i: int) -> int:
        while parent[i] != i:
            parent[i] = parent[parent[i]]
            i = parent[i]
        return i

    for edge in edges:
        parent[find(edge["u"])] = find(edge["v"])
    components = sorted(Counter(find(i) for i in range(len(nodes))).values(), reverse=True)
    positive = {lat for lon, lat in endpoints if lon == 180.0}
    negative = {lat for lon, lat in endpoints if lon == -180.0}
    passages = dict(sorted(Counter(e["passage"] for e in edges if e["passage"]).items()))

    payload = {
        "schema_version": "marnet-graph-1",
        "coordinate_reference_system": "EPSG:4326",
        "edge_direction": "undirected",
        "nodes": nodes,
        "edges": edges,
    }
    graph = ROOT / "network.json"
    graph.write_text(json.dumps(payload, ensure_ascii=False, separators=(",", ":")) + "\n")
    manifest = {
        "schema_version": "marnet-manifest-1",
        "network_id": "eurostat-marnet-5km-" + digest(graph)[:16],
        "source_name": "Eurostat SeaRoute / MARNET, 5 km generalized network",
        "source_url": REPO,
        "source_commit": COMMIT,
        "source_commit_date": "2022-01-10T09:56:46Z",
        "source_commit_url": REPO + "/commit/" + COMMIT,
        "source_gpkg_last_change": last_change,
        "retrieved_on": "2026-09-12",
        "retrieval_time_precision": "UTC date only; clock time not recorded",
        "license": "EUPL-1.2",
        "license_file": "LICENSE-EUPL-1.2.txt",
        "graph_file": graph.name,
        "graph_sha256": digest(graph),
        "builder_file": Path(__file__).name,
        "builder_sha256": digest(Path(__file__)),
        "coordinate_reference_system": "EPSG:4326",
        "edge_direction": "undirected",
        "geometry_preservation": "Every original LineString vertex is preserved in source order; no simplification or shortcut edges",
        "wrapped_longitude_vertices": wrapped_longitude_vertices,
        "dateline_policy": "Canonicalize exact +180/-180 endpoints at identical latitude; unmatched endpoints are not joined",
        "native_endpoint_count": len(endpoints),
        "node_count": len(nodes),
        "edge_count": len(edges),
        "vertex_count": vertices,
        "self_loop_count": sum(e["u"] == e["v"] for e in edges),
        "connected_component_count": len(components),
        "component_node_counts": components,
        "passage_edge_counts": passages,
        "dateline_matched_latitudes": sorted(positive & negative),
        "dateline_unmatched_positive_latitudes": sorted(positive - negative),
        "dateline_unmatched_negative_latitudes": sorted(negative - positive),
        "bounds": {
            "min_lat": min(y for x, y in endpoints), "max_lat": max(y for x, y in endpoints),
            "min_lon": min(x for x, y in endpoints), "max_lon": max(x for x, y in endpoints),
        },
        "source_files": [
            {"file": name, "url": URL_BASE + path, "sha256": digest(ROOT / name), "bytes": (ROOT / name).stat().st_size}
            for name, path in SOURCE_FILES.items()
        ],
        "limitations": [
            "Reference network for maritime transport simulation; not an official nautical chart, maintained fairway, or navigation instruction",
            "Upstream describes an ORNL Global Shipping Lane Network (2000) base enriched with European coastal AIS lines; source age varies",
            "5 km is a graph generalization setting, not guaranteed accuracy or coastal clearance",
            "Graph connectivity does not establish navigability, current canal access, depth, draft, clearance, traffic separation, ice or legal permissions",
            "Port reference coordinates and nearest graph nodes do not establish verified harbor approach routes",
            "Upstream Java nearest opposite-dateline zero-cost bridging is deliberately not reproduced for latitude-mismatched nodes",
        ],
    }
    (ROOT / "manifest.json").write_text(json.dumps(manifest, ensure_ascii=False, indent=2) + "\n")
    return manifest


def main() -> None:
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument("--offline", action="store_true", help="Rebuild exclusively from pinned local raw files")
    parser.add_argument("--download", action="store_true", help="Fetch the fixed commit; does not select newer upstream versions")
    args = parser.parse_args()
    if args.offline and args.download:
        parser.error("Choose either --offline or --download")
    ROOT.mkdir(parents=True, exist_ok=True)
    if args.download:
        for name, path in SOURCE_FILES.items():
            response = httpx.get(URL_BASE + path, follow_redirects=True, timeout=60)
            response.raise_for_status()
            if name.endswith(".gpkg") and hashlib.sha256(response.content).hexdigest() != RAW_SHA256:
                raise ValueError("Downloaded source does not match pinned source hash")
            (ROOT / name).write_bytes(response.content)
    manifest = build()
    print(json.dumps({k: manifest[k] for k in ("network_id", "node_count", "edge_count", "vertex_count", "connected_component_count", "graph_sha256")}))


if __name__ == "__main__":
    main()
