#!/usr/bin/env bash
set -euo pipefail

# 원본 TTF에서 KS X 1001 한글 2,350자 + ASCII + 화면 기호 + 자료 파일 문자를 추려 WOFF2 생성
# 사용법: bash scripts/subset-fonts.sh [원본_글꼴_폴더] [출력_글꼴_폴더]

SCRIPT_DIR="$(cd "$(dirname "${BASH_SOURCE[0]}")" && pwd)"
ROOT_DIR="$(cd "$SCRIPT_DIR/.." && pwd)"
SRC_DIR="${1:-$ROOT_DIR/../작품/fonts}"
OUT_DIR="${2:-$ROOT_DIR/fonts}"

mkdir -p "$OUT_DIR"
TMP_DIR="$(mktemp -d)"
trap 'rm -rf "$TMP_DIR"' EXIT

UNICODES_FILE="$TMP_DIR/unicodes.txt"
DATA_UNICODES_FILE="$TMP_DIR/data_unicodes.txt"

uv run --with fonttools --with brotli python3 - "$ROOT_DIR" "$UNICODES_FILE" "$DATA_UNICODES_FILE" <<'PY'
import os
import sys

root_dir, unicodes_path, data_unicodes_path = sys.argv[1], sys.argv[2], sys.argv[3]

# 1. KS X 1001 한글 2,350자 (EUC-KR 0xB0A1 ~ 0xC8FE)
ksx_hangul = set()
for hi in range(0xB0, 0xC9):
    for lo in range(0xA1, 0xFF):
        try:
            ch = bytes([hi, lo]).decode("euc-kr")
            if len(ch) == 1 and 0xAC00 <= ord(ch) <= 0xD7A3:
                ksx_hangul.add(ch)
        except UnicodeDecodeError:
            pass
assert len(ksx_hangul) == 2350, f"Expected 2350 KS X 1001 Hangul, got {len(ksx_hangul)}"

# 2. ASCII 출력 가능 문자 (U+0020 ~ U+007E)
ascii_chars = {chr(cp) for cp in range(0x20, 0x7F)}

# 3. 화면에 쓰는 기호 (℃ 제외)
ui_symbols = {"·", "←", "→", "「", "」", "○", "—", "…"}
excluded_symbols = {"℃"}

# 4. 자료 파일(places.csv, market_fixes.csv, week.json, 시장 CSV CP949) 문자
data_files = [
    (os.path.join(root_dir, "data", "places.csv"), "utf-8"),
    (os.path.join(root_dir, "data", "market_fixes.csv"), "utf-8"),
    (os.path.join(root_dir, "data", "genrank", "week.json"), "utf-8"),
    (os.path.join(root_dir, "data", "market", "market_cp949.csv"), "cp949"),
]
data_chars = set()
for path, enc in data_files:
    with open(path, "rb") as f:
        text = f.read().decode(enc)
    for ch in text:
        if ord(ch) >= 0x20:
            data_chars.add(ch)

target_chars = (ksx_hangul | ascii_chars | ui_symbols | data_chars) - excluded_symbols

with open(unicodes_path, "w", encoding="utf-8") as f:
    for cp in sorted(ord(c) for c in target_chars):
        f.write(f"U+{cp:04X}\n")

with open(data_unicodes_path, "w", encoding="utf-8") as f:
    for cp in sorted(ord(c) for c in data_chars):
        f.write(f"U+{cp:04X}\n")

print(
    f"목표 문자 수: 총 {len(target_chars)}자 "
    f"(KS X 1001 {len(ksx_hangul)} + ASCII {len(ascii_chars)} + 화면기호 {len(ui_symbols)} + 자료고유 {len(data_chars)}자 병합, ℃ 제외)"
)
PY

FONTS=(
  "Hahmlet.ttf:Hahmlet.woff2"
  "IBMPlexSansKR-Regular.ttf:JangnalSans-Regular.woff2"
  "IBMPlexSansKR-SemiBold.ttf:JangnalSans-SemiBold.woff2"
)

for pair in "${FONTS[@]}"; do
  src_name="${pair%%:*}"
  out_name="${pair##*:}"
  src_path="$SRC_DIR/$src_name"
  out_path="$OUT_DIR/$out_name"

  if [ ! -f "$src_path" ]; then
    echo "오류: 원본 글꼴을 찾을 수 없습니다: $src_path" >&2
    exit 1
  fi

  echo "서브셋 생성: $src_name -> $out_name"
  uv run --with fonttools --with brotli pyftsubset \
    "$src_path" \
    --unicodes-file="$UNICODES_FILE" \
    --flavor=woff2 \
    --layout-features='*' \
    --name-IDs=0,1,2,3,4,5,6,13,14 \
    --output-file="$out_path"
done

for style in Regular SemiBold; do
  uv run --with fonttools --with brotli python3 "$SCRIPT_DIR/rename-font.py" "$OUT_DIR/JangnalSans-$style.woff2" "$style"
done

uv run --with fonttools --with brotli python3 - "$OUT_DIR" "$UNICODES_FILE" "$DATA_UNICODES_FILE" <<'PY'
import os
import sys
from fontTools.ttLib import TTFont

out_dir, unicodes_path, data_unicodes_path = sys.argv[1], sys.argv[2], sys.argv[3]

def read_cps(path):
    with open(path, "r", encoding="utf-8") as f:
        return [int(line.strip()[2:], 16) for line in f if line.strip()]

target_cps = read_cps(unicodes_path)
data_cps = read_cps(data_unicodes_path)

for name in ("Hahmlet.woff2", "JangnalSans-Regular.woff2", "JangnalSans-SemiBold.woff2"):
    path = os.path.join(out_dir, name)
    size = os.path.getsize(path)
    font = TTFont(path)
    cmap = font.getBestCmap() or {}
    axes = [(a.axisTag, a.minValue, a.defaultValue, a.maxValue) for a in font["fvar"].axes] if "fvar" in font else []
    missing_data = [cp for cp in data_cps if cp not in cmap]
    missing_target = [cp for cp in target_cps if cp not in cmap]
    has_celsius = 0x2103 in cmap

    print(f"\n[{name}] 크기: {size:,} bytes ({size/1024:.1f} KiB) | 수록 코드포인트: {len(cmap)}개")
    if axes:
        print(f"  가변 축(fvar): {axes}")
    print(f"  자료 글자({len(data_cps)}자) 누락: {len(missing_data)}개" + (f" -> {[f'{chr(c)}(U+{c:04X})' for c in missing_data]}" if missing_data else ""))
    print(f"  목표 글자({len(target_cps)}자) 누락(원본 미수록 포함): {len(missing_target)}개" + (f" -> {[f'{chr(c)}(U+{c:04X})' for c in missing_target]}" if missing_target else ""))
    print(f"  ℃(U+2103) 제외 확인: {'포함됨(주의)' if has_celsius else '제외됨'}")
PY
