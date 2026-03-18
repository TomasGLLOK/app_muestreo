"""Local Chile regions dataset + simple point-in-region matcher.

This is an offline approximation based on latitude/longitude envelopes
for each administrative region of Chile, intended for local testing.
"""

from __future__ import annotations

from dataclasses import dataclass
from typing import Optional


@dataclass(frozen=True)
class RegionBox:
    name: str
    lat_min: float
    lat_max: float
    lon_min: float
    lon_max: float


CHILE_REGIONS: list[RegionBox] = [
    RegionBox("Arica y Parinacota", -19.0, -17.2, -70.8, -68.0),
    RegionBox("Tarapacá", -21.8, -19.0, -70.9, -67.0),
    RegionBox("Antofagasta", -26.1, -21.8, -72.2, -67.0),
    RegionBox("Atacama", -29.4, -26.1, -72.4, -68.1),
    RegionBox("Coquimbo", -32.3, -29.4, -72.0, -69.0),
    RegionBox("Región Metropolitana", -34.8, -33.0, -71.5, -69.5),
    RegionBox("Valparaíso", -33.9, -32.1, -72.0, -70.0),
    RegionBox("Libertador General Bernardo O'Higgins", -35.9, -34.0, -72.1, -69.6),
    RegionBox("Maule", -36.8, -35.0, -72.6, -70.0),
    RegionBox("Ñuble", -37.5, -36.3, -72.9, -70.2),
    RegionBox("Biobío", -38.9, -36.7, -73.9, -70.2),
    RegionBox("La Araucanía", -39.7, -37.8, -73.9, -70.4),
    RegionBox("Los Ríos", -40.9, -39.3, -74.3, -71.1),
    RegionBox("Los Lagos", -43.8, -40.5, -74.8, -71.0),
    RegionBox("Aysén", -49.0, -43.6, -75.0, -71.0),
    RegionBox("Magallanes y de la Antártica Chilena", -56.0, -49.0, -76.0, -66.0),
]


def list_chile_region_names() -> list[str]:
    return [item.name for item in CHILE_REGIONS]


def infer_chile_region_from_coords(latitude: float, longitude: float) -> Optional[str]:
    # First pass: strict envelope check.
    for region in CHILE_REGIONS:
        if region.lat_min <= latitude <= region.lat_max and region.lon_min <= longitude <= region.lon_max:
            return region.name

    # Fallback: closest region by latitude center, if roughly inside Chile longitude band.
    if -76.5 <= longitude <= -66.0 and -56.5 <= latitude <= -17.0:
        closest = min(
            CHILE_REGIONS,
            key=lambda region: abs(((region.lat_min + region.lat_max) / 2.0) - latitude),
        )
        return closest.name

    return None
