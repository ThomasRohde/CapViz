"""Make the PowerPoint templates for tests/answer-office.test.mjs. All companies are invented.

    python3 tests/files/templates.py [folder]

It needs python-pptx. Each file has a different difficulty, and `company.potx` has all that a file of a real
company collects in ten years.
"""

import io
import struct
import sys
import zipfile
import zlib
from copy import deepcopy
from pathlib import Path

from lxml import etree
from pptx import Presentation
from pptx.chart.data import CategoryChartData
from pptx.enum.chart import XL_CHART_TYPE
from pptx.util import Emu, Inches

A = "http://schemas.openxmlformats.org/drawingml/2006/main"
P = "http://schemas.openxmlformats.org/presentationml/2006/main"
R = "http://schemas.openxmlformats.org/officeDocument/2006/relationships"
REL = "http://schemas.openxmlformats.org/package/2006/relationships"
CT = "http://schemas.openxmlformats.org/package/2006/content-types"
NS = {"a": A, "p": P, "r": R}
OFFICE = R + "/"
MAIN = "application/vnd.openxmlformats-officedocument.presentationml."
SPACES = f'xmlns:a="{A}" xmlns:r="{R}" xmlns:p="{P}"'
E = lambda inches: int(Emu(Inches(inches)))
XML = '<?xml version="1.0" encoding="UTF-8" standalone="yes"?>\n'


def picture(width, height, color):
    """A PNG with one colour and a white square in it, as a logo."""
    r, g, b = (int(color[i : i + 2], 16) for i in (0, 2, 4))
    rows = b""
    for y in range(height):
        rows += b"\0"
        for x in range(width):
            inside = height // 4 < y < 3 * height // 4 and height // 4 < x < 3 * height // 4
            rows += bytes((255, 255, 255) if inside else (r, g, b))
    part = lambda t, d: struct.pack(">I", len(d)) + t + d + struct.pack(">I", zlib.crc32(t + d))
    head = struct.pack(">IIBBBBB", width, height, 8, 2, 0, 0, 0)
    return b"\x89PNG\r\n\x1a\n" + part(b"IHDR", head) + part(b"IDAT", zlib.compress(rows, 9)) + part(b"IEND", b"")


class File:
    """The parts of a file, to change them by hand."""

    def __init__(self, deck):
        out = io.BytesIO()
        deck.save(out)
        with zipfile.ZipFile(out) as z:
            # The small picture of the first slide is of no use here.
            self.parts = {n: z.read(n) for n in z.namelist() if "thumbnail" not in n and "printerSettings" not in n}
        for source in ("", "ppt/presentation.xml"):
            root = self.rels(source)
            for r in list(root):
                if "thumbnail" in r.get("Target") or "printerSettings" in r.get("Target"):
                    root.remove(r)
            folder, _, leaf = source.rpartition("/")
            self.put(f"{folder}/_rels/{leaf}.rels" if source else "_rels/.rels", root)

    def xml(self, name):
        return etree.fromstring(self.parts[name])

    def put(self, name, node, kind=None):
        if not isinstance(node, (str, bytes)):
            node = etree.tostring(node, xml_declaration=True, encoding="UTF-8", standalone=True)
        self.parts[name] = node.encode() if isinstance(node, str) else node
        if kind:
            types = self.xml("[Content_Types].xml")
            for old in types.findall(f"{{{CT}}}Override"):
                if old.get("PartName") == "/" + name:
                    types.remove(old)
            etree.SubElement(types, f"{{{CT}}}Override", PartName="/" + name, ContentType=kind)
            self.put("[Content_Types].xml", types)

    def ending(self, ending, kind):
        types = self.xml("[Content_Types].xml")
        if any(d.get("Extension", "").lower() == ending.lower() for d in types):
            return
        types.insert(0, etree.Element(f"{{{CT}}}Default", Extension=ending, ContentType=kind))
        self.put("[Content_Types].xml", types)

    def link(self, source, kind, target, outside=False):
        folder, _, leaf = source.rpartition("/")
        name = f"{folder}/_rels/{leaf}.rels" if source else "_rels/.rels"
        root = self.xml(name) if name in self.parts else etree.Element(f"{{{REL}}}Relationships", nsmap={None: REL})
        used = {r.get("Id") for r in root}
        n = next(i for i in range(1, 9999) if f"rId{i}" not in used)
        full = kind if kind.startswith("http") else OFFICE + kind
        r = etree.SubElement(root, f"{{{REL}}}Relationship", Id=f"rId{n}", Type=full, Target=target)
        if outside:
            r.set("TargetMode", "External")
        self.put(name, root)
        return f"rId{n}"

    def rels(self, source):
        folder, _, leaf = source.rpartition("/")
        return self.xml(f"{folder}/_rels/{leaf}.rels" if source else "_rels/.rels")

    def save(self, path):
        with zipfile.ZipFile(path, "w", zipfile.ZIP_DEFLATED) as z:
            for name, data in self.parts.items():
                info = zipfile.ZipInfo(name, (2026, 1, 1, 0, 0, 0))
                info.compress_type = zipfile.ZIP_DEFLATED
                z.writestr(info, data, compresslevel=9)


