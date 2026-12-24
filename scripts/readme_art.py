#!/usr/bin/env python3
"""Dibuja las imágenes del README (banner, módulos y flujo de una venta) en SVG,
con las mismas piezas de la app: paleta Índigo profundo de src/theme.ts, Archivo
ancha para titulares, Figtree para el texto, botones píldora, tarjetas con borde,
íconos de Material y el medidor de carga segmentado (ChargeMeter).

La app solo tiene tema oscuro, así que las imágenes también.

El texto se convierte en trazos con las tipografías de la app, así las imágenes
se ven igual en cualquier equipo y GitHub no necesita fuentes web.

    npm install                    # trae las tipografías y @mui/icons-material
    python3 scripts/readme_art.py  # escribe docs/assets/*.svg

Requiere fontTools, brotli y uharfbuzz (pip install fonttools brotli uharfbuzz).
"""

import json
import re
from io import BytesIO
from pathlib import Path

import uharfbuzz as hb
from fontTools.pens.svgPathPen import SVGPathPen
from fontTools.pens.transformPen import TransformPen
from fontTools.ttLib import TTFont
from fontTools.varLib.instancer import instantiateVariableFont

ROOT = Path(__file__).resolve().parent.parent
OUT = ROOT / "docs" / "assets"
MODULES = ROOT / "node_modules"
VERSION = json.loads((ROOT / "package.json").read_text(encoding="utf-8"))["version"]


def need(path):
    if not path.exists():
        raise SystemExit(f"No se encuentra {path.relative_to(ROOT)}. Ejecuta npm install primero.")
    return path


# --- Texto como trazos, con kerning (HarfBuzz) ----------------------------------

class Face:
    def __init__(self, path, **axes):
        font = instantiateVariableFont(TTFont(need(path)), axes)
        font.flavor = None
        buf = BytesIO()
        font.save(buf)
        data = buf.getvalue()
        self.tt = TTFont(BytesIO(data))
        self.glyphs = self.tt.getGlyphSet()
        self.order = self.tt.getGlyphOrder()
        self.hb = hb.Font(hb.Face(data))
        self.upm = self.tt["head"].unitsPerEm

    def shape(self, s):
        buf = hb.Buffer()
        buf.add_str(s)
        buf.guess_segment_properties()
        hb.shape(self.hb, buf, {"kern": True, "liga": True})
        return list(zip(buf.glyph_infos, buf.glyph_positions))

    def width(self, s, size, tracking=0.0):
        run = self.shape(s)
        return sum(p.x_advance for _, p in run) * size / self.upm + tracking * max(0, len(run) - 1)

    def path(self, s, x, y, size, anchor="start", tracking=0.0):
        w = self.width(s, size, tracking)
        x -= {"start": 0, "middle": w / 2, "end": w}[anchor]
        scale = size / self.upm
        pen = SVGPathPen(self.glyphs, ntos=lambda v: f"{v:.1f}".rstrip("0").rstrip("."))
        cursor = x
        for info, pos in self.shape(s):
            gx = cursor + pos.x_offset * scale
            gy = y - pos.y_offset * scale
            self.glyphs[self.order[info.codepoint]].draw(TransformPen(pen, (scale, 0, 0, -scale, gx, gy)))
            cursor += pos.x_advance * scale + tracking
        return pen.getCommands()


ARCHIVO = MODULES / "@fontsource-variable" / "archivo" / "files" / "archivo-latin-wdth-normal.woff2"
FIGTREE = MODULES / "@fontsource-variable" / "figtree" / "files" / "figtree-latin-wght-normal.woff2"
WIDE = Face(ARCHIVO, wght=800, wdth=115)     # `wide` del tema: h1 a h4, cifras, wordmark
HEAD = Face(ARCHIVO, wght=700, wdth=108)     # h5: títulos de tarjeta
BODY = Face(FIGTREE, wght=400)
SEMI = Face(FIGTREE, wght=600)
BOLD = Face(FIGTREE, wght=700)               # botones y navegación


