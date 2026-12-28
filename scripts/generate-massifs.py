#!/usr/bin/env python3
"""Genere public/data/massifs-bra.json : les contours officiels des 35 massifs du bulletin
d'estimation du risque d'avalanche (BRA) de Meteo-France, pour retrouver sur l'appareil, hors ligne,
le massif d'un lieu sans rien demander a l'utilisateur.

Source : ressource GeoJSON « DONNEES_EXPERTISEES_Metadata_massifs.geojson » du jeu « Archive des
Bulletins Avalanches » de Meteo-France sur data.gouv.fr (Licence Ouverte 2.0). L'adresse permanente
redirige vers un fichier date : le jeu publie, avec chaque ressource, son empreinte SHA-1. Ce script
refuse d'ecrire quoi que ce soit si l'empreinte du fichier telecharge n'est pas celle qui est publiee.

Le fichier ecrit garde, pour chaque massif, son numero (celui de l'API du bulletin), son nom, sa zone
et ses anneaux exterieurs [longitude, latitude] arrondis a 4 decimales (environ 11 m : bien au-dela
de ce qu'un contour a cette echelle justifie). Il porte aussi la source, la licence, la date de depot
et l'empreinte de l'ORIGINAL : le controle hebdomadaire (`npm run contract`) compare cette empreinte
a celle que data.gouv.fr publie aujourd'hui, et ne s'appuie sur aucune lecture du fichier lui-meme.

Les contours officiels n'ont ni trou ni partie multiple aujourd'hui. Si l'un d'eux en acquiert un, le
script s'arrete au lieu de l'ignorer en silence : un trou ignore donnerait un massif a un lieu qui n'en
a pas, c'est-a-dire un bulletin de la mauvaise montagne.

Usage : python3 scripts/generate-massifs.py
"""

import hashlib
import json
import pathlib
import re
import sys
import urllib.request

DATASET_URL = "https://www.data.gouv.fr/api/1/datasets/archive-des-bulletins-avalanches/"
RESOURCE_ID = "7c7bc2d5-d317-483f-b792-a1742e70bdba"
PERMALINK = f"https://www.data.gouv.fr/api/1/datasets/r/{RESOURCE_ID}"
DECIMALS = 4
ZONES = {"Alpes du Nord", "Alpes du Sud", "Corse", "Pyrénées"}
# Un fichier a moins de massifs que cela n'est pas le bon fichier.
MIN_MASSIFS = 30
OUTPUT = pathlib.Path(__file__).resolve().parent.parent / "public" / "data" / "massifs-bra.json"


def fetch(url):
    request = urllib.request.Request(url, headers={"User-Agent": "generate-massifs/1"})
    with urllib.request.urlopen(request, timeout=60) as response:
        return response.read(), response.geturl()


def published_resource():
    """La ressource telle que data.gouv.fr la decrit : empreinte et date de depot."""
    body, _ = fetch(DATASET_URL)
    dataset = json.loads(body)
    for resource in dataset["resources"]:
        if resource["id"] == RESOURCE_ID:
            return resource
    sys.exit(f"ressource {RESOURCE_ID} absente du jeu : le jeu a change, rien n'est ecrit")


def deposit_date(final_url):
    """« 20261126-144928 » dans l'adresse du fichier date devient 2026-11-26."""
    match = re.search(r"/(\d{4})(\d{2})(\d{2})-\d{6}/", final_url)
    if match is None:
        sys.exit(f"date de depot illisible dans {final_url} : rien n'est ecrit")
    return "-".join(match.groups())


def rounded_ring(ring):
    return [[round(lon, DECIMALS), round(lat, DECIMALS)] for lon, lat in ring]


def outer_rings(feature):
    geometry = feature["geometry"]
    code = feature["properties"]["code"]
    if geometry["type"] == "Polygon":
        polygons = [geometry["coordinates"]]
    elif geometry["type"] == "MultiPolygon":
        polygons = geometry["coordinates"]
    else:
        sys.exit(f"massif {code} : geometrie {geometry['type']} inattendue, rien n'est ecrit")
    rings = []
    for polygon in polygons:
        if len(polygon) != 1:
            sys.exit(f"massif {code} : un trou dans un contour, rien n'est ecrit (voir l'en-tete)")
        ring = rounded_ring(polygon[0])
        if len(ring) < 4 or ring[0] != ring[-1]:
            sys.exit(f"massif {code} : anneau non ferme, rien n'est ecrit")
        rings.append(ring)
    return rings


def main():
    resource = published_resource()
    published = resource["checksum"]
    if published["type"] != "sha1":
        sys.exit(f"empreinte {published['type']} au lieu de sha1 : le jeu a change, rien n'est ecrit")
    body, final_url = fetch(PERMALINK)
    actual = hashlib.sha1(body).hexdigest()
    if actual != published["value"]:
        sys.exit(f"empreinte {actual} differente de celle publiee {published['value']} : rien n'est ecrit")

    collection = json.loads(body)
    massifs = []
    for feature in collection["features"]:
        properties = feature["properties"]
        if properties["mountain"] not in ZONES:
            sys.exit(f"zone {properties['mountain']!r} inconnue : rien n'est ecrit")
        massifs.append(
            {
                "id": properties["code"],
                "name": properties["title"],
                "zone": properties["mountain"],
                "rings": outer_rings(feature),
            }
        )
    massifs.sort(key=lambda massif: massif["id"])
    ids = [massif["id"] for massif in massifs]
    if len(massifs) < MIN_MASSIFS or len(set(ids)) != len(ids):
        sys.exit(f"{len(massifs)} massifs, numeros {'distincts' if len(set(ids)) == len(ids) else 'en double'} : rien n'est ecrit")

    document = {
        "source": (
            "Meteo-France, jeu « Archive des Bulletins Avalanches » sur data.gouv.fr, "
            "ressource DONNEES_EXPERTISEES_Metadata_massifs.geojson"
        ),
        "sourceUrl": PERMALINK,
        "licence": "Licence Ouverte 2.0",
        "depositedAt": deposit_date(final_url),
        "sourceSha1": actual,
        "decimals": DECIMALS,
        "massifs": massifs,
    }
    OUTPUT.write_text(json.dumps(document, ensure_ascii=False, separators=(",", ":")) + "\n")
    points = sum(len(ring) for massif in massifs for ring in massif["rings"])
    print(f"{len(massifs)} massifs, {points} points, {OUTPUT.stat().st_size} octets, depose le {document['depositedAt']}")


if __name__ == "__main__":
    main()
