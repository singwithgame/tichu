#!/usr/bin/env python3
"""
솔로 티츄(Solo Tichu) 두 번째 테마: 모던 판타지(Modern Luminous) 전체 57장 덱 합성기
- 기존 클래식 덱(public/cards/)은 전혀 건드리지 않고 public/cards-modern/에 57장 WebP를 생성합니다.
- 4종 크리스탈 엠블럼 + 4종 풀블리드 특수 카드 + 오로라 나비 카드 뒷면 + 화려한 보케·역광 배경을 조합합니다.
"""

from __future__ import annotations

import math
import random
from collections import deque
from pathlib import Path
from typing import Dict, List, Tuple

from PIL import Image, ImageChops, ImageDraw, ImageEnhance, ImageFilter

ART_DIR = Path(
    "/home/singwith/.gemini/antigravity/brain/0a03f6df-2e45-4d62-b2aa-6b2d6369d1d7"
)
OUT_DIR = Path("/home/singwith/project/tichu/public/cards-modern")
PREVIEW_PATH = ART_DIR / "scratch" / "modern-deck-contact-sheet.png"

W, H = 720, 1080
OUT_W, OUT_H = 360, 540

SOURCES = {
    # 모던 판타지 4종 크리스탈 엠블럼
    "emblem_jade": ART_DIR / "jade_emblem_icon_1797898699901.jpg",
    "emblem_sword": ART_DIR / "sword_emblem_icon_1797898700597.jpg",
    "emblem_pagoda": ART_DIR / "pagoda_emblem_1797898708785.jpg",
    "emblem_star": ART_DIR / "star_emblem_icon_1797898699797.jpg",
    # 모던 판타지 풀블리드 특수 카드 4종 & 카드 뒷면
    "dragon": ART_DIR / "dragon_card_art_1797898788847.jpg",
    "phoenix": ART_DIR / "phoenix_card_art_1797898778595.jpg",
    "mahjong": ART_DIR / "mahjong_sparrow_card_1797898780810.jpg",
    "dog": ART_DIR / "tichu_dog_card_1797898781047.jpg",
    "card_back": ART_DIR / "fantasy_rpg_card_back_v2_1797898718432.jpg",
    # 12명 개별 캐릭터 원화 (추후 모던 신규 캐릭터 생성 시 여기 경로만 교체하면 즉시 반영!)
    "jade_11": ART_DIR / "jack_of_jade_1797871962086.jpg",
    "sword_11": ART_DIR / "jack_of_swords_center_illustration_1797871970101.jpg",
    "pagoda_11": ART_DIR / "celestial_young_herald_jack_1797853859748.jpg",
    "star_11": ART_DIR / "jack_of_stars_center_1797871962473.jpg",
    "jade_12": ART_DIR / "queen_of_jade_center_illustration_1797871962502.jpg",
    "sword_12": ART_DIR / "queen_of_swords_1797871995561.jpg",
    "pagoda_12": ART_DIR / "queen_of_pagodas_1797898837369.jpg",
    "star_12": ART_DIR / "queen_celestial_empress_1797853858736.jpg",
    "jade_13": ART_DIR / "king_of_jade_1797869205883.jpg",
    "sword_13": ART_DIR / "king_of_swords_center_1797871996887.jpg",
    "pagoda_13": ART_DIR / "celestial_sovereign_king_1797853858759.jpg",
    "star_13": ART_DIR / "king_of_stars_illustration_1797871999138.jpg",
}

