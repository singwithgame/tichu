#!/usr/bin/env python3
"""
솔로 티츄(Solo Tichu) 전체 56장 덱 + 카드 뒷면(총 57종) 일러스트 자동 합성기
- 4가지 유려한 아르누보 문양 엠블럼(옥·검·탑·별)을 수채화 곱하기(Multiply) 블렌딩으로
  2~10 숫자 카드(36장), 문양별 A(4장), 문양별 J·Q·K(12장), 특수 카드(4장), 뒷면(1장)에
  통일된 아이보리 페이퍼(#FBF8F1) + 문양별 아르누보 금박 프레임으로 합성합니다.
"""

from __future__ import annotations

import math
import os
from pathlib import Path
from typing import Dict, List, Tuple

from PIL import Image, ImageChops, ImageDraw, ImageEnhance, ImageFilter

ART_DIR = Path(
    "/home/singwith/.gemini/antigravity/brain/0a03f6df-2e45-4d62-b2aa-6b2d6369d1d7"
)
OUT_DIR = Path("/home/singwith/project/tichu/public/cards")
PREVIEW_PATH = ART_DIR / "scratch" / "deck-contact-sheet.png"

# 2x 슈퍼샘플링으로 초선명 렌더링 후 360x540 WebP 저장
W, H = 720, 1080
OUT_W, OUT_H = 360, 540
IVORY = (251, 248, 241)

SOURCES = {
    # 4종 유려한 아르누보 문양 엠블럼
    "emblem_jade": ART_DIR / "jade_suit_emblem_1797869184378.jpg",
    "emblem_sword": ART_DIR / "tichu_suit_sword_emblem_1797869185360.jpg",
    "emblem_pagoda": ART_DIR / "pagoda_suit_emblem_1797869183922.jpg",
    "emblem_star": ART_DIR / "suit_star_emblem_1797869186435.jpg",
    # 특수 카드 4종 & 카드 뒷면
    "dragon": ART_DIR / "celestial_eastern_dragon_1797853831521.jpg",
    "phoenix": ART_DIR / "celestial_phoenix_card_art_1797853837633.jpg",
    "mahjong": ART_DIR / "celestial_mah_jong_sparrow_1797853830932.jpg",
    "dog": ART_DIR / "celestial_spirit_hound_1797853834127.jpg",
    "card_back": ART_DIR / "luxury_card_back_art_nouveau_1797853842111.jpg",
    # 문양별 12명 완전 개별 코트 캐릭터 원화 (중복 0%) + 에이스 날개 원화
    "jade_11": ART_DIR / "jack_of_jade_1797871962086.jpg",
    "sword_11": ART_DIR / "jack_of_swords_center_illustration_1797871970101.jpg",
    "pagoda_11": ART_DIR / "celestial_young_herald_jack_1797853859748.jpg",
    "star_11": ART_DIR / "jack_of_stars_center_1797871962473.jpg",
    "jade_12": ART_DIR / "queen_of_jade_center_illustration_1797871962502.jpg",
    "sword_12": ART_DIR / "queen_of_swords_1797871995561.jpg",
    "pagoda_12": ART_DIR / "queen_of_pagodas_1797871996882.jpg",
    "star_12": ART_DIR / "queen_celestial_empress_1797853858736.jpg",
    "jade_13": ART_DIR / "king_of_jade_1797869205883.jpg",
    "sword_13": ART_DIR / "king_of_swords_center_1797871996887.jpg",
    "pagoda_13": ART_DIR / "celestial_sovereign_king_1797853858759.jpg",
    "star_13": ART_DIR / "king_of_stars_illustration_1797871999138.jpg",
    "base_a": ART_DIR / "ace_celestial_emblem_1797853858926.jpg",
}

