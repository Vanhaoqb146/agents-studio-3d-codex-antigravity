from pathlib import Path
from PIL import Image, ImageDraw

ROOT = Path(__file__).resolve().parent.parent
WEB_PUBLIC = ROOT / "apps" / "web" / "public"
ASSETS_DIR = ROOT / "assets"
WEB_PUBLIC.mkdir(parents=True, exist_ok=True)
ASSETS_DIR.mkdir(parents=True, exist_ok=True)


def lerp_color(c1, c2, t: float):
    return tuple(int(c1[i] + (c2[i] - c1[i]) * t) for i in range(len(c1)))


def draw_studio_icon(size: int = 1024) -> Image.Image:
    s = size
    img = Image.new("RGBA", (s, s), (0, 0, 0, 0))

    # 1. Rounded squircle gradient backdrop
    pad = int(s * 0.047)
    rad = int(s * 0.22)
    mask = Image.new("L", (s, s), 0)
    ImageDraw.Draw(mask).rounded_rectangle([pad, pad, s - pad, s - pad], radius=rad, fill=255)

    grad = Image.new("RGBA", (s, s), (0, 0, 0, 0))
    g_draw = ImageDraw.Draw(grad)
    c_tl = (15, 23, 42, 255)    # #0f172a
    c_mid = (23, 37, 84, 255)   # #172554
    c_br = (6, 78, 59, 255)     # #064e3b
    for y in range(pad, s - pad):
        t = (y - pad) / max(1, (s - 2 * pad))
        col = (
            lerp_color(c_tl, c_mid, t / 0.55)
            if t < 0.55
            else lerp_color(c_mid, c_br, (t - 0.55) / 0.45)
        )
        g_draw.line([(pad, y), (s - pad, y)], fill=col)

    img.paste(grad, (0, 0), mask)

    # 2. Translucent architectural ring & frame via explicit overlay composite
    overlay = Image.new("RGBA", (s, s), (0, 0, 0, 0))
    o_draw = ImageDraw.Draw(overlay)
    inset = int(s * 0.059)
    o_draw.rounded_rectangle(
        [inset, inset, s - inset, s - inset],
        radius=int(s * 0.205),
        outline=(56, 189, 248, 85),
        width=max(2, int(s * 0.007)),
    )

    cx, cy = s // 2, s // 2
    ring_r = int(s * 0.305)
    o_draw.ellipse(
        [cx - ring_r, cy - ring_r, cx + ring_r, cy + ring_r],
        outline=(148, 163, 184, 58),
        width=max(2, int(s * 0.006)),
    )

    # Conduit lines connecting 3 desks cleanly
    p_left_node = (int(s * 0.258), int(s * 0.312))
    p_right_node = (int(s * 0.742), int(s * 0.312))
    p_bot_node = (cx, int(s * 0.785))
    c_joint = (cx, int(s * 0.460))
    lw = max(3, int(s * 0.015))
    o_draw.line([p_left_node, c_joint], fill=(56, 189, 248, 195), width=lw)
    o_draw.line([p_right_node, c_joint], fill=(52, 211, 153, 195), width=lw)
    o_draw.line([c_joint, p_bot_node], fill=(251, 191, 36, 195), width=lw)

    img = Image.alpha_composite(img, overlay)
    draw = ImageDraw.Draw(img, "RGBA")

    # 3. Central Isometric 3D Cube (Command Core)
    top_pt = (cx, int(s * 0.281))
    right_pt = (int(s * 0.688), int(s * 0.391))
    center_pt = (cx, cy)
    left_pt = (int(s * 0.312), int(s * 0.391))
    bot_left_pt = (int(s * 0.312), int(s * 0.609))
    bot_pt = (cx, int(s * 0.719))
    bot_right_pt = (int(s * 0.688), int(s * 0.609))

    draw.polygon([top_pt, right_pt, center_pt, left_pt], fill=(14, 165, 233, 255))
    draw.polygon([left_pt, center_pt, bot_pt, bot_left_pt], fill=(3, 105, 161, 255))
    draw.polygon([right_pt, center_pt, bot_pt, bot_right_pt], fill=(5, 150, 105, 255))

    edge_w = max(2, int(s * 0.010))
    draw.line([left_pt, center_pt, right_pt], fill=(224, 242, 254, 230), width=edge_w)
    draw.line([center_pt, bot_pt], fill=(236, 253, 245, 220), width=edge_w)

    # 4. Central medallion
    cr = int(s * 0.059)
    draw.ellipse(
        [cx - cr, cy - cr, cx + cr, cy + cr],
        fill=(15, 23, 42, 255),
        outline=(248, 250, 252, 255),
        width=max(2, int(s * 0.010)),
    )
    ir = int(s * 0.022)
    draw.ellipse([cx - ir, cy - ir, cx + ir, cy + ir], fill=(56, 189, 248, 255))

    # 5. 3 Active Specialist Desk Nodes
    node_specs = [
        (p_left_node, (56, 189, 248, 255)),   # #1 Antigravity Sky
        (p_right_node, (52, 211, 153, 255)), # #2 Codex Logic Emerald
        (p_bot_node, (251, 191, 36, 255)),   # #3 Codex QA Amber
    ]
    nr = int(s * 0.047)
    nir = int(s * 0.018)
    nw = max(2, int(s * 0.012))
    for (nx, ny), accent in node_specs:
        draw.ellipse(
            [nx - nr, ny - nr, nx + nr, ny + nr],
            fill=(15, 23, 42, 255),
            outline=accent,
            width=nw,
        )
        draw.ellipse([nx - nir, ny - nir, nx + nir, ny + nir], fill=accent)

    return img


def main():
    master = draw_studio_icon(1024)
    p512 = master.resize((512, 512), Image.Resampling.LANCZOS)
    p192 = master.resize((192, 192), Image.Resampling.LANCZOS)

    p512.save(WEB_PUBLIC / "logo-512.png", format="PNG")
    p192.save(WEB_PUBLIC / "logo-192.png", format="PNG")

    ico_sizes = [(256, 256), (128, 128), (64, 64), (48, 48), (32, 32), (16, 16)]
    master.save(WEB_PUBLIC / "favicon.ico", format="ICO", sizes=ico_sizes)
    master.save(ASSETS_DIR / "agent-studio.ico", format="ICO", sizes=ico_sizes)
    print("Regenerated clean brand icons:", WEB_PUBLIC / "logo-512.png", ASSETS_DIR / "agent-studio.ico")


if __name__ == "__main__":
    main()