def text(s, x, y, size, fill, face=BODY, anchor="start", tracking=0.0):
    return f'<path d="{face.path(s, x, y, size, anchor, tracking)}" fill="{fill}"/>'


def wrap(s, face, size, width):
    lines, line = [], ""
    for word in s.split():
        trial = f"{line} {word}".strip()
        if face.width(trial, size) <= width:
            line = trial
        else:
            lines.append(line)
            line = word
    return lines + [line]


# --- Tema (src/theme.ts) ----------------------------------------------------------

NIGHT = "#121029"      # fondo de la app
INK = "#1E1B4B"        # tinta: panel del login, tooltips
PAPER = "#1A1838"      # tarjetas
RAISED = "#232047"     # campos, cajas de ícono, grupos de botones
LINE = "#322E5C"       # bordes y divisores
TEXT = "#F4F4FB"
MUTED = "#A9A7C9"
SOFT = "#A5B4FC"       # primario claro
PRIMARY = "#4F46E5"
CHARGE = "#F59E0B"     # la chispa: logo, navegación activa, avisos


# --- Íconos de Material (los mismos de src/components/layout/nav.tsx) -------------

def mui(name):
    src = need(MODULES / "@mui" / "icons-material" / f"{name}.js").read_text(encoding="utf-8")
    return re.findall(r'd: "([^"]+)"', src)


def icon(name, x, y, size, fill):
    paths = "".join(f'<path d="{d}"/>' for d in mui(name))
    return f'<g transform="translate({x:.1f} {y:.1f}) scale({size / 24})" fill="{fill}">{paths}</g>'


# --- Piezas de la app ---------------------------------------------------------------

def logo(x, y, size, line="#FFFFFF"):
    """Logo.tsx: celda sin borne, bloque de carga índigo claro y chispa ámbar (viewBox 32)."""
    return (f'<g transform="translate({x} {y}) scale({size / 32})">'
            f'<rect x="4" y="7.5" width="24" height="17" rx="4.5" fill="none" stroke="{line}" stroke-width="2.6"/>'
            f'<rect x="7.9" y="11.2" width="10.6" height="9.6" rx="1.4" fill="{SOFT}"/>'
            f'<rect x="20" y="11.2" width="4.1" height="9.6" rx="1.2" fill="{CHARGE}"/></g>')


def lockup(x, y, size):
    """Logo + wordmark, como en la barra superior: celda de `size` y texto a 0.7."""
    ws = size * 0.7
    return logo(x, y, size) + text("battiolab", x + size + 8, y + size * 0.5 + ws * 0.36, ws, "#FFFFFF",
                                   face=WIDE, tracking=-0.02 * ws)


def charge_meter(x, y, width, height, filled, color, segments=10):
    """ChargeMeter.tsx: segmentos con 2 px de separación, borde al 35 % y borne a la derecha."""
    out = [f'<rect x="{x}" y="{y}" width="{width}" height="{height}" rx="4" fill="none" '
           f'stroke="{TEXT}" stroke-opacity="0.35" stroke-width="1.5"/>',
           f'<rect x="{x + width + 1}" y="{y + height * 0.275}" width="3" height="{height * 0.45}" rx="1" '
           f'fill="{TEXT}" fill-opacity="0.35"/>']
    inner = width - 4
    seg = (inner - 2 * (segments - 1)) / segments
    for i in range(segments):
        fill = f'fill="{color}"' if i < filled else f'fill="{TEXT}" fill-opacity="0.08"'
        out.append(f'<rect x="{x + 2 + i * (seg + 2):.2f}" y="{y + 2}" width="{seg:.2f}" height="{height - 4}" rx="1.5" {fill}/>')
    return "".join(out)


