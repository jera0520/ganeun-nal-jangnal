# 글꼴 라이선스 안내 (SIL Open Font License 1.1)

이 폴더의 웹글꼴(`.woff2`) 파일은 아래 오픈소스 글꼴 원본(`.ttf`)에서 웹 배포에 필요한 글자만 추려(`scripts/subset-fonts.sh`) 만든 서브셋입니다. 세 파일 모두 **SIL Open Font License, Version 1.1 (OFL-1.1)** 조건을 따릅니다.

## 수록 글꼴 및 저작권

| 파일명 | 원 글꼴 / 버전 | 저작권 표시 | 라이선스 | 비고 |
|---|---|---|---|---|
| `Hahmlet.woff2` | Hahmlet (함렡) v1.002 | Copyright 2020 The Hahmlet Project Authors (`https://github.com/hyper-type/hahmlet`) | SIL OFL 1.1 | 가변 글꼴(`wght` 100–900 축 유지) |
| `JangnalSans-Regular.woff2` | IBM Plex Sans KR Regular v1.001 | Copyright 2018 IBM Corp. All rights reserved. | SIL OFL 1.1 | 정적 글꼴 |
| `JangnalSans-SemiBold.woff2` | IBM Plex Sans KR SemiBold v1.001 | Copyright 2018 IBM Corp. All rights reserved. | SIL OFL 1.1 | 정적 글꼴 |

## 서브셋 범위

- KS X 1001 한글 2,350자
- ASCII 출력 가능 문자 (`U+0020`–`U+007E`)
- 화면 표시 기호 (`·` `←` `→` `「` `」` `○` `—` `…`, 단 `℃` 제외; 원본 `Hahmlet.ttf`에 없는 `「` `」`는 `Hahmlet.woff2`에서 제외됨)
- 프로젝트 자료(`data/places.csv`, `data/genrank/week.json`, `data/market/market_cp949.csv`)에 등장하는 모든 문자

## 라이선스 원문 요약 및 준수 사항

SIL Open Font License 1.1 전문과 FAQ는 `https://scripts.sil.org/OFL`에서 확인할 수 있습니다.

- 이 글꼴 소프트웨어는 단독 판매할 수 없으며, 수정(서브셋 포함)·재배포 시 위의 저작권 표시와 SIL OFL 1.1 라이선스를 함께 유지해야 합니다.
- 「Plex」는 예약된 글꼴 이름이라, 글자를 추린 두 파일은 안쪽 이름을 「Jangnal Sans」로 바꿨습니다(`scripts/rename-font.py`). 원문은 `OFL_IBMPlex.txt`, `OFL_Hahmlet.txt`에 있습니다.
- 이 글꼴은 보증 없이 "있는 그대로(AS IS)" 제공됩니다.