def widescreen(deck):
    """Change the 4:3 slides of python-pptx to 13.33 by 7.5 inches, with all their places."""
    k = Inches(13.333) / deck.slide_width
    deck.slide_width, deck.slide_height = Emu(12192000), Emu(6858000)
    for part in [deck.slide_master, *deck.slide_layouts]:
        for tag in ("off", "ext"):
            for node in part._element.iter(f"{{{A}}}{tag}"):
                if node.get("uri"):
                    continue
                for key in ("x", "cx"):
                    if node.get(key):
                        node.set(key, str(int(int(node.get(key)) * k)))


def scheme(file, colors, major, minor, part="ppt/theme/theme1.xml"):
    theme = file.xml(part)
    for name, color in colors.items():
        node = theme.find(f".//a:clrScheme/a:{name}", NS)
        for child in list(node):
            node.remove(child)
        etree.SubElement(node, f"{{{A}}}srgbClr", val=color)
    theme.find(".//a:majorFont/a:latin", NS).set("typeface", major)
    theme.find(".//a:minorFont/a:latin", NS).set("typeface", minor)
    file.put(part, theme)


def place(node, x, y, w, h):
    """Give a placeholder a place of its own."""
    look = node.find("p:spPr", NS)
    old = look.find("a:xfrm", NS)
    if old is not None:
        look.remove(old)
    look.insert(0, etree.fromstring(
        f'<a:xfrm xmlns:a="{A}"><a:off x="{E(x)}" y="{E(y)}"/><a:ext cx="{E(w)}" cy="{E(h)}"/></a:xfrm>'))


def holder(root, kind=None, idx=None):
    for sp in root.iter(f"{{{P}}}sp"):
        ph = sp.find("p:nvSpPr/p:nvPr/p:ph", NS)
        if ph is not None and (kind is None or ph.get("type", "obj") in kind) and (idx is None or ph.get("idx") == idx):
            return sp


def box(n, name, x, y, w, h, fill, text="", geometry="rect"):
    words = (
        f'<p:txBody><a:bodyPr anchor="ctr"/><a:lstStyle/><a:p><a:r><a:rPr lang="en-GB" sz="900"><a:solidFill><a:schemeClr val="bg1"/></a:solidFill></a:rPr><a:t>{text}</a:t></a:r></a:p></p:txBody>'
        if text
        else "")
    return etree.fromstring(
        f'<p:sp {SPACES}><p:nvSpPr><p:cNvPr id="{n}" name="{name}"/><p:cNvSpPr/><p:nvPr userDrawn="1"/></p:nvSpPr><p:spPr><a:xfrm><a:off x="{E(x)}" y="{E(y)}"/><a:ext cx="{E(w)}" cy="{E(h)}"/></a:xfrm><a:prstGeom prst="{geometry}"><a:avLst/></a:prstGeom>{fill}<a:ln><a:noFill/></a:ln></p:spPr>{words}</p:sp>')


def image(n, name, rel, x, y, w, h):
    return etree.fromstring(
        f'<p:pic {SPACES}><p:nvPicPr><p:cNvPr id="{n}" name="{name}"/><p:cNvPicPr/><p:nvPr userDrawn="1"/></p:nvPicPr><p:blipFill><a:blip r:embed="{rel}"/><a:stretch><a:fillRect/></a:stretch></p:blipFill><p:spPr><a:xfrm><a:off x="{E(x)}" y="{E(y)}"/><a:ext cx="{E(w)}" cy="{E(h)}"/></a:xfrm><a:prstGeom prst="rect"><a:avLst/></a:prstGeom></p:spPr></p:pic>')


tone = lambda name: f'<a:solidFill><a:schemeClr val="{name}"/></a:solidFill>'
MASTER = "ppt/slideMasters/slideMaster1.xml"
LAYOUT = "ppt/slideLayouts/slideLayout{}.xml".format


def tree(root):
    return root.find("p:cSld/p:spTree", NS)


def as_template(file):
    """The same file as .potx."""
    types = file.xml("[Content_Types].xml")
    for o in types.findall(f"{{{CT}}}Override"):
        if o.get("PartName") == "/ppt/presentation.xml":
            o.set("ContentType", MAIN + "template.main+xml")
    file.put("[Content_Types].xml", types)