SUIT_THEMES = {
    "jade": {
        "primary": (22, 122, 82),
        "soft_wash": (168, 224, 198),
        "gold": (196, 165, 98),
        "tint_rgb": (0.86, 1.04, 0.92),  # 에메랄드 청옥 조화
        "invert_lower": True,
    },
    "sword": {
        "primary": (38, 48, 66),
        "soft_wash": (182, 194, 214),
        "gold": (170, 168, 178),
        "tint_rgb": (0.88, 0.91, 0.98),  # 월광 흑은(실버·슬레이트) 조화
        "invert_lower": True,
    },
    "pagoda": {
        "primary": (25, 92, 168),
        "soft_wash": (172, 206, 240),
        "gold": (198, 164, 96),
        "tint_rgb": (0.86, 0.94, 1.07),  # 사파이어 청람 조화
        "invert_lower": False,
    },
    "star": {
        "primary": (191, 40, 57),
        "soft_wash": (244, 188, 194),
        "gold": (210, 152, 118),
        "tint_rgb": (1.07, 0.87, 0.88),  # 루비 로즈골드 조화
        "invert_lower": True,
    },
}

# 2~10 전통 플레잉카드 균형 핍 좌표 (좌상/우하 코너 인덱스와 겹치지 않도록 안전 여백 확보)
PIP_LAYOUTS: Dict[int, Tuple[int, List[Tuple[float, float]]]] = {
    2: (272, [(0.50, 0.31), (0.50, 0.69)]),
    3: (218, [(0.50, 0.26), (0.50, 0.50), (0.50, 0.74)]),
    4: (198, [(0.35, 0.31), (0.65, 0.31), (0.35, 0.69), (0.65, 0.69)]),
    5: (
        186,
        [(0.34, 0.30), (0.66, 0.30), (0.50, 0.50), (0.34, 0.70), (0.66, 0.70)],
    ),
    6: (
        166,
        [
            (0.35, 0.28),
            (0.65, 0.28),
            (0.35, 0.50),
            (0.65, 0.50),
            (0.35, 0.72),
            (0.65, 0.72),
        ],
    ),
    7: (
        158,
        [
            (0.34, 0.27),
            (0.66, 0.27),
            (0.50, 0.385),
            (0.34, 0.50),
            (0.66, 0.50),
            (0.34, 0.73),
            (0.66, 0.73),
        ],
    ),
    8: (
        154,
        [
            (0.34, 0.265),
            (0.66, 0.265),
            (0.50, 0.382),
            (0.34, 0.50),
            (0.66, 0.50),
            (0.50, 0.618),
            (0.34, 0.735),
            (0.66, 0.735),
        ],
    ),
    9: (
        136,
        [
            (0.34, 0.25),
            (0.66, 0.25),
            (0.34, 0.415),
            (0.66, 0.415),
            (0.50, 0.50),
            (0.34, 0.585),
            (0.66, 0.585),
            (0.34, 0.75),
            (0.66, 0.75),
        ],
    ),
    10: (
        132,
        [
            (0.34, 0.25),
            (0.66, 0.25),
            (0.50, 0.33),
            (0.34, 0.415),
            (0.66, 0.415),
            (0.34, 0.585),
            (0.66, 0.585),
            (0.50, 0.67),
            (0.34, 0.75),
            (0.66, 0.75),
        ],
    ),
}


def sample_corner_bg(img: Image.Image) -> Tuple[int, int, int]:
    """원화 네 모서리 평균색을 샘플링해 페이퍼 배경 기준색을 계산합니다."""
    rgb = img.convert("RGB")
    w, h = rgb.size
    pts = [
        rgb.getpixel((8, 8)),
        rgb.getpixel((w - 9, 8)),
        rgb.getpixel((8, h - 9)),
        rgb.getpixel((w - 9, h - 9)),
    ]
    return tuple(int(sum(p[i] for p in pts) / 4) for i in range(3))


