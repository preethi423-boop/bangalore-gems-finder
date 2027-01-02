#!/usr/bin/env python3
"""
Loads named Indian POIs from a Geofabrik .osm.pbf file into Supabase public.osm_places.
Optimized for Supabase Free Tier (500 MB limit): keeps only named POIs in Namma Spot's
8 core categories and captures free Wikimedia Commons / OSM image URLs when present.
"""

import os
import sys
import urllib.parse
import osmium
import psycopg2
from psycopg2.extras import execute_values

BATCH_SIZE = 2000


def classify(tags):
    amenity = tags.get("amenity", "")
    tourism = tags.get("tourism", "")
    shop = tags.get("shop", "")
    leisure = tags.get("leisure", "")
    natural = tags.get("natural", "")
    historic = tags.get("historic", "")

    if amenity == "charging_station":
        return "ev_charger", "EV Charging Station"
    if amenity == "parking":
        return "parking", "Parking"
    if tourism in ("hotel", "resort", "guest_house", "hostel", "motel", "chalet"):
        return tourism if tourism != "chalet" else "homestay", tourism.replace("_", " ").title()
    if amenity == "cafe":
        return "cafe", "Cafe"
    if amenity == "fast_food":
        return "streetfood", "Street Food / Fast Food"
    if amenity == "restaurant":
        return "restaurant", "Restaurant"
    if shop == "bakery":
        return "bakery", "Bakery"
    if shop in ("mall", "department_store", "supermarket") or amenity == "marketplace":
        return "shopping", (shop or "market").replace("_", " ").title()
    if amenity == "place_of_worship":
        return "temple", tags.get("religion", "Place of Worship").title()
    if tags.get("waterway") == "waterfall":
        return "waterfall", "Waterfall"
    if tourism in ("attraction", "viewpoint", "museum", "theme_park", "zoo"):
        return "sights", tourism.replace("_", " ").title()
    if historic in ("fort", "castle", "monument", "ruins", "palace"):
        return "heritage", historic.title()
    if leisure in ("park", "garden", "nature_reserve") or natural == "beach":
        return "park", (leisure or natural).replace("_", " ").title()
    if amenity == "fuel":
        return "fuel", "Fuel Station"
    return None, None


def extract_image_url(tags):
    img = tags.get("image", "").strip()
    if img.startswith("https://"):
        return img
    commons = tags.get("wikimedia_commons", "").strip()
    if commons.startswith("File:"):
        fname = urllib.parse.quote(commons[5:].replace(" ", "_"))
        return f"https://commons.wikimedia.org/wiki/Special:FilePath/{fname}?width=800"
    return None


class PoiHandler(osmium.SimpleHandler):
    def __init__(self, conn, max_rows=None):
        super().__init__()
        self.conn = conn
        self.cur = conn.cursor()
        self.batch = []
        self.total = 0
        self.max_rows = max_rows

    def flush(self):
        if not self.batch:
            return
        sql = """
            INSERT INTO public.osm_places (
              osm_id, name, category, subcategory, address, city, state,
              lat, lng, phone, website, opening_hours, wheelchair, parking_info, image_url, osm_url
            ) VALUES %s
            ON CONFLICT (osm_id) DO UPDATE SET
              name = EXCLUDED.name,
              category = EXCLUDED.category,
              subcategory = EXCLUDED.subcategory,
              address = EXCLUDED.address,
              city = EXCLUDED.city,
              state = EXCLUDED.state,
              lat = EXCLUDED.lat,
              lng = EXCLUDED.lng,
              phone = EXCLUDED.phone,
              website = EXCLUDED.website,
              opening_hours = EXCLUDED.opening_hours,
              wheelchair = EXCLUDED.wheelchair,
              parking_info = EXCLUDED.parking_info,
              image_url = COALESCE(EXCLUDED.image_url, public.osm_places.image_url),
              osm_url = EXCLUDED.osm_url,
              updated_at = NOW()
        """
        execute_values(self.cur, sql, self.batch)
        self.conn.commit()
        self.total += len(self.batch)
        self.batch.clear()
        if self.total % 10000 < BATCH_SIZE:
            print(f"Loaded {self.total:,} POIs into Supabase...")

    def node(self, n):
        if self.max_rows and self.total >= self.max_rows:
            return
        if not n.location.valid():
            return
        name = n.tags.get("name", "").strip()
        if not name:
            return
        cat, subcat = classify(n.tags)
        if not cat:
            return
        addr_parts = [
            n.tags.get("addr:street", "").strip(),
            n.tags.get("addr:suburb", "").strip(),
            n.tags.get("addr:city", "").strip(),
            n.tags.get("addr:state", "").strip(),
        ]
        address = ", ".join(p for p in addr_parts if p)
        wheelchair = True if n.tags.get("wheelchair") == "yes" else (False if n.tags.get("wheelchair") == "no" else None)
        parking_info = n.tags.get("parking") or ("Parking available" if cat == "parking" else None)
        self.batch.append((
            f"osm_node_{n.id}",
            name[:160],
            cat,
            subcat,
            address[:240],
            n.tags.get("addr:city") or None,
            n.tags.get("addr:state") or None,
            n.location.lat,
            n.location.lon,
            n.tags.get("phone") or n.tags.get("contact:phone") or None,
            n.tags.get("website") or n.tags.get("contact:website") or None,
            n.tags.get("opening_hours") or None,
            wheelchair,
            parking_info,
            extract_image_url(n.tags),
            f"https://www.openstreetmap.org/node/{n.id}",
        ))
        if len(self.batch) >= BATCH_SIZE:
            self.flush()


def main():
    if len(sys.argv) < 2:
        print("Usage: python3 load-india-pois.py <path-to.osm.pbf> [max_rows]")
        sys.exit(1)
    db_url = os.environ.get("SUPABASE_DB_URL", "").strip()
    if not db_url:
        print("Error: set SUPABASE_DB_URL to your Supabase Session Pooler URI (port 5432).")
        sys.exit(1)
    max_rows = int(sys.argv[2]) if len(sys.argv) > 2 else None
    conn = psycopg2.connect(db_url)
    handler = PoiHandler(conn, max_rows=max_rows)
    handler.apply_file(sys.argv[1])
    handler.flush()
    print(f"Finished! Total POIs upserted: {handler.total:,}")
    conn.close()


if __name__ == "__main__":
    main()