def old_slides(deck, chart=True):
    """Slides that must not come with the template."""
    one = deck.slides.add_slide(deck.slide_layouts[0])
    one.shapes.title.text = "SECRET old title"
    two = deck.slides.add_slide(deck.slide_layouts[1])
    two.shapes.title.text = "SECRET results of last year"
    two.notes_slide.notes_text_frame.text = "SECRET notes"
    if chart:
        three = deck.slides.add_slide(deck.slide_layouts[5])
        three.shapes.title.text = "SECRET chart"
        data = CategoryChartData()
        data.categories = ["SECRET A", "SECRET B"]
        data.add_series("SECRET", (1, 2))
        three.shapes.add_chart(XL_CHART_TYPE.COLUMN_CLUSTERED, Inches(1), Inches(2), Inches(5), Inches(4), data)
        three.shapes.add_movie(io.BytesIO(b"SECRET film"), Inches(6), Inches(2), Inches(2), Inches(2),
                               poster_frame_image=io.BytesIO(picture(20, 20, "884422")), mime_type="video/mp4")


# The templates ------------------------------------------------------------------------------------


def plain():
    """The file that python-pptx makes: 4:3, with the old look of Office."""
    return File(Presentation())


def logo():
    """16:9, a logo at the top right, a band at the bottom with the number of the page."""
    deck = Presentation()
    widescreen(deck)
    old_slides(deck, chart=False)
    file = File(deck)
    scheme(file, dict(dk1="1C2B26", lt1="FFFFFF", dk2="0B5D4B", lt2="E9F1EC", accent1="0B5D4B", accent2="E07A1F",
                      accent3="2E6FA7", accent4="8A3B6E", accent5="C9A227", accent6="6B7F78"), "Georgia", "Calibri")
    file.parts["ppt/media/image90.png"] = picture(160, 60, "0B5D4B")
    file.ending("png", "image/png")
    rel = file.link(MASTER, "image", "../media/image90.png")
    master = file.xml(MASTER)
    t = tree(master)
    t.insert(2, box(90, "Band", 0, 7.05, 13.334, 0.45, tone("accent1")))
    t.append(image(91, "Logo", rel, 11.4, 0.35, 1.5, 0.56))
    place(holder(master, ["title"]), 0.6, 0.35, 10.4, 0.8)
    place(holder(master, ["body"]), 0.6, 1.4, 12.1, 5.4)
    place(holder(master, ["dt"]), 0.6, 7.1, 2, 0.35)
    place(holder(master, ["ftr"]), 4, 7.1, 5, 0.35)
    place(holder(master, ["sldNum"]), 11.7, 7.1, 1, 0.35)
    title = master.find("p:txStyles/p:titleStyle/a:lvl1pPr", NS)
    title.set("algn", "l")
    title.find("a:defRPr", NS).set("sz", "2800")
    title.find("a:defRPr/a:solidFill/a:schemeClr", NS).set("val", "tx2")
    file.put(MASTER, master)
    for n in range(1, 12):
        layout = file.xml(LAYOUT(n))
        for kind in ("dt", "ftr", "sldNum"):
            sp = holder(layout, [kind])
            old = sp is not None and sp.find("p:spPr/a:xfrm", NS)
            if old is not None and old is not False:
                sp.find("p:spPr", NS).remove(old)
        file.put(LAYOUT(n), layout)
    as_template(file)
    return file


def night():
    """Dark slides: the master changes the light and the dark colours, and the ground is a gradient."""
    deck = Presentation()
    widescreen(deck)
    file = File(deck)
    scheme(file, dict(dk1="101418", lt1="F4F6F8", dk2="1B2733", lt2="B9C4CE", accent1="38C6B4", accent2="F2A65A",
                      accent3="7C9CF5", accent4="E36397", accent5="D8E05A", accent6="8D99A6"), "Segoe UI Semibold", "Segoe UI")
    master = file.xml(MASTER)
    colors = master.find("p:clrMap", NS)
    for key, value in dict(bg1="dk1", tx1="lt1", bg2="dk2", tx2="lt2").items():
        colors.set(key, value)
    ground = master.find("p:cSld/p:bg", NS)
    if ground is not None:
        master.find("p:cSld", NS).remove(ground)
    master.find("p:cSld", NS).insert(0, etree.fromstring(
        f'<p:bg {SPACES}><p:bgPr><a:gradFill rotWithShape="1"><a:gsLst><a:gs pos="0"><a:schemeClr val="bg1"/></a:gs><a:gs pos="100000"><a:schemeClr val="bg2"/></a:gs></a:gsLst><a:lin ang="5400000" scaled="0"/></a:gradFill><a:effectLst/></p:bgPr></p:bg>'))
    file.put(MASTER, master)
    return file