def pill_button(label, fill, fg, icon_name=None, height=48, size=16):
    """Botón píldora de MUI con ícono inicial opcional, en el origen. Devuelve (svg, ancho)."""
    tw = BOLD.width(label, size)
    pad = 24
    iw = 22 if icon_name else 0
    w = pad * 2 + tw + (iw + 8 if icon_name else 0)
    out = [f'<rect width="{w:.1f}" height="{height}" rx="{height / 2}" fill="{fill}"/>']
    tx = pad
    if icon_name:
        out.append(icon(icon_name, tx, (height - iw) / 2, iw, fg))
        tx += iw + 8
    out.append(text(label, tx, height / 2 + size * 0.36, size, fg, face=BOLD))
    return "".join(out), w


def card(x, y, w, h):
    return f'<rect x="{x + 0.5:.1f}" y="{y + 0.5:.1f}" width="{w - 1:.1f}" height="{h - 1:.1f}" rx="24" fill="{PAPER}" stroke="{LINE}"/>'


def icon_box(x, y, name, size=52, colour=SOFT):
    return (f'<rect x="{x:.1f}" y="{y:.1f}" width="{size}" height="{size}" rx="{size * 0.27:.1f}" fill="{RAISED}"/>'
            + icon(name, x + size * 0.25, y + size * 0.25, size * 0.5, colour))


def svg(width, height, label, body, panel=True):
    bg = f'<rect width="{width}" height="{height}" rx="28" fill="{NIGHT}"/>' if panel else ""
    return (f'<svg xmlns="http://www.w3.org/2000/svg" width="{width}" height="{height}" viewBox="0 0 {width} {height}" '
            f'role="img" aria-label="{label}"><title>{label}</title>{bg}{"".join(body)}</svg>')


# --- Banner: el panel del inicio de sesión ------------------------------------------

HEADLINE = ["Carga completa para", "el taller y la tienda."]
SUBTITLE = "Ventas con factura, inventario de vehículos y repuestos, clientes y equipo."


def banner_svg():
    width, height = 1500, 540
    body = [f'<rect width="{width}" height="{height}" rx="28" fill="{INK}"/>', lockup(68, 52, 44)]
    size = 72
    for i, line in enumerate(HEADLINE):
        assert WIDE.width(line, size) < 880, line
        body.append(text(line, 72, 236 + i * size * 1.08, size, "#FFFFFF", face=WIDE, tracking=-0.01 * size))
    body.append(text(SUBTITLE, 74, 378, 22, "#C7C5E0"))
    body.append(text(f"Battiolab ERP {VERSION}", 74, height - 52, 15, SOFT))

    # La celda grande del login, con el bloque cargando.
    cx, cy, cw, ch = 1010, 196, 420, 150
    stroke, pad = 9, 14
    ix, iy = cx + stroke / 2 + pad, cy + stroke / 2 + pad
    iw, ih = cw - stroke - 2 * pad, ch - stroke - 2 * pad
    spark = iw * 0.24
    block = iw - spark - pad
    body.append(f'<rect x="{cx}" y="{cy}" width="{cw}" height="{ch}" rx="34" fill="none" stroke="#FFFFFF" stroke-width="{stroke}"/>')
    body.append(f'<rect x="{ix}" y="{iy}" width="{block:.1f}" height="{ih}" rx="10" fill="{SOFT}">'
                f'<animate attributeName="width" values="{block * 0.12:.1f};{block:.1f};{block:.1f}" keyTimes="0;0.7;1" '
                'dur="3.2s" calcMode="spline" keySplines="0.4 0 0.2 1;0 0 1 1" repeatCount="indefinite"/></rect>')
    body.append(f'<rect x="{ix + block + pad:.1f}" y="{iy}" width="{spark:.1f}" height="{ih}" rx="10" fill="{CHARGE}"/>')
    label = f"battiolab — {HEADLINE[0]} {HEADLINE[1]} {SUBTITLE}"
    return svg(width, height, label, body, panel=False)


# --- Módulos: la barra de navegación y una tarjeta por módulo ------------------------

