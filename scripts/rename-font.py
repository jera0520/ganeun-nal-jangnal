# 추린 글꼴의 안쪽 이름에서 예약 이름(Plex)을 뺀다. 저작권·라이선스 줄은 그대로 둔다.
import sys
from fontTools.ttLib import TTFont

path, style = sys.argv[1], sys.argv[2]
f = TTFont(path)
new = {1: "Jangnal Sans" if style == "Regular" else f"Jangnal Sans {style}", 3: f"JangnalSans-{style}",
       4: f"Jangnal Sans {style}", 6: f"JangnalSans-{style}", 16: "Jangnal Sans", 17: style}
for r in list(f["name"].names):
    if r.nameID in new:
        f["name"].setName(new[r.nameID], r.nameID, r.platformID, r.platEncID, r.langID)
    elif r.nameID in (0, 13, 14, 2, 5):
        pass
    else:
        f["name"].removeNames(nameID=r.nameID)
if "CFF " in f:
    c = f["CFF "].cff
    c.fontNames = [f"JangnalSans-{style}"]
    c.topDictIndex[0].FullName = f"Jangnal Sans {style}"
    c.topDictIndex[0].FamilyName = "Jangnal Sans"
f.flavor = "woff2"
f.save(path)
print(path, [str(n) for n in f["name"].names if "Plex" in str(n)])