def left():
    """The title stands in a coloured column at the left."""
    deck = Presentation()
    widescreen(deck)
    file = File(deck)
    scheme(file, dict(dk1="222222", lt1="FFFFFF", dk2="7A1F2B", lt2="F3ECEC", accent1="7A1F2B", accent2="C8553D",
                      accent3="2F4858", accent4="33658A", accent5="86BBD8", accent6="999999"), "Arial", "Arial")
    master = file.xml(MASTER)
    tree(master).insert(2, box(90, "Column", 0, 0, 3.2, 7.5, tone("accent1")))
    title = holder(master, ["title"])
    place(title, 0.3, 0.6, 2.6, 3.2)
    title.find("p:txBody/a:bodyPr", NS).set("anchor", "t")
    place(holder(master, ["body"]), 3.6, 0.6, 9.2, 6)
    place(holder(master, ["dt"]), 3.6, 6.95, 2, 0.3)
    place(holder(master, ["ftr"]), 6, 6.95, 4, 0.3)
    place(holder(master, ["sldNum"]), 0.3, 6.95, 1, 0.3)
    look = master.find("p:txStyles/p:titleStyle/a:lvl1pPr", NS)
    look.set("algn", "l")
    look.find("a:defRPr", NS).set("sz", "2400")
    look.find("a:defRPr/a:solidFill/a:schemeClr", NS).set("val", "bg1")
    file.put(MASTER, master)
    for n in (2, 6):
        layout = file.xml(LAYOUT(n))
        for sp in layout.iter(f"{{{P}}}sp"):
            old = sp.find("p:spPr/a:xfrm", NS)
            if old is not None:
                sp.find("p:spPr", NS).remove(old)
        file.put(LAYOUT(n), layout)
    first = file.xml(LAYOUT(1))
    first.set("showMasterSp", "0")
    first.find("p:cSld", NS).insert(0, etree.fromstring(f'<p:bg {SPACES}><p:bgPr>{tone("accent1")}<a:effectLst/></p:bgPr></p:bg>'))
    file.put(LAYOUT(1), first)
    return file


def low():
    """The title stands at the bottom, below the content."""
    deck = Presentation()
    widescreen(deck)
    file = File(deck)
    scheme(file, dict(dk1="0D1B2A", lt1="FFFFFF", dk2="1B4965", lt2="EAF4F4", accent1="1B4965", accent2="CA6702",
                      accent3="5FA8D3", accent4="9B2226", accent5="62B6CB", accent6="6C757D"), "Verdana", "Verdana")
    master = file.xml(MASTER)
    place(holder(master, ["title"]), 0.6, 5.9, 12.1, 0.8)
    place(holder(master, ["body"]), 0.6, 0.5, 12.1, 5.2)
    look = master.find("p:txStyles/p:titleStyle/a:lvl1pPr", NS)
    look.set("algn", "l")
    look.find("a:defRPr", NS).set("sz", "2600")
    tree(master).append(box(90, "Line", 0.6, 5.8, 12.1, 0.02, tone("accent2")))
    file.put(MASTER, master)
    for n in (2, 6):
        layout = file.xml(LAYOUT(n))
        for sp in layout.iter(f"{{{P}}}sp"):
            old = sp.find("p:spPr/a:xfrm", NS)
            if old is not None:
                sp.find("p:spPr", NS).remove(old)
        file.put(LAYOUT(n), layout)
    return file


def one():
    """Only one layout, and it has no title: a blank page with the name of the company."""
    deck = Presentation()
    widescreen(deck)
    file = File(deck)
    master = file.xml(MASTER)
    ids = master.find("p:sldLayoutIdLst", NS)
    rels = file.rels(MASTER)
    keep = next(r for r in rels if r.get("Target").endswith("slideLayout7.xml"))
    for r in list(rels):
        if r.get("Type").endswith("/slideLayout") and r is not keep:
            rels.remove(r)
    for l in list(ids):
        if l.get(f"{{{R}}}id") != keep.get("Id"):
            ids.remove(l)
    tree(master).append(box(90, "Name", 0.4, 0.2, 1.8, 0.3, tone("accent1"), "Kestrel Freight"))
    file.put(MASTER, master)
    file.put("ppt/slideMasters/_rels/slideMaster1.xml.rels", rels)
    types = file.xml("[Content_Types].xml")
    for n in range(1, 12):
        if n == 7:
            continue
        del file.parts[LAYOUT(n)]
        del file.parts[f"ppt/slideLayouts/_rels/slideLayout{n}.xml.rels"]
        for o in types.findall(f"{{{CT}}}Override"):
            if o.get("PartName") == "/" + LAYOUT(n):
                types.remove(o)
    file.put("[Content_Types].xml", types)
    return file


def tags(file, n, owner, text="layout"):
    name = f"ppt/tags/tag{n}.xml"
    file.put(name, XML + f'<p:tagLst {SPACES}><p:tag name="THINKCELL" val="{text}"/></p:tagLst>', MAIN + "tags+xml")
    folder = owner.count("/") - 1
    return file.link(owner, "tags", ("../" if folder else "") + f"tags/tag{n}.xml")