# 모던 판타지 문양별 화려한 발광 컬러 팔레트
MODERN_THEMES = {
    "jade": {
        "bg_top": (12, 58, 52),
        "bg_mid": (18, 92, 72),
        "bg_bot": (7, 26, 24),
        "glow_a": (92, 248, 198),
        "glow_b": (176, 255, 168),
        "bokeh_colors": [(102, 244, 255), (124, 255, 186), (255, 242, 164)],
        "border": (110, 242, 192),
        "invert_lower": True,
    },
    "sword": {
        "bg_top": (20, 26, 56),
        "bg_mid": (38, 42, 88),
        "bg_bot": (10, 13, 28),
        "glow_a": (158, 206, 255),
        "glow_b": (196, 152, 255),
        "bokeh_colors": [(178, 224, 255), (206, 162, 255), (242, 248, 255)],
        "border": (190, 212, 255),
        "invert_lower": True,
    },
    "pagoda": {
        "bg_top": (10, 44, 94),
        "bg_mid": (22, 84, 152),
        "bg_bot": (8, 20, 46),
        "glow_a": (98, 216, 255),
        "glow_b": (255, 218, 132),
        "bokeh_colors": [(102, 224, 255), (255, 226, 148), (156, 202, 255)],
        "border": (118, 214, 255),
        "invert_lower": False,
    },
    "star": {
        "bg_top": (64, 16, 44),
        "bg_mid": (112, 26, 62),
        "bg_bot": (24, 8, 20),
        "glow_a": (255, 118, 156),
        "glow_b": (255, 206, 122),
        "bokeh_colors": [(255, 132, 174), (255, 216, 132), (218, 142, 255)],
        "border": (255, 138, 168),
        "invert_lower": True,
    },
}