def normalize_to_white_paper(img: Image.Image) -> Image.Image:
    """
    원화의 아이보리 배경을 순수 흰색(255,255,255)으로 정규화합니다.
    이후 곱하기(Multiply) 블렌딩 시 경계선·할로 없이 수채화가 종이 위에 완벽하게 스며듭니다.
    """
    rgb = img.convert("RGB")
    bg = sample_corner_bg(rgb)
    lut: List[int] = []
    for ch in range(3):
        denom = max(200, bg[ch])
        for v in range(256):
            scaled = int(round(min(255.0, (v / denom) * 255.0)))
            # 미세한 종이 노이즈(249~255)를 깔끔한 순백(255)으로 정리
            if scaled >= 249:
                scaled = 255
            lut.append(scaled)
    return rgb.point(lut)


def trim_emblem_square(img: Image.Image) -> Image.Image:
    """문양 엠블럼의 여백을 균일하게 크롭해 정사각형 정규화 이미지를 반환합니다."""
    norm = normalize_to_white_paper(img)
    gray = norm.convert("L")
    # 244 이하(실제 그림 영역)의 바운딩 박스 계산
    mask = gray.point(lambda p: 255 if p < 244 else 0)
    bbox = mask.getbbox()
    if not bbox:
        return norm

    x0, y0, x1, y1 = bbox
    bw, bh = x1 - x0, y1 - y0
    side = int(max(bw, bh) * 1.08)
    cx, cy = (x0 + x1) // 2, (y0 + y1) // 2

    canvas = Image.new("RGB", (side, side), (255, 255, 255))
    crop = norm.crop((x0, y0, x1, y1))
    canvas.paste(crop, ((side - bw) // 2, (side - bh) // 2))
    return canvas


def multiply_paste(
    base: Image.Image,
    white_bg_art: Image.Image,
    cx: int,
    cy: int,
    target_w: int,
    target_h: int,
    rotate_deg: float = 0.0,
) -> None:
    """순백 배경 정규화 일러스트를 중심(cx, cy)에 곱하기 블렌딩으로 부드럽게 합성합니다."""
    art = white_bg_art.resize((target_w, target_h), Image.Resampling.LANCZOS)
    if rotate_deg:
        art = art.rotate(rotate_deg, resample=Image.Resampling.BICUBIC, fillcolor=(255, 255, 255))
    x0 = int(cx - art.width / 2)
    y0 = int(cy - art.height / 2)

    # 경계 클리핑 처리
    bx0, by0 = max(0, x0), max(0, y0)
    bx1, by1 = min(base.width, x0 + art.width), min(base.height, y0 + art.height)
    if bx1 <= bx0 or by1 <= by0:
        return

    base_region = base.crop((bx0, by0, bx1, by1))
    art_region = art.crop((bx0 - x0, by0 - y0, bx1 - x0, by1 - y0))
    blended = ImageChops.multiply(base_region, art_region)
    base.paste(blended, (bx0, by0))


def create_ivory_paper(
    wash_color: Tuple[int, int, int],
    wash_strength: float = 0.14,
    gold_halo: bool = False,
) -> Image.Image:
    """따뜻한 진주 아이보리(#FBF8F1) 바탕에 은은한 문양 수채화 광채를 입힌 캔버스 생성."""
    base = Image.new("RGBA", (W, H), (*IVORY, 255))
    overlay = Image.new("RGBA", (W, H), (0, 0, 0, 0))
    draw = ImageDraw.Draw(overlay)

    # 중앙 부드러운 수채화 원형 번짐
    cx, cy = W // 2, H // 2
    max_r = int(min(W, H) * 0.52)
    alpha_max = int(255 * wash_strength)
    for step in range(18, 0, -1):
        r = int(max_r * (step / 18))
        a = int(alpha_max * ((1 - step / 18) ** 1.35) * 0.45)
        draw.ellipse((cx - r, cy - r, cx + r, cy + r), fill=(*wash_color, a))

    if gold_halo:
        # 점수 카드(5, 10)용 은은한 금빛 수채화 후광
        halo_r = int(min(W, H) * 0.34)
        for step in range(14, 0, -1):
            r = int(halo_r * (step / 14))
            a = int(42 * ((1 - step / 14) ** 1.4))
            draw.ellipse((cx - r, cy - r, cx + r, cy + r), fill=(238, 198, 112, a))

    overlay = overlay.filter(ImageFilter.GaussianBlur(radius=38))
    combined = Image.alpha_composite(base, overlay)
    return combined.convert("RGB")


def draw_art_nouveau_frame(
    canvas: Image.Image,
    suit: str | None,
    is_point_card: bool = False,
) -> Image.Image:
    """
    모든 카드가 한 세트의 수집용 덱처럼 보이도록 문양별 유려한 아르누보 내부 금박 프레임을 그립니다.
    (좌상단·우하단 숫자 인덱스 영역은 깔끔히 비워 두어 가독성을 최상으로 유지합니다.)
    """
    rgba = canvas.convert("RGBA")
    layer = Image.new("RGBA", (W, H), (0, 0, 0, 0))
    draw = ImageDraw.Draw(layer)

    if suit is not None:
        theme = SUIT_THEMES[suit]
        accent = theme["primary"]
        gold = theme["gold"]
    else:
        accent = (182, 146, 78)
        gold = (214, 178, 102)

    m = 22  # 외곽 여백
    inner = 34
    gold_line = (*gold, 150 if not is_point_card else 210)
    accent_line = (*accent, 115)

    # 외곽 섬세한 라운드 금박선
    draw.rounded_rectangle(
        (m, m, W - m, H - m),
        radius=26,
        outline=gold_line,
        width=3 if not is_point_card else 4,
    )

    # 우상단 & 좌하단 대각 코너 아르누보 곡선 장식 (좌상/우하 인덱스 간섭 제로!)
    tr_x, tr_y = W - inner, inner
    bl_x, bl_y = inner, H - inner

    if suit == "jade":
        # 옥: 유려한 보타니컬 곡선 + 작은 보옥 마름모
        draw.arc((tr_x - 86, tr_y - 6, tr_x + 6, tr_y + 86), 270, 360, fill=accent_line, width=3)
        draw.arc((bl_x - 6, bl_y - 86, bl_x + 86, bl_y + 6), 90, 180, fill=accent_line, width=3)
        for px, py in ((tr_x - 16, tr_y + 16), (bl_x + 16, bl_y - 16)):
            draw.polygon([(px, py - 10), (px + 7, py), (px, py + 10), (px - 7, py)], fill=(*accent, 150))
    elif suit == "sword":
        # 검: 날렵한 초승달 아크 + 다이아몬드 별점
        draw.line([(tr_x - 74, tr_y + 4), (tr_x - 4, tr_y + 4), (tr_x - 4, tr_y + 74)], fill=accent_line, width=3)
        draw.line([(bl_x + 4, bl_y - 74), (bl_x + 4, bl_y - 4), (bl_x + 74, bl_y - 4)], fill=accent_line, width=3)
        for px, py in ((tr_x - 18, tr_y + 18), (bl_x + 18, bl_y - 18)):
            draw.ellipse((px - 5, py - 5, px + 5, py + 5), outline=(*accent, 165), width=2)
    elif suit == "pagoda":
        # 탑: 유려한 기와 처마 곡선 + 이중 테두리 코너
        draw.arc((tr_x - 94, tr_y - 14, tr_x + 14, tr_y + 94), 275, 355, fill=gold_line, width=3)
        draw.arc((tr_x - 66, tr_y + 8, tr_x - 8, tr_y + 66), 270, 360, fill=accent_line, width=3)
        draw.arc((bl_x - 14, bl_y - 94, bl_x + 94, bl_y + 14), 95, 175, fill=gold_line, width=3)
        draw.arc((bl_x + 8, bl_y - 66, bl_x + 66, bl_y - 8), 90, 180, fill=accent_line, width=3)
    elif suit == "star":
        # 별: 4각 성좌 팁 + 우아한 리본 호
        draw.arc((tr_x - 82, tr_y - 4, tr_x + 4, tr_y + 82), 270, 360, fill=accent_line, width=3)
        draw.arc((bl_x - 4, bl_y - 82, bl_x + 82, bl_y + 4), 90, 180, fill=accent_line, width=3)
        for px, py in ((tr_x - 18, tr_y + 18), (bl_x + 18, bl_y - 18)):
            draw.polygon(
                [
                    (px, py - 11),
                    (px + 3, py - 3),
                    (px + 11, py),
                    (px + 3, py + 3),
                    (px, py + 11),
                    (px - 3, py + 3),
                    (px - 11, py),
                    (px - 3, py - 3),
                ],
                fill=(*accent, 165),
            )
    else:
        # 특수 카드: 이중 금박 엠블럼 프레임
        draw.rounded_rectangle(
            (m + 8, m + 8, W - m - 8, H - m - 8),
            radius=20,
            outline=(*gold, 95),
            width=2,
        )

    return Image.alpha_composite(rgba, layer).convert("RGB")


def regrade_portrait_for_suit(
    art_white_bg: Image.Image,
    suit: str,
    preserve_native: bool = False,
) -> Image.Image:
    """
    코트 카드 원화를 문양별 색감(에메랄드 옥 / 흑은 검 / 사파이어 탑 / 루비 별)으로 자연스럽게 조율합니다.
    - 순백 종이(밝기 > 235)는 그대로 유지하고,
    - 의상·리본·배경 장식의 색감을 각 문양의 시그니처 팔레트로 부드럽게 옮깁니다.
    """
    if preserve_native:
        return art_white_bg.copy()

    img = art_white_bg.convert("RGB")
    px = img.load()
    w, h = img.size

    if suit == "sword":
        # 검(Sword): 고귀한 월광 흑은·플래티넘·슬레이트 톤 (피부 온기는 은은하게 보존)
        for y in range(h):
            for x in range(w):
                r, g, b = px[x, y]
                if r > 240 and g > 238 and b > 232:
                    continue
                lum = 0.299 * r + 0.587 * g + 0.114 * b
                # 따뜻한 피부톤(높은 밝기 + 약한 살구색)은 자연스럽게 유지
                is_skin = lum > 175 and (r - b) > 8 and (r - b) < 48 and g > b
                if is_skin:
                    nr = int(min(255, r * 0.99))
                    ng = int(min(255, g * 0.99))
                    nb = int(min(255, b * 1.01))
                else:
                    # 의상/리본을 세련된 슬레이트 실버·흑요석 톤으로 탈색 및 쿨톤화
                    nr = int(min(255, lum * 0.72 + r * 0.24 - 6))
                    ng = int(min(255, lum * 0.74 + g * 0.24 - 3))
                    nb = int(min(255, lum * 0.78 + b * 0.24 + 8))
                px[x, y] = (max(0, nr), max(0, ng), max(0, nb))
        return img

    if suit == "jade":
        # 옥(Jade): 싱그러운 청옥·에메랄드·세이지 골드 톤
        for y in range(h):
            for x in range(w):
                r, g, b = px[x, y]
                if r > 240 and g > 238 and b > 232:
                    continue
                lum = 0.299 * r + 0.587 * g + 0.114 * b
                is_skin = lum > 180 and (r - b) > 10 and (r - b) < 44 and r > g > b
                if is_skin:
                    continue
                nr = int(min(255, r * 0.80 + lum * 0.08))
                ng = int(min(255, g * 1.03 + 6))
                nb = int(min(255, b * 0.88 + 4))
                px[x, y] = (max(0, nr), max(0, ng), max(0, nb))
        return img

    if suit == "pagoda":
        # 탑(Pagoda): 선명한 로열 사파이어·천청(Azure)·골드 톤
        for y in range(h):
            for x in range(w):
                r, g, b = px[x, y]
                if r > 240 and g > 238 and b > 232:
                    continue
                lum = 0.299 * r + 0.587 * g + 0.114 * b
                is_skin = lum > 180 and (r - b) > 10 and (r - b) < 46 and r > g > b
                if is_skin:
                    continue
                nr = int(min(255, r * 0.72))
                ng = int(min(255, g * 0.89 + 4))
                nb = int(min(255, b * 1.16 + 18))
                px[x, y] = (max(0, nr), max(0, ng), max(0, nb))
        return img

    if suit == "star":
        # 별(Star): 화사한 루비 크림슨·로즈골드·성좌 톤
        for y in range(h):
            for x in range(w):
                r, g, b = px[x, y]
                if r > 240 and g > 238 and b > 232:
                    continue
                lum = 0.299 * r + 0.587 * g + 0.114 * b
                is_skin = lum > 188 and (r - b) > 10 and (r - b) < 44 and r > g > b
                if is_skin:
                    continue
                nr = int(min(255, max(r, g) * 1.12 + 16))
                ng = int(min(255, g * 0.74 + 4))
                nb = int(min(255, b * 0.76 + 6))
                px[x, y] = (max(0, nr), max(0, ng), max(0, nb))
        return img

    return img


def build_ace_card(
    suit: str,
    ace_wings_white: Image.Image,
    emblem: Image.Image,
) -> Image.Image:
    """
    4가지 문양별 고유 에이스(A) 카드 생성:
    날개·월계관 원화의 중앙 나침반을 부드럽게 비우고,
    각 문양의 대형 유려한 아르누보 엠블럼(옥·검·탑·별)을 중앙에 당당히 안착시킵니다.
    """
    theme = SUIT_THEMES[suit]
    canvas = create_ivory_paper(theme["soft_wash"], wash_strength=0.22, gold_halo=True)

    # 날개·월계관을 문양 톤으로 조율
    wings = regrade_portrait_for_suit(ace_wings_white, suit, preserve_native=False)
    wings = wings.resize((W, H), Image.Resampling.LANCZOS)

    # 중앙 원형 영역을 부드럽게 순백 페이드아웃해 중앙 문양 엠블럼이 완벽히 돋보이게 처리
    center_mask = Image.new("L", (W, H), 0)
    mdraw = ImageDraw.Draw(center_mask)
    cx, cy = W // 2, int(H * 0.50)
    r_clear = 162 if suit != "sword" else 142
    mdraw.ellipse((cx - r_clear, cy - r_clear, cx + r_clear, cy + r_clear), fill=255)
    center_mask = center_mask.filter(ImageFilter.GaussianBlur(radius=34))
    white_fill = Image.new("RGB", (W, H), (255, 255, 255))
    wings_cleared = Image.composite(white_fill, wings, center_mask)

    # 배경 날개·월계관 합성
    blended = ImageChops.multiply(canvas, wings_cleared)

    # 대형 문양 고유 아르누보 엠블럼을 중앙에 합성!
    emblem_size = 430 if suit == "sword" else 390
    multiply_paste(blended, emblem, cx, cy, emblem_size, emblem_size)

    return draw_art_nouveau_frame(blended, suit, is_point_card=False)


def build_court_card(
    suit: str,
    rank: int,
    base_art_white: Image.Image,
    emblem: Image.Image,
    mirror: bool,
    preserve_native: bool,
    zoom: float = 1.0,
) -> Image.Image:
    """
    문양별 구분되는 J(11), Q(12), K(13) 코트 카드 생성:
    - 문양별 색감 조율 + 좌우 대칭/프레이밍 차별화
    - 우상단 로열 문장 위치에 유려한 문양 엠블럼 크레스트(Crest) 합성
    - 문양별 아르누보 금박 프레임
    """
    theme = SUIT_THEMES[suit]
    canvas = create_ivory_paper(
        theme["soft_wash"],
        wash_strength=0.20,
        gold_halo=(rank == 13),  # K는 +10점 카드이므로 은은한 금빛 후광!
    )

    art = regrade_portrait_for_suit(base_art_white, suit, preserve_native=preserve_native)
    if mirror:
        art = art.transpose(Image.Transpose.FLIP_LEFT_RIGHT)

    # 캔버스에 맞춘 리사이즈(약간 여백 확보)
    tw = int(W * 0.94 * zoom)
    th = int(H * 0.94 * zoom)
    art_resized = art.resize((tw, th), Image.Resampling.LANCZOS)

    # 중앙 약간 아래쪽에 안정적으로 배치
    cy = int(H * 0.52)
    multiply_paste(canvas, art_resized, W // 2, cy, tw, th)

    # 문양 식별성을 높이는 우상단 섬세한 아르누보 문양 크레스트 (지팡이·검 끝과 겹치지 않는 최상단 여백 배치)
    crest_size = 108 if suit != "sword" else 118
    multiply_paste(canvas, emblem, W - 88, 92, crest_size, crest_size)

    return draw_art_nouveau_frame(canvas, suit, is_point_card=(rank == 13))


def build_number_card(suit: str, rank: int, emblem: Image.Image) -> Image.Image:
    """2~10 숫자 카드: 유려한 아르누보 문양 엠블럼을 전통 플레잉카드 핍 구도로 정밀 배치."""
    theme = SUIT_THEMES[suit]
    is_point = rank in (5, 10)
    canvas = create_ivory_paper(
        theme["soft_wash"],
        wash_strength=0.14 if not is_point else 0.19,
        gold_halo=is_point,
    )

    pip_size, coords = PIP_LAYOUTS[rank]
    # 검(Sword)은 세로로 긴 형태라 살짝 키워주면 시각적 균형이 완벽함
    if suit == "sword":
        pip_size = int(pip_size * 1.12)

    for nx, ny in coords:
        px = int(nx * W)
        py = int(ny * H)
        rot = 180.0 if (theme["invert_lower"] and ny > 0.52) else 0.0
        # 5번 카드의 중앙 핍은 살짝 크게 강조
        size = int(pip_size * 1.12) if (rank == 5 and nx == 0.50 and ny == 0.50) else pip_size
        multiply_paste(canvas, emblem, px, py, size, size, rotate_deg=rot)

    return draw_art_nouveau_frame(canvas, suit, is_point_card=is_point)


def build_special_card(kind: str, raw_art: Image.Image) -> Image.Image:
    """특수 카드 4장(용·봉황·참새·개)에도 통일된 골드 아르누보 프레임을 입힙니다."""
    wash_map = {
        "dragon": (172, 218, 224),
        "phoenix": (246, 194, 184),
        "mahjong": (182, 224, 194),
        "dog": (186, 212, 232),
    }
    canvas = create_ivory_paper(
        wash_map[kind],
        wash_strength=0.16,
        gold_halo=(kind in ("dragon", "phoenix")),
    )
    norm = normalize_to_white_paper(raw_art)
    multiply_paste(canvas, norm, W // 2, int(H * 0.51), int(W * 0.94), int(H * 0.94))
    return draw_art_nouveau_frame(canvas, None, is_point_card=(kind in ("dragon", "phoenix")))


def save_webp(img: Image.Image, out_path: Path, quality: int = 84) -> float:
    resized = img.resize((OUT_W, OUT_H), Image.Resampling.LANCZOS)
    resized = ImageEnhance.Sharpness(resized).enhance(1.06)
    resized.save(out_path, format="WEBP", quality=quality, method=6)
    return out_path.stat().st_size / 1024.0


def main() -> None:
    OUT_DIR.mkdir(parents=True, exist_ok=True)
    PREVIEW_PATH.parent.mkdir(parents=True, exist_ok=True)

    # 기존 구형 공용 파일(rank-j/q/k/a.webp) 제거
    for legacy in ("rank-j.webp", "rank-q.webp", "rank-k.webp", "rank-a.webp"):
        p = OUT_DIR / legacy
        if p.exists():
            p.unlink()

    # 4종 문양 엠블럼 로드 및 정규화
    emblems = {
        suit: trim_emblem_square(Image.open(SOURCES[f"emblem_{suit}"]))
        for suit in ("jade", "sword", "pagoda", "star")
    }

    # 에이스 날개 원화 정규화
    base_a = normalize_to_white_paper(Image.open(SOURCES["base_a"]))

    total_kb = 0.0
    generated: Dict[str, Image.Image] = {}

    # 1) 52장 일반 카드 (2~10 + 문양별 12명 개별 J, Q, K + 문양별 4종 고유 A)
    for suit in ("jade", "sword", "pagoda", "star"):
        emblem = emblems[suit]

        # 2~10 숫자 핍 카드
        for rank in range(2, 11):
            card_img = build_number_card(suit, rank, emblem)
            key = f"{suit}-{rank}"
            total_kb += save_webp(card_img, OUT_DIR / f"{key}.webp", quality=82)
            generated[key] = card_img

        # J(11), Q(12), K(13): 12명 전원 개별 고유 원화를 원본 색감 그대로 보존해 합성!
        for rank in (11, 12, 13):
            native_art = normalize_to_white_paper(Image.open(SOURCES[f"{suit}_{rank}"]))
            court_img = build_court_card(
                suit=suit,
                rank=rank,
                base_art_white=native_art,
                emblem=emblem,
                mirror=False,
                preserve_native=True,
                zoom=1.0,
            )
            key = f"{suit}-{rank}"
            total_kb += save_webp(court_img, OUT_DIR / f"{key}.webp", quality=84)
            generated[key] = court_img

        # A (14): 각 문양의 대형 유려 엠블럼이 날개·월계관 중앙에 안착된 4종 완전 개별 에이스!
        a_img = build_ace_card(suit, base_a, emblem)
        total_kb += save_webp(a_img, OUT_DIR / f"{suit}-14.webp", quality=84)
        generated[f"{suit}-14"] = a_img

    # 2) 특수 카드 4장 (통일 골드 프레임 적용)
    for kind in ("dragon", "phoenix", "mahjong", "dog"):
        sp_img = build_special_card(kind, Image.open(SOURCES[kind]))
        total_kb += save_webp(sp_img, OUT_DIR / f"{kind}.webp", quality=86)
        generated[kind] = sp_img

    # 3) 카드 뒷면
    back_img = Image.open(SOURCES["card_back"]).convert("RGB")
    total_kb += save_webp(back_img, OUT_DIR / "card-back.webp", quality=86)
    generated["card-back"] = back_img

    # 4) 시각 검수용 전체 핵심 샘플 컨택트 시트 생성 (4문양 × [2, 5, 10, J, Q, K, A] + 특수 4종)
    cols = 7
    rows = 5
    tw, th = 180, 270
    gap = 12
    sheet = Image.new("RGB", (cols * (tw + gap) + gap, rows * (th + gap) + gap), (14, 18, 26))

    sample_ranks = [2, 5, 10, 11, 12, 13, 14]
    for r_idx, suit in enumerate(("jade", "sword", "pagoda", "star")):
        for c_idx, rank in enumerate(sample_ranks):
            thumb = generated[f"{suit}-{rank}"].resize((tw, th), Image.Resampling.LANCZOS)
            sheet.paste(thumb, (gap + c_idx * (tw + gap), gap + r_idx * (th + gap)))

    bottom_keys = ["dragon", "phoenix", "mahjong", "dog", "card-back", "jade-7", "star-8"]
    for c_idx, key in enumerate(bottom_keys):
        thumb = generated[key].resize((tw, th), Image.Resampling.LANCZOS)
        sheet.paste(thumb, (gap + c_idx * (tw + gap), gap + 4 * (th + gap)))

    sheet.save(PREVIEW_PATH, format="PNG")

    print(f"총 {len(generated)}장 전체 덱 WebP 이미지 생성 완료! 총 용량: {total_kb:.1f} KB ({total_kb/1024:.2f} MB)")
    print(f"시각 검수 시트: {PREVIEW_PATH}")


if __name__ == "__main__":
    main()