def company():
    """Ten years of a real company in one file."""
    deck = Presentation()
    widescreen(deck)
    old_slides(deck)
    file = File(deck)
    blue = dict(dk1="0A1F33", lt1="FFFFFF", dk2="00395D", lt2="EDF2F6", accent1="00395D", accent2="0089C4",
                accent3="F26B38", accent4="6A994E", accent5="A23B72", accent6="F2C14E")
    scheme(file, blue, "Example Sans Display", "Example Sans")
    main = "ppt/presentation.xml"
    file.parts["ppt/media/logo.emf"] = b"\x01\0\0\0" + b"\0" * 84
    file.ending("emf", "image/x-emf")
    file.parts["ppt/media/logo-1.PNG"] = picture(120, 50, "00395D")
    file.ending("PNG", "image/png")

    # The normal master: a logo at the bottom right, a line, a frame, and an object of a tool without a size.
    master = file.xml(MASTER)
    rel = file.link(MASTER, "image", "../media/logo-1.PNG")
    t = tree(master)
    t.append(image(90, "Logo", rel, 11.6, 6.85, 1.2, 0.5))
    t.append(box(91, "Line", 0.5, 6.7, 12.33, 0.015, tone("accent2")))
    place(holder(master, ["title"]), 0.5, 0.4, 12.33, 0.9)
    place(holder(master, ["body"]), 0.5, 1.75, 12.33, 4.7)
    place(holder(master, ["dt"]), 9, 6.95, 1.5, 0.3)
    place(holder(master, ["ftr"]), 1.3, 6.95, 7, 0.3)
    place(holder(master, ["sldNum"]), 0.5, 6.95, 0.7, 0.3)
    look = master.find("p:txStyles/p:titleStyle/a:lvl1pPr", NS)
    look.set("algn", "l")
    look.find("a:defRPr", NS).set("sz", "2600")
    tag = tags(file, 1, MASTER)
    t.insert(2, etree.fromstring(
        f'<p:sp {SPACES}><p:nvSpPr><p:cNvPr id="92" name="think-cell data" hidden="1"/><p:cNvSpPr/><p:nvPr userDrawn="1"><p:custDataLst><p:tags r:id="{tag}"/></p:custDataLst></p:nvPr></p:nvSpPr><p:spPr><a:xfrm><a:off x="1588" y="1588"/><a:ext cx="1588" cy="1588"/></a:xfrm><a:prstGeom prst="rect"><a:avLst/></a:prstGeom></p:spPr></p:sp>'))
    file.put(MASTER, master)

    # Two layouts of the company, with a line for a subtitle and a line for the source.
    for n in range(1, 12):
        layout = file.xml(LAYOUT(n))
        for sp in layout.iter(f"{{{P}}}sp"):
            ph = sp.find("p:nvSpPr/p:nvPr/p:ph", NS)
            old = sp.find("p:spPr/a:xfrm", NS)
            if ph is not None and old is not None and ph.get("type") in ("title", "dt", "ftr", "sldNum"):
                sp.find("p:spPr", NS).remove(old)
        if n == 6:
            layout.attrib.pop("type", None)
            layout.set("userDrawn", "1")
            layout.find("p:cSld", NS).set("name", "1_Headline & kicker – free")
            for idx, name, spot, said in (
                (13, "Kicker", (0.5, 1.3, 12.33, 0.4), "Click to add a kicker"),
                (14, "Source", (0.5, 6.3, 12.33, 0.35), "Source:"),
            ):
                tree(layout).append(etree.fromstring(
                    f'<p:sp {SPACES}><p:nvSpPr><p:cNvPr id="{idx}" name="{name}"/><p:cNvSpPr><a:spLocks noGrp="1"/></p:cNvSpPr><p:nvPr><p:ph type="body" sz="quarter" idx="{idx}"/></p:nvPr></p:nvSpPr><p:spPr><a:xfrm><a:off x="{E(spot[0])}" y="{E(spot[1])}"/><a:ext cx="{E(spot[2])}" cy="{E(spot[3])}"/></a:xfrm></p:spPr><p:txBody><a:bodyPr anchor="b"><a:normAutofit/></a:bodyPr><a:lstStyle><a:lvl1pPr marL="0" indent="0"><a:buNone/><a:defRPr sz="{1600 if idx == 13 else 1000}"/></a:lvl1pPr></a:lstStyle><a:p><a:pPr lvl="0"/><a:r><a:rPr lang="en-GB"/><a:t>{said}</a:t></a:r></a:p></p:txBody></p:sp>'))
            footer = holder(layout, ["ftr"])
            body = footer.find("p:txBody", NS)
            for p in body.findall("a:p", NS):
                body.remove(p)
            body.append(etree.fromstring(f'<a:p xmlns:a="{A}"><a:r><a:rPr lang="en-GB"/><a:t>Example Company. Internal</a:t></a:r></a:p>'))
        file.put(LAYOUT(n), layout)

    # The first slide is dark, with its texts at the left and its own logo.
    first = file.xml(LAYOUT(1))
    first.set("showMasterSp", "0")
    first.find("p:cSld", NS).insert(0, etree.fromstring(f'<p:bg {SPACES}><p:bgPr>{tone("accent1")}<a:effectLst/></p:bgPr></p:bg>'))
    for kind, spot, size, anchor in (("ctrTitle", (0.9, 2, 10.5, 1.5), 4000, "b"), ("subTitle", (0.9, 3.7, 9.5, 1.5), 2000, "t")):
        sp = holder(first, [kind])
        place(sp, *spot)
        body = sp.find("p:txBody", NS)
        body.find("a:bodyPr", NS).set("anchor", anchor)
        style = body.find("a:lstStyle", NS)
        for old in list(style):
            style.remove(old)
        style.append(etree.fromstring(f'<a:lvl1pPr xmlns:a="{A}" marL="0" indent="0" algn="l"><a:buNone/><a:defRPr sz="{size}">{tone("bg1")}</a:defRPr></a:lvl1pPr>'))
    file.parts["ppt/media/logo-2.png"] = picture(120, 50, "0089C4")
    rel = file.link(LAYOUT(1), "image", "../media/logo-2.png")
    tree(first).append(image(90, "Logo", rel, 0.9, 0.7, 1.68, 0.7))
    file.put(LAYOUT(1), first)

    # A layout with an embedded object of a tool, as think-cell makes it. Only its parts matter here.
    file.parts["ppt/embeddings/oleObject1.bin"] = b"object"
    file.ending("bin", "application/vnd.openxmlformats-officedocument.oleObject")
    ole = file.link(LAYOUT(2), "oleObject", "../embeddings/oleObject1.bin")
    emf = file.link(LAYOUT(2), "image", "../media/logo.emf")
    layout = file.xml(LAYOUT(2))
    tree(layout).append(etree.fromstring(
        f'<p:graphicFrame {SPACES}><p:nvGraphicFramePr><p:cNvPr id="95" name="Object" hidden="1"/><p:cNvGraphicFramePr><a:graphicFrameLocks noChangeAspect="1"/></p:cNvGraphicFramePr><p:nvPr userDrawn="1"/></p:nvGraphicFramePr><p:xfrm><a:off x="1588" y="1588"/><a:ext cx="1588" cy="1588"/></p:xfrm><a:graphic><a:graphicData uri="http://schemas.openxmlformats.org/presentationml/2006/ole"><p:oleObj name="Slide" r:id="{ole}" imgW="1588" imgH="1588" progId="TCLayout.ActiveDocument.1"><p:embed/><p:pic><p:nvPicPr><p:cNvPr id="0" name=""/><p:cNvPicPr/><p:nvPr/></p:nvPicPr><p:blipFill><a:blip r:embed="{emf}"/><a:stretch><a:fillRect/></a:stretch></p:blipFill><p:spPr><a:xfrm><a:off x="1588" y="1588"/><a:ext cx="1588" cy="1588"/></a:xfrm><a:prstGeom prst="rect"><a:avLst/></a:prstGeom></p:spPr></p:pic></p:oleObj></a:graphicData></a:graphic></p:graphicFrame>'))
    file.put(LAYOUT(2), layout)
    # The address of the brand site is a link to the outside, and one link goes to an old slide.
    web = file.link(LAYOUT(3), "hyperlink", "https://brand.example/slides", outside=True)
    jump = file.link(LAYOUT(3), "slide", "../slides/slide2.xml")
    layout = file.xml(LAYOUT(3))
    for n, rel, action in ((96, web, ""), (97, jump, ' action="ppaction://hlinksldjump"')):
        sp = box(n, "Button", 0.5, 6.3, 0.5, 0.2, tone("accent2"))
        etree.SubElement(sp.find("p:nvSpPr/p:cNvPr", NS), f"{{{A}}}hlinkClick", {f"{{{R}}}id": rel} | ({"action": action[9:-1]} if action else {}))
        tree(layout).append(sp)
    file.put(LAYOUT(3), layout)

    # Two more masters with the same layouts, as after a copy of slides from other files.
    listing = file.xml(main).find("p:sldMasterIdLst", NS)
    after = 11
    top = 2147483800
    masters = []
    for m, (major, colors) in enumerate((("Arial", dict(blue, accent1="7A1F2B")), ("Calibri", dict(blue, dk2="444444"))), 2):
        theme = f"ppt/theme/theme{20 + m}.xml"
        file.put(theme, file.parts["ppt/theme/theme1.xml"], "application/vnd.openxmlformats-officedocument.theme+xml")
        scheme(file, colors, major, major, theme)
        name = f"ppt/slideMasters/slideMaster{m}.xml"
        copy = file.xml(MASTER)
        # The other masters have no tool in them.
        for sp in list(tree(copy)):
            if sp.find(".//p:custDataLst", NS) is not None or sp.tag.endswith("}pic"):
                tree(copy).remove(sp)
        ids = copy.find("p:sldLayoutIdLst", NS)
        for old in list(ids):
            ids.remove(old)
        file.put(f"ppt/slideMasters/_rels/slideMaster{m}.xml.rels", f'<Relationships xmlns="{REL}"/>')
        for n in (1, 2, 6, 7):
            after += 1
            top += 1
            new = file.xml(LAYOUT(n))
            for frame in [*tree(new).findall("p:graphicFrame", NS), *tree(new).findall("p:pic", NS)]:
                tree(new).remove(frame)
            new.find("p:cSld", NS).set("name", f"{m - 1}_" + new.find("p:cSld", NS).get("name"))
            file.put(LAYOUT(after), new, MAIN + "slideLayout+xml")
            file.put(f"ppt/slideLayouts/_rels/slideLayout{after}.xml.rels", f'<Relationships xmlns="{REL}"/>')
            file.link(LAYOUT(after), "slideMaster", f"../slideMasters/slideMaster{m}.xml")
            rel = file.link(name, "slideLayout", f"../slideLayouts/slideLayout{after}.xml")
            etree.SubElement(ids, f"{{{P}}}sldLayoutId", {"id": str(top), f"{{{R}}}id": rel})
        file.link(name, "theme", f"../theme/theme{20 + m}.xml")
        file.put(name, copy, MAIN + "slideMaster+xml")
        top += 1
        masters.append((top, file.link(main, "slideMaster", f"slideMasters/slideMaster{m}.xml")))

    # The main part: all that a file can have, in the order of the schema.
    root = file.xml(main)
    listing = root.find("p:sldMasterIdLst", NS)
    for number, rel in masters:
        etree.SubElement(listing, f"{{{P}}}sldMasterId", {"id": str(number), f"{{{R}}}id": rel})
    file.put("ppt/theme/theme30.xml", file.parts["ppt/theme/theme1.xml"], "application/vnd.openxmlformats-officedocument.theme+xml")
    empty = '<p:cSld><p:bg><p:bgRef idx="1001"><a:schemeClr val="bg1"/></p:bgRef></p:bg><p:spTree><p:nvGrpSpPr><p:cNvPr id="1" name=""/><p:cNvGrpSpPr/><p:nvPr/></p:nvGrpSpPr><p:grpSpPr/></p:spTree></p:cSld><p:clrMap bg1="lt1" tx1="dk1" bg2="lt2" tx2="dk2" accent1="accent1" accent2="accent2" accent3="accent3" accent4="accent4" accent5="accent5" accent6="accent6" hlink="hlink" folHlink="folHlink"/>'
    file.put("ppt/handoutMasters/handoutMaster1.xml", XML + f"<p:handoutMaster {SPACES}>{empty}</p:handoutMaster>", MAIN + "handoutMaster+xml")
    file.link("ppt/handoutMasters/handoutMaster1.xml", "theme", "../theme/theme30.xml")
    hand = file.link(main, "handoutMaster", "handoutMasters/handoutMaster1.xml")
    file.parts["ppt/fonts/font1.fntdata"] = b"not a real font"
    file.ending("fntdata", "application/x-fontdata")
    font = file.link(main, "font", "fonts/font1.fntdata")
    file.put("customXml/item1.xml", '<?xml version="1.0"?><b:Sources xmlns:b="http://schemas.openxmlformats.org/officeDocument/2006/bibliography">SECRET</b:Sources>')
    data = file.link(main, "customXml", "../customXml/item1.xml")
    tag = tags(file, 2, main, "SECRET")
    file.put("ppt/commentAuthors.xml", XML + f'<p:cmAuthorLst {SPACES}><p:cmAuthor id="1" name="SECRET Person" initials="SP" lastIdx="1" clrIdx="0"/></p:cmAuthorLst>', MAIN + "commentAuthors+xml")
    file.link(main, "commentAuthors", "commentAuthors.xml")
    file.put("ppt/comments/comment1.xml", XML + f'<p:cmLst {SPACES}><p:cm authorId="1" dt="2020-01-01T00:00:00" idx="1"><p:pos x="1" y="1"/><p:text>SECRET comment</p:text></p:cm></p:cmLst>', MAIN + "comments+xml")
    file.link("ppt/slides/slide1.xml", "comments", "../comments/comment1.xml")
    file.put("ppt/changesInfos/changesInfo1.xml", '<?xml version="1.0"?><pc:chgInfo xmlns:pc="http://schemas.microsoft.com/office/powerpoint/2013/main/command">SECRET</pc:chgInfo>', "application/vnd.ms-powerpoint.changesinfo+xml")
    file.link(main, "http://schemas.microsoft.com/office/2016/11/relationships/changesInfo", "changesInfos/changesInfo1.xml")
    slides = [s.get("id") for s in root.iter(f"{{{P}}}sldId")]
    kids = {etree.QName(c).localname: c for c in root}
    # python-pptx makes the notes master, and leaves it out of this list.
    pages = next(r.get("Id") for r in file.rels(main) if r.get("Type").endswith("/notesMaster"))
    more = {
        "notesMasterIdLst": f'<p:notesMasterIdLst {SPACES}><p:notesMasterId r:id="{pages}"/></p:notesMasterIdLst>',
        "handoutMasterIdLst": f'<p:handoutMasterIdLst {SPACES}><p:handoutMasterId r:id="{hand}"/></p:handoutMasterIdLst>',
        "embeddedFontLst": f'<p:embeddedFontLst {SPACES}><p:embeddedFont><p:font typeface="Example Sans"/><p:regular r:id="{font}"/></p:embeddedFont></p:embeddedFontLst>',
        "custShowLst": f'<p:custShowLst {SPACES}><p:custShow name="SECRET show" id="0"><p:sldLst><p:sld r:id="{next(s.get(f"{{{R}}}id") for s in root.iter(f"{{{P}}}sldId"))}"/></p:sldLst></p:custShow></p:custShowLst>',
        "custDataLst": f'<p:custDataLst {SPACES}><p:custData r:id="{data}"/><p:tags r:id="{tag}"/></p:custDataLst>',
        "modifyVerifier": f'<p:modifyVerifier {SPACES} cryptProviderType="rsaAES" cryptAlgorithmClass="hash" cryptAlgorithmType="typeAny" cryptAlgorithmSid="14" spinCount="100000" saltData="c2FsdA==" hashData="aGFzaA=="/>',
        "extLst": f'<p:extLst {SPACES}><p:ext uri="{{521415D9-36F7-43E2-AB2F-B90AF26B5E84}}"><p14:sectionLst xmlns:p14="http://schemas.microsoft.com/office/powerpoint/2010/main"><p14:section name="SECRET section" id="{{11111111-2222-4333-8444-555555555555}}"><p14:sldIdLst>{"".join(f"""<p14:sldId id="{s}"/>""" for s in slides)}</p14:sldIdLst></p14:section></p14:sectionLst></p:ext><p:ext uri="{{EFAFB233-063F-42B5-8137-9DF3F51BA10A}}"><p15:sldGuideLst xmlns:p15="http://schemas.microsoft.com/office/powerpoint/2012/main"><p15:guide id="1" orient="horz" pos="2160"><p15:clr><a:srgbClr val="A4A3A4"/></p15:clr></p15:guide></p15:sldGuideLst></p:ext></p:extLst>',
    }
    order = ["sldMasterIdLst", "notesMasterIdLst", "handoutMasterIdLst", "sldIdLst", "sldSz", "notesSz", "smartTags", "embeddedFontLst", "custShowLst", "photoAlbum", "custDataLst", "kinsoku", "defaultTextStyle", "modifyVerifier", "extLst"]
    for child in list(root):
        root.remove(child)
    kids.pop("extLst", None)
    for name in order:
        if name in kids:
            root.append(kids[name])
        elif name in more:
            root.append(etree.fromstring(more[name]))
    root.set("removePersonalInfoOnSave", "1")
    root.set("firstSlideNum", "0")
    root.set("autoCompressPictures", "0")
    file.put(main, root)

    # Labels of the company, and the mark that a file is final.
    vt = "http://schemas.openxmlformats.org/officeDocument/2006/docPropsVTypes"
    said = {"MSIP_Label_0f1e2d3c_Enabled": "true", "MSIP_Label_0f1e2d3c_Name": "Internal", "_MarkAsFinal": "true"}
    file.put("docProps/custom.xml", XML + f'<Properties xmlns="http://schemas.openxmlformats.org/officeDocument/2006/custom-properties" xmlns:vt="{vt}">' + "".join(
        f'<property fmtid="{{D5CDD505-2E9C-101B-9397-08002B2CF9AE}}" pid="{i}" name="{k}"><vt:lpwstr>{v}</vt:lpwstr></property>' for i, (k, v) in enumerate(said.items(), 2)) + "</Properties>",
        "application/vnd.openxmlformats-officedocument.custom-properties+xml")
    file.link("", "custom-properties", "docProps/custom.xml")
    file.put("docMetadata/LabelInfo.xml", XML + '<clbl:labelList xmlns:clbl="http://schemas.microsoft.com/office/2020/mipLabelMetadata"><clbl:label id="{0f1e2d3c-0000-4000-8000-000000000000}" enabled="1" method="Privileged" siteId="{0f1e2d3c-1111-4000-8000-000000000000}" removed="0"/></clbl:labelList>', "application/vnd.ms-office.classificationlabels+xml")
    file.link("", "http://schemas.microsoft.com/office/2020/02/relationships/classificationlabels", "docMetadata/LabelInfo.xml")
    as_template(file)
    return file


if __name__ == "__main__":
    folder = Path(sys.argv[1] if len(sys.argv) > 1 else Path(__file__).parent / "templates")
    for make, name in ((plain, "plain.pptx"), (logo, "logo.potx"), (night, "night.pptx"), (left, "left.pptx"),
                       (low, "low.pptx"), (one, "one.pptx"), (company, "company.potx")):
        make().save(folder / name)
        print(name, (folder / name).stat().st_size)