NAV = [  # (ícono, etiqueta, tiene submenú, aviso)
    ("SpaceDashboardOutlined", "Inicio", False, False),
    ("PointOfSaleOutlined", "Ventas", True, True),
    ("Inventory2Outlined", "Inventario", True, True),
    ("PeopleAltOutlined", "Clientes", True, False),
    ("BadgeOutlined", "Empleados", True, False),
    ("ApartmentOutlined", "Empresa", False, False),
]

MODULE_CARDS = [  # (ícono, título, descripción, páginas; "*" marca las que muestran aviso)
    ("SpaceDashboardOutlined", "Inicio",
     "Ingresos del mes, ventas del día, cartera pendiente y los productos más vendidos.", None),
    ("PointOfSaleOutlined", "Ventas",
     "Numeración por resolución, de contado o a crédito, con cartera por antigüedad.",
     ["Facturas", "Nueva venta", "Por cobrar*", "Reportes", "Configuración"]),
    ("Inventory2Outlined", "Inventario",
     "Existencias, lotes recibidos con costo, proveedor y garantía, y alertas de stock.",
     ["Existencias", "Alertas*", "Catálogo", "Lotes", "Escaneo"]),
    ("PeopleAltOutlined", "Clientes",
     "Personas naturales y jurídicas, segmentos e historial de compras.",
     ["Lista de clientes", "Grupos", "Historial", "Reportes"]),
    ("BadgeOutlined", "Empleados",
     "Departamentos, cargos y áreas, reportes de nómina, antigüedad y retiros.",
     ["Lista de empleados", "Departamentos", "Reportes", "Configuración"]),
    ("ApartmentOutlined", "Empresa",
     "Datos del emisor, resolución DIAN, cuentas de usuario y respaldos.",
     ["Datos y facturación", "Usuarios", "Respaldo"]),
]


def nav_bar(width, y):
    """La barra superior de AppShell: logo, navegación en píldora y Nueva venta."""
    size, ih, gap = 16, 44, 4
    items = []
    for name, label, menu, badge in NAV:
        w = 16 + 20 + 8 + BOLD.width(label, size) + (4 + 18 if menu else 0) + 16
        items.append((name, label, menu, badge, w))
    nav_w = sum(i[4] for i in items) + gap * (len(items) - 1) + 12
    button, bw = pill_button("Nueva venta", PRIMARY, "#FFFFFF", "Add", height=52)
    out = [lockup(40, y + 6, 40)]
    nx = (width - nav_w) / 2
    out.append(f'<rect x="{nx:.1f}" y="{y}" width="{nav_w:.1f}" height="{ih + 12}" rx="{(ih + 12) / 2}" fill="{PAPER}" stroke="{LINE}"/>')
    x = nx + 6
    for i, (name, label, menu, badge, w) in enumerate(items):
        active = i == 0
        fg = INK if active else TEXT
        if active:
            out.append(f'<rect x="{x:.1f}" y="{y + 6}" width="{w:.1f}" height="{ih}" rx="{ih / 2}" fill="{CHARGE}"/>')
        out.append(icon(name, x + 16, y + 6 + (ih - 20) / 2, 20, fg))
        lx = x + 16 + 20 + 8
        out.append(text(label, lx, y + 6 + ih / 2 + 5.8, size, fg, face=BOLD))
        lw = BOLD.width(label, size)
        if menu:
            out.append(icon("KeyboardArrowDown", lx + lw + 4, y + 6 + (ih - 18) / 2 + 1, 18, fg))
        if badge:   # el punto ámbar de "hay algo pendiente"
            out.append(f'<circle cx="{lx + lw + 22:.1f}" cy="{y + 13}" r="4" fill="{CHARGE}"/>')
        x += w + gap
    out.append(f'<g transform="translate({width - 40 - bw:.1f} {y + 2})">{button}</g>')
    assert nx > 40 + 40 + 8 + WIDE.width("battiolab", 28) + 24, "La navegación no cabe"
    assert nx + nav_w < width - 40 - bw - 24, "La navegación no cabe"
    return "".join(out)


