"""Build the offline place index. See ATTENDANCE.md for sources and attribution."""
import gzip
import json
import sys
from collections import defaultdict
from pathlib import Path
from zipfile import ZipFile

source = Path(sys.argv[1])
target = Path(__file__).resolve().parents[1] / 'data' / 'attendance-places.jsonl.gz'
regions = {}
for line in (source / 'admin1CodesASCII.txt').read_text(encoding='utf8').splitlines():
    code, name, ascii_name, _ = line.split('\t')
    regions[code] = ascii_name or name

# One JSON line per quarter-degree of latitude. Only nearby bands need decoding.
bands = defaultdict(list)
seen = set()
for extract in ('cities1000', 'IN'):
    with ZipFile(source / (extract + '.zip')) as archive, archive.open(extract + '.txt') as rows:
        for raw in rows:
            ident, name, ascii_name, _, lat, lon, kind, feature, country, _, region, *_ = raw.decode('utf8').split('\t')
            if extract == 'IN' and region != '28':
                continue
            if kind != 'P' or feature in ('PPLQ', 'PPLH', 'PPLW') or ident in seen:
                continue
            seen.add(ident)
            label = ascii_name or name
            area = regions.get(country + '.' + region)
            if area and area != label:
                label += ', ' + area
            label += ', ' + ('India' if country == 'IN' else country)
            bands[int((float(lat) + 90) * 4)].append((float(lat), float(lon), label))

with gzip.GzipFile(target, mode='wb', mtime=0) as out:
    for index in range(721):
        out.write((json.dumps(sorted(bands[index]), ensure_ascii=False, separators=(',', ':')) + '\n').encode('utf8'))
print(len(seen), 'GeoNames places written to', target)