PIP_LAYOUTS: Dict[int, Tuple[int, List[Tuple[float, float]]]] = {
    2: (286, [(0.50, 0.31), (0.50, 0.69)]),
    3: (226, [(0.50, 0.26), (0.50, 0.50), (0.50, 0.74)]),
    4: (206, [(0.35, 0.31), (0.65, 0.31), (0.35, 0.69), (0.65, 0.69)]),
    5: (
        192,
        [(0.34, 0.30), (0.66, 0.30), (0.50, 0.50), (0.34, 0.70), (0.66, 0.70)],
    ),
    6: (
        172,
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
        164,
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
        158,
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
        142,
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
        136,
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


def sample_corner_color(img: Image.Image) -> Tuple[int, int, int]:
    rgb = img.convert("RGB")
    w, h = rgb.size
    pts = [
        rgb.getpixel((8, 8)),
        rgb.getpixel((w - 9, 8)),
        rgb.getpixel((8, h - 9)),
        rgb.getpixel((w - 9, h - 9)),
    ]
    return tuple(int(sum(p[i] for p in pts) / 4) for i in range(3))


def prepare_dark_emblem_rgba(img: Image.Image) -> Image.Image:
    """
    어두운 배경 위 발광 크리스탈 엠블럼을 깔끔히 크롭하고
    배경 픽셀을 부드러운 알파 마스크로 변환해 어떤 화려한 배경 위에도 경계 없이 합성되게 합니다.
    """
    rgb = img.convert("RGB")
    bg = sample_corner_color(rgb)
    w, h = rgb.size
    px = rgb.load()

    alpha = Image.new("L", (w, h), 0)
    apx = alpha.load()

    min_x, min_y, max_x, max_y = w, h, 0, 0
    for y in range(h):
        for x in range(w):
            r, g, b = px[x, y]
            dist = math.sqrt((r - bg[0]) ** 2 + (g - bg[1]) ** 2 + (b - bg[2]) ** 2)
            # 부드러운 발광 페더링
            if dist <= 16:
                a = 0
            elif dist >= 62:
                a = 255
            else:
                a = int(((dist - 16) / 46.0) * 255)
            apx[x, y] = a
            if a > 24:
                if x < min_x:
                    min_x = x
                if y < min_y:
                    min_y = y
                if x > max_x:
                    max_x = x
                if y > max_y:
                    max_y = y

    rgba = rgb.convert("RGBA")
    rgba.putalpha(alpha)

    if max_x <= min_x or max_y <= min_y:
        return rgba

    bw = max_x - min_x + 1
    bh = max_y - min_y + 1
    side = int(max(bw, bh) * 1.06)
    out = Image.new("RGBA", (side, side), (0, 0, 0, 0))
    crop = rgba.crop((min_x, min_y, max_x + 1, max_y + 1))
    out.paste(crop, ((side - bw) // 2, (side - bh) // 2), crop)
    return out


def extract_character_rgba(img: Image.Image) -> Image.Image:
    """
    아이보리 배경 원화에서 가장자리 Flood-Fill로 바깥쪽 배경만 정확히 투명화합니다.
    (캐릭터의 흰 의상·눈동자·하이라이트는 내부 영역이라 100% 온전하게 보존됩니다!)
    """
    rgb = img.convert("RGB")
    # 연산 속도를 위해 먼저 720x1080 수준으로 맞춤
    rgb = rgb.resize((W, H), Image.Resampling.LANCZOS)
    bg = sample_corner_color(rgb)
    w, h = rgb.size
    px = rgb.load()

    visited = bytearray(w * h)
    is_bg = bytearray(w * h)
    q: deque[Tuple[int, int]] = deque()

    def close_to_bg(x: int, y: int, tol: float = 28.0) -> bool:
        r, g, b = px[x, y]
        return (
            abs(r - bg[0]) + abs(g - bg[1]) + abs(b - bg[2]) <= tol * 1.9
            and r > 215
            and g > 210
            and b > 200
        )

    # 4면 외곽 테두리 시드 등록
    for x in range(w):
        for y in (0, h - 1):
            if close_to_bg(x, y):
                idx = y * w + x
                if not visited[idx]:
                    visited[idx] = 1
                    is_bg[idx] = 1
                    q.append((x, y))
    for y in range(h):
        for x in (0, w - 1):
            if close_to_bg(x, y):
                idx = y * w + x
                if not visited[idx]:
                    visited[idx] = 1
                    is_bg[idx] = 1
                    q.append((x, y))

    while q:
        cx, cy = q.popleft()
        for nx, ny in ((cx + 1, cy), (cx - 1, cy), (cx, cy + 1), (cx, cy - 1)):
            if 0 <= nx < w and 0 <= ny < h:
                idx = ny * w + nx
                if not visited[idx] and close_to_bg(nx, ny):
                    visited[idx] = 1
                    is_bg[idx] = 1
                    q.append((nx, ny))

    # 알파 마스크 생성 + 미세 외곽 페더링
    alpha = Image.new("L", (w, h), 255)
    apx = alpha.load()
    for y in range(h):
        row_off = y * w
        for x in range(w):
            if is_bg[row_off + x]:
                apx[x, y] = 0

    # 경계 1~2px만 살짝 안쪽으로 줄이고 부드럽게 블러해 흰 테두리(halo) 완벽 제거
    alpha = alpha.filter(ImageFilter.MinFilter(3))
    alpha = alpha.filter(ImageFilter.GaussianBlur(radius=1.2))

    # 모던 판타지 톤에 맞게 색감·대비를 화사하게 끌어올림
    vivid = ImageEnhance.Color(rgb).enhance(1.42)
    vivid = ImageEnhance.Contrast(vivid).enhance(1.12)
    vivid = ImageEnhance.Sharpness(vivid).enhance(1.15)

    rgba = vivid.convert("RGBA")
    rgba.putalpha(alpha)
    return rgba


def create_modern_backdrop(
    suit: str,
    seed: int,
    intense_glow: bool = False,
    gold_boost: bool = False,
) -> Image.Image:
    """
    화려한 모던 판타지 RPG 감성의 풀컬러 발광 그라데이션 + 햇살/빛줄기 + 영롱한 보케 배경 생성.
    """
    theme = MODERN_THEMES[suit]
    rng = random.Random(seed)

    # 1) 3단 수직 리치 그라데이션
    base = Image.new("RGB", (W, H), theme["bg_bot"])
    bpx = base.load()
    t_r, t_g, t_b = theme["bg_top"]
    m_r, m_g, m_b = theme["bg_mid"]
    d_r, d_g, d_b = theme["bg_bot"]

    for y in range(H):
        t = y / (H - 1)
        if t < 0.45:
            k = t / 0.45
            r = int(t_r + (m_r - t_r) * k)
            g = int(t_g + (m_g - t_g) * k)
            b = int(t_b + (m_b - t_b) * k)
        else:
            k = (t - 0.45) / 0.55
            r = int(m_r + (d_r - m_r) * k)
            g = int(m_g + (d_g - m_g) * k)
            b = int(m_b + (d_b - m_b) * k)
        for x in range(W):
            bpx[x, y] = (r, g, b)

    canvas = base.convert("RGBA")

    # 2) 화려한 오로라·역광 발광층 (우상단 햇살/성운 + 중앙 아우라)
    glow = Image.new("RGBA", (W, H), (0, 0, 0, 0))
    gdraw = ImageDraw.Draw(glow)

    strength = 1.25 if intense_glow else 0.92
    # 우상단 햇살/역광 오라
    gdraw.ellipse(
        (int(W * 0.22), int(-H * 0.14), int(W * 1.22), int(H * 0.56)),
        fill=(*theme["glow_b"], int(105 * strength)),
    )
    # 중앙 빛망울 오라
    gdraw.ellipse(
        (int(W * 0.06), int(H * 0.18), int(W * 0.94), int(H * 0.80)),
        fill=(*theme["glow_a"], int(90 * strength)),
    )
    # 대각선 빛줄기(God rays)
    for i in range(4):
        rx = int(W * (0.15 + i * 0.24))
        gdraw.polygon(
            [(rx + 180, -40), (rx + 290, -40), (rx - 140, H + 40), (rx - 220, H + 40)],
            fill=(*theme["glow_b"], int((28 if not intense_glow else 40))),
        )

    if gold_boost:
        gdraw.ellipse(
            (int(W * 0.16), int(H * 0.26), int(W * 0.84), int(H * 0.74)),
            fill=(255, 224, 130, 75),
        )

    glow = glow.filter(ImageFilter.GaussianBlur(radius=64))
    canvas = Image.alpha_composite(canvas, glow)

    # 3) 은은한 마법진/기하 성좌 워터마크
    ring_layer = Image.new("RGBA", (W, H), (0, 0, 0, 0))
    rdraw = ImageDraw.Draw(ring_layer)
    cx, cy = W // 2, H // 2
    ring_col = (*theme["border"], 46 if not intense_glow else 72)
    rdraw.ellipse((cx - 240, cy - 240, cx + 240, cy + 240), outline=ring_col, width=2)
    rdraw.ellipse((cx - 196, cy - 196, cx + 196, cy + 196), outline=(*theme["glow_b"], 34), width=2)
    # 마름모 성좌 가이드
    rdraw.polygon(
        [(cx, cy - 265), (cx + 215, cy), (cx, cy + 265), (cx - 215, cy)],
        outline=(*theme["glow_a"], 38),
        width=2,
    )
    canvas = Image.alpha_composite(canvas, ring_layer)

    # 4) 영롱한 빛망울(보케) & 반짝임 입자
    bokeh_soft = Image.new("RGBA", (W, H), (0, 0, 0, 0))
    bs_draw = ImageDraw.Draw(bokeh_soft)
    for _ in range(18):
        bx = rng.randint(40, W - 40)
        by = rng.randint(60, H - 60)
        br = rng.randint(14, 48)
        col = rng.choice(theme["bokeh_colors"])
        ba = rng.randint(36, 92)
        bs_draw.ellipse((bx - br, by - br, bx + br, by + br), fill=(*col, ba))
    bokeh_soft = bokeh_soft.filter(ImageFilter.GaussianBlur(radius=14))
    canvas = Image.alpha_composite(canvas, bokeh_soft)

    # 선명한 4각 별빛 반짝임
    spark = Image.new("RGBA", (W, H), (0, 0, 0, 0))
    sp_draw = ImageDraw.Draw(spark)
    for _ in range(26):
        sx = rng.randint(44, W - 44)
        sy = rng.randint(64, H - 64)
        sr = rng.randint(4, 13)
        col = rng.choice(theme["bokeh_colors"])
        sp_draw.polygon(
            [
                (sx, sy - sr),
                (sx + max(1, sr // 4), sy - max(1, sr // 4)),
                (sx + sr, sy),
                (sx + max(1, sr // 4), sy + max(1, sr // 4)),
                (sx, sy + sr),
                (sx - max(1, sr // 4), sy + max(1, sr // 4)),
                (sx - sr, sy),
                (sx - max(1, sr // 4), sy - max(1, sr // 4)),
            ],
            fill=(*col, rng.randint(140, 235)),
        )
    canvas = Image.alpha_composite(canvas, spark)

    return canvas


def draw_modern_tcg_frame(
    canvas: Image.Image,
    suit: str | None,
    is_point_card: bool = False,
) -> Image.Image:
    """모던 TCG 스타일의 세련된 발광 베벨 프레임 (좌상·우하 코너 인덱스와 깔끔히 조화)."""
    rgba = canvas.convert("RGBA")
    layer = Image.new("RGBA", (W, H), (0, 0, 0, 0))
    draw = ImageDraw.Draw(layer)

    border_col = MODERN_THEMES[suit]["border"] if suit else (255, 222, 138)
    m = 18

    # 외곽 발광 선
    draw.rounded_rectangle(
        (m, m, W - m, H - m),
        radius=24,
        outline=(*border_col, 175 if not is_point_card else 225),
        width=3 if not is_point_card else 4,
    )
    draw.rounded_rectangle(
        (m + 8, m + 8, W - m - 8, H - m - 8),
        radius=18,
        outline=(255, 255, 255, 58),
        width=2,
    )

    # 우상단 & 좌하단 크리스탈 다이아몬드 포인트
    for px, py in ((W - 36, 36), (36, H - 36)):
        draw.polygon(
            [(px, py - 10), (px + 7, py), (px, py + 10), (px - 7, py)],
            fill=(*border_col, 215),
        )

    return Image.alpha_composite(rgba, layer).convert("RGB")


def paste_emblem_rgba(
    canvas: Image.Image,
    emblem: Image.Image,
    cx: int,
    cy: int,
    size: int,
    rotate_deg: float = 0.0,
) -> None:
    art = emblem.resize((size, size), Image.Resampling.LANCZOS)
    if rotate_deg:
        art = art.rotate(rotate_deg, resample=Image.Resampling.BICUBIC)
    x0 = int(cx - art.width / 2)
    y0 = int(cy - art.height / 2)
    canvas.alpha_composite(art, (x0, y0))


def build_modern_number_card(suit: str, rank: int, emblem: Image.Image) -> Image.Image:
    is_point = rank in (5, 10)
    canvas = create_modern_backdrop(
        suit,
        seed=hash((suit, rank)) & 0xFFFF,
        intense_glow=is_point,
        gold_boost=is_point,
    )

    pip_size, coords = PIP_LAYOUTS[rank]
    if suit == "sword":
        pip_size = int(pip_size * 1.15)
    theme = MODERN_THEMES[suit]

    for nx, ny in coords:
        px = int(nx * W)
        py = int(ny * H)
        rot = 180.0 if (theme["invert_lower"] and ny > 0.52) else 0.0
        size = int(pip_size * 1.14) if (rank == 5 and nx == 0.50 and ny == 0.50) else pip_size
        paste_emblem_rgba(canvas, emblem, px, py, size, rotate_deg=rot)

    return draw_modern_tcg_frame(canvas, suit, is_point_card=is_point)


def build_modern_ace_card(suit: str, emblem: Image.Image) -> Image.Image:
    canvas = create_modern_backdrop(
        suit,
        seed=hash((suit, 14)) & 0xFFFF,
        intense_glow=True,
        gold_boost=True,
    )
    # 거대한 발광 크리스탈 엠블럼 + 중앙 빛무리
    glow_ring = Image.new("RGBA", (W, H), (0, 0, 0, 0))
    gdraw = ImageDraw.Draw(glow_ring)
    cx, cy = W // 2, H // 2
    col = MODERN_THEMES[suit]["glow_a"]
    gdraw.ellipse((cx - 260, cy - 260, cx + 260, cy + 260), fill=(*col, 105))
    glow_ring = glow_ring.filter(ImageFilter.GaussianBlur(radius=60))
    canvas = Image.alpha_composite(canvas, glow_ring)

    size = 540 if suit != "sword" else 570
    paste_emblem_rgba(canvas, emblem, cx, cy, size)
    return draw_modern_tcg_frame(canvas, suit, is_point_card=True)


def build_modern_court_card(
    suit: str,
    rank: int,
    char_rgba: Image.Image,
    emblem: Image.Image,
) -> Image.Image:
    """
    12명 개별 캐릭터를 화려한 모던 판타지 풀컬러 배경·역광 오라·전경 보케로 재연출합니다.
    """
    theme = MODERN_THEMES[suit]
    canvas = create_modern_backdrop(
        suit,
        seed=hash((suit, rank, 99)) & 0xFFFF,
        intense_glow=True,
        gold_boost=(rank == 13),
    )

    # 1) 캐릭터 실루엣 바로 뒤 빛나는 역광(Rim Glow) 후광
    alpha_ch = char_rgba.getchannel("A")
    rim_color_img = Image.new("RGBA", (W, H), (*theme["glow_a"], 255))
    rim_mask = alpha_ch.filter(ImageFilter.MaxFilter(9)).filter(ImageFilter.GaussianBlur(radius=22))
    rim_layer = Image.new("RGBA", (W, H), (0, 0, 0, 0))
    rim_layer.paste(rim_color_img, (0, 0), rim_mask)
    canvas = Image.alpha_composite(canvas, rim_layer)

    # 2) 캐릭터 본체 합성 (약간 확대해 TCG 스플래시 아트 느낌 극대화)
    scaled_w, scaled_h = int(W * 1.03), int(H * 1.03)
    char_scaled = char_rgba.resize((scaled_w, scaled_h), Image.Resampling.LANCZOS)
    canvas.alpha_composite(char_scaled, ((W - scaled_w) // 2, int((H - scaled_h) * 0.42)))

    # 3) 하단 부드러운 시네마틱 비네팅 + 전경 반짝이는 보케 입자
    fg = Image.new("RGBA", (W, H), (0, 0, 0, 0))
    fdraw = ImageDraw.Draw(fg)
    rng = random.Random(hash((suit, rank, 777)) & 0xFFFF)
    for _ in range(10):
        bx = rng.choice([rng.randint(30, 170), rng.randint(W - 170, W - 30)])
        by = rng.randint(140, H - 100)
        br = rng.randint(10, 26)
        col = rng.choice(theme["bokeh_colors"])
        fdraw.ellipse((bx - br, by - br, bx + br, by + br), fill=(*col, rng.randint(65, 130)))
    fg = fg.filter(ImageFilter.GaussianBlur(radius=7))
    canvas = Image.alpha_composite(canvas, fg)

    # 4) 우상단 크리스탈 문양 크레스트
    crest_size = 112 if suit != "sword" else 124
    paste_emblem_rgba(canvas, emblem, W - 86, 92, crest_size)

    return draw_modern_tcg_frame(canvas, suit, is_point_card=(rank == 13))


# 이미 풀블리드 모던 판타지 배경이 포함된 네이티브 원화 키 집합 (추가 신규 생성 시 여기에 키만 추가!)
NATIVE_FULLBLEED_COURTS = {"pagoda_12"}


def build_modern_native_court_card(
    suit: str,
    rank: int,
    raw_art: Image.Image,
    emblem: Image.Image,
) -> Image.Image:
    """풀블리드 모던 애니풍 네이티브 원화에 우상단 크리스탈 문양과 발광 TCG 프레임을 입힙니다."""
    rgb = raw_art.convert("RGB").resize((W, H), Image.Resampling.LANCZOS)
    rgb = ImageEnhance.Color(rgb).enhance(1.06)
    canvas = rgb.convert("RGBA")
    crest_size = 112 if suit != "sword" else 124
    paste_emblem_rgba(canvas, emblem, W - 86, 92, crest_size)
    return draw_modern_tcg_frame(canvas, suit, is_point_card=(rank == 13))


def build_modern_special_card(kind: str, raw_art: Image.Image) -> Image.Image:
    rgb = raw_art.convert("RGB").resize((W, H), Image.Resampling.LANCZOS)
    rgb = ImageEnhance.Color(rgb).enhance(1.08)
    return draw_modern_tcg_frame(rgb, None, is_point_card=(kind in ("dragon", "phoenix")))


def save_webp(img: Image.Image, out_path: Path, quality: int = 82) -> float:
    resized = img.resize((OUT_W, OUT_H), Image.Resampling.LANCZOS)
    resized = ImageEnhance.Sharpness(resized).enhance(1.06)
    resized.save(out_path, format="WEBP", quality=quality, method=6)
    return out_path.stat().st_size / 1024.0


def main() -> None:
    OUT_DIR.mkdir(parents=True, exist_ok=True)
    PREVIEW_PATH.parent.mkdir(parents=True, exist_ok=True)

    emblems = {
        suit: prepare_dark_emblem_rgba(Image.open(SOURCES[f"emblem_{suit}"]))
        for suit in ("jade", "sword", "pagoda", "star")
    }

    total_kb = 0.0
    generated: Dict[str, Image.Image] = {}

    for suit in ("jade", "sword", "pagoda", "star"):
        emblem = emblems[suit]

        # 2~10 숫자 카드 (36장)
        for rank in range(2, 11):
            img = build_modern_number_card(suit, rank, emblem)
            key = f"{suit}-{rank}"
            total_kb += save_webp(img, OUT_DIR / f"{key}.webp", quality=80)
            generated[key] = img

        # J, Q, K (12장): 네이티브 풀블리드 원화는 그대로, 나머지는 보케·역광 리라이팅 합성
        for rank in (11, 12, 13):
            src_key = f"{suit}_{rank}"
            raw_img = Image.open(SOURCES[src_key])
            if src_key in NATIVE_FULLBLEED_COURTS:
                img = build_modern_native_court_card(suit, rank, raw_img, emblem)
            else:
                char_rgba = extract_character_rgba(raw_img)
                img = build_modern_court_card(suit, rank, char_rgba, emblem)
            key = f"{suit}-{rank}"
            total_kb += save_webp(img, OUT_DIR / f"{key}.webp", quality=82)
            generated[key] = img

        # A (4장)
        a_img = build_modern_ace_card(suit, emblem)
        total_kb += save_webp(a_img, OUT_DIR / f"{suit}-14.webp", quality=82)
        generated[f"{suit}-14"] = a_img

    # 특수 카드 4장
    for kind in ("dragon", "phoenix", "mahjong", "dog"):
        sp_img = build_modern_special_card(kind, Image.open(SOURCES[kind]))
        total_kb += save_webp(sp_img, OUT_DIR / f"{kind}.webp", quality=84)
        generated[kind] = sp_img

    # 카드 뒷면
    back_img = Image.open(SOURCES["card_back"]).convert("RGB")
    total_kb += save_webp(back_img, OUT_DIR / "card-back.webp", quality=84)
    generated["card-back"] = back_img

    # 시각 검수용 모던 덱 컨택트 시트
    cols, rows = 7, 5
    tw, th, gap = 180, 270, 12
    sheet = Image.new("RGB", (cols * (tw + gap) + gap, rows * (th + gap) + gap), (10, 14, 22))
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
    print(f"모던 판타지 전체 {len(generated)}장 WebP 생성 완료! 총 용량: {total_kb:.1f} KB ({total_kb/1024:.2f} MB)")
    print(f"시각 검수 시트: {PREVIEW_PATH}")


if __name__ == "__main__":
    main()