def chips(x, y, pages, max_w):
    """Las páginas de cada módulo como píldoras; el punto ámbar es el aviso del menú."""
    out, cx, cy, h, size = [], x, y, 34, 14
    for page in pages:
        badge = page.endswith("*")
        label = page.rstrip("*")
        w = 28 + SEMI.width(label, size) + (14 if badge else 0)
        if cx + w > x + max_w:
            cx, cy = x, cy + h + 8
        out.append(f'<rect x="{cx:.1f}" y="{cy}" width="{w:.1f}" height="{h}" rx="{h / 2}" fill="{RAISED}"/>')
        if badge:
            out.append(f'<circle cx="{cx + 18:.1f}" cy="{cy + h / 2}" r="4" fill="{CHARGE}"/>')
        out.append(text(label, cx + 14 + (14 if badge else 0), cy + h / 2 + 5, size, TEXT, face=SEMI))
        cx += w + 8
    return "".join(out), cy + h


def modules_svg():
    width, pad, gap = 1500, 40, 24
    top = 40 + 56 + 40
    cols = 3
    cw = (width - 2 * pad - (cols - 1) * gap) / cols
    inner = cw - 64
    ch = 284
    body = [nav_bar(width, 40)]
    for i, (name, title, desc, pages) in enumerate(MODULE_CARDS):
        x = pad + (i % cols) * (cw + gap)
        y = top + (i // cols) * (ch + gap)
        body.append(card(x, y, cw, ch))
        body.append(icon_box(x + 32, y + 32, name))
        body.append(text(title, x + 32 + 52 + 18, y + 32 + 35, 24, TEXT, face=HEAD))
        for j, line in enumerate(wrap(desc, BODY, 16, inner)):
            body.append(text(line, x + 32, y + 120 + j * 25, 16, MUTED))
        if pages:
            svg_chips, bottom = chips(x + 32, y + 176, pages, inner)
            assert bottom <= y + ch - 24, f"Las páginas de {title} no caben"
            body.append(svg_chips)
        else:   # Inicio: la carga del inventario, con el medidor de la app
            body.append(text("Carga del inventario", x + 32, y + 196, 15, TEXT, face=SEMI))
            body.append(charge_meter(x + 32, y + 212, 220, 26, 7, CHARGE))
    height = top + 2 * ch + gap + pad
    label = "Módulos de battiolab: " + "; ".join(f"{t}: {d}" for _, t, d, _ in MODULE_CARDS)
    return svg(width, int(height), label, body)


# --- Flujo de una venta ----------------------------------------------------------------

STEPS = [  # (título, cuándo, filas: (ícono, título, detalle))
    ("Valida", "antes de guardar", [
        ("Inventory2Outlined", "Existencias", "sin stock, la venta se bloquea"),
        ("ReceiptLongOutlined", "Resolución DIAN", "prefijo, rango y vigencia"),
        ("AccountBalanceWalletOutlined", "Cliente", "obligatorio en ventas a crédito"),
    ]),
    ("Registra", "al guardar", [
        ("Inventory2Outlined", "Descuenta stock", "y lo anota en movimientos"),
        ("ReceiptLongOutlined", "Factura", "consecutivo, IVA, total en letras"),
        ("AccountBalanceWalletOutlined", "Vencimiento", "según los días de crédito"),
    ]),
    ("Después", "si hace falta", [
        ("Inventory2Outlined", "Alertas de stock", "bajo el mínimo, cantidad sugerida"),
        ("ReceiptLongOutlined", "Nota crédito", "anula la factura y repone stock"),
        ("AccountBalanceWalletOutlined", "Pagos", "el saldo baja por antigüedad"),
    ]),
]
AREAS = [("Inventory2Outlined", "Inventario"), ("ReceiptLongOutlined", "Facturación"),
         ("AccountBalanceWalletOutlined", "Cartera")]


def arrow(cx, cy):
    return (f'<circle cx="{cx:.1f}" cy="{cy:.1f}" r="20" fill="{RAISED}" stroke="{LINE}"/>'
            + icon("ChevronRight", cx - 12, cy - 12, 24, TEXT))


def flow_svg():
    width, pad = 1500, 40
    button, bw = pill_button("Nueva venta", PRIMARY, "#FFFFFF", "Add", height=52)
    link = 64
    cw = (width - 2 * pad - bw - 3 * link) / 3
    head_h, row_h = 92, 84
    ch = head_h + 3 * row_h
    top = 40
    mid = top + head_h + 1.5 * row_h
    body = [f'<g transform="translate({pad} {mid - 26:.1f})">{button}</g>']
    x = pad + bw + link
    body.append(arrow(x - link / 2, mid))
    for k, (title, when, rows) in enumerate(STEPS):
        body.append(card(x, top, cw, ch))
        body.append(text(f"{k + 1}", x + 28, top + 56, 26, CHARGE, face=WIDE))
        body.append(text(title, x + 60, top + 56, 26, TEXT, face=WIDE))
        body.append(text(when, x + cw - 28, top + 55, 14, MUTED, anchor="end"))
        for r, (name, row_title, detail) in enumerate(rows):
            ry = top + head_h + r * row_h
            body.append(f'<path d="M{x:.1f} {ry + 0.5}H{x + cw:.1f}" stroke="{LINE}"/>')
            body.append(icon_box(x + 24, ry + 20, name, size=44, colour=MUTED))
            body.append(text(row_title, x + 84, ry + 39, 16, TEXT, face=SEMI))
            assert BODY.width(detail, 14) < cw - 84 - 20, detail
            body.append(text(detail, x + 84, ry + 61, 14, MUTED))
        if k < 2:
            body.append(arrow(x + cw + link / 2, mid))
        x += cw + link

    # Resultado: Inicio y Reportes, con el medidor de carga.
    ry = top + ch + 24
    rh = 96
    body.append(card(pad, ry, width - 2 * pad, rh))
    body.append(icon_box(pad + 24, ry + 22, "SpaceDashboardOutlined"))
    body.append(text("Inicio y reportes", pad + 96, ry + 44, 20, TEXT, face=HEAD))
    body.append(text("Ingresos, IVA generado, cartera y carga del inventario se actualizan con cada venta.",
                     pad + 96, ry + 70, 15, MUTED))
    body.append(charge_meter(width - pad - 32 - 220 - 4, ry + 35, 220, 26, 7, CHARGE))

    # Leyenda de áreas y nota.
    ly = ry + rh + 44
    lx = pad + 4
    for name, label in AREAS:
        body.append(icon(name, lx, ly - 15, 20, MUTED))
        body.append(text(label, lx + 28, ly, 14, MUTED, face=SEMI))
        lx += 28 + SEMI.width(label, 14) + 32
    body.append(text("Las reglas se aplican en el servidor: ninguna pantalla puede saltárselas.",
                     width - pad, ly, 14, MUTED, anchor="end"))
    height = ly + 34
    label = ("Flujo de una venta: al pulsar Nueva venta, el servidor valida existencias, resolución DIAN y cliente; "
             "registra la salida de stock, la factura y el vencimiento; después vienen las alertas de stock, "
             "la nota crédito si se anula y los pagos. Todo llega a Inicio y a los reportes.")
    return svg(width, int(height), label, body)


def main():
    (OUT / "banner.svg").write_text(banner_svg(), encoding="utf-8")
    (OUT / "modulos.svg").write_text(modules_svg(), encoding="utf-8")
    (OUT / "flujo.svg").write_text(flow_svg(), encoding="utf-8")
    print("Escritos banner.svg, modulos.svg y flujo.svg en", OUT.relative_to(ROOT))


if __name__ == "__main__":
    main()
