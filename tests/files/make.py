"""Make harbour.xlsx, the workbook for tests/office.test.mjs. All values are invented.

    python3 tests/files/make.py
"""

from datetime import date
from pathlib import Path

from openpyxl import Workbook
from openpyxl.cell.rich_text import CellRichText, TextBlock
from openpyxl.cell.text import InlineFont
from openpyxl.styles import Font, PatternFill

book = Workbook()

about = book.active
about.title = "Read me"
about.append(["Capability list of an invented ferry company"])
about.append(["Name", "Meaning"])
about.append(["Maturity", "From 1 to 5"])

sheet = book.create_sheet("Capabilities")
sheet["A1"] = "Harbour Ferries"
sheet["A1"].font = Font(bold=True, size=16)
sheet.merge_cells("A1:F1")
sheet["A2"] = "All values are invented. Last change in the workshop of March."
sheet["B2"] = "Draft"
sheet.append([])
head = ["Domain", "Group", "Capability", "Assessment", None, "Yearly cost", "Digital share"]
sheet.append(head + ["Reviewed", "Outsourced", "Owner", "Systems", "Needs", "Check"])
sheet.append([None, None, None, "Maturity", "Target"])
for column in "ABCFGHIJKLM":
    sheet.merge_cells(f"{column}4:{column}5")
sheet.merge_cells("D4:E4")

rich = CellRichText("Crew ", TextBlock(InlineFont(b=True), "Rostering"))
rows = [
    ["Sail", "Fleet", "Timetable Planning", 3, 4, 1.2, 0.45, date(2026, 3, 1), True, "Operations", "Planner, Excel", None],
    [None, None, rich, "2 - Repeatable", 4, 2.4, 0.1, date(2025, 11, 30), False, None, "Roster, Excel", "Timetable Planning (2 d)"],
    [None, "Safety", "Harbour Clearance", "n/a", 5, 0.1 + 0.2, 1, date(2024, 2, 29), False, "Safety", None, "Crew Rostering (6 h)"],
    ["Sell", "Tickets", "Fare\nManagement", 4, 4, 1.5, 0.9, date(2026, 1, 15), True, "Sales", "Planner", None],
    [None, None, "Booking", 3.5, 5, 3, 0.95, date(2026, 6, 2), True, "Sales", "Web shop", "Fare Management; Timetable Planning (1 h)"],
]
for row in rows:
    sheet.append(row)
for y in range(6, 11):
    sheet[f"G{y}"].number_format = "0%"
    sheet[f"H{y}"].number_format = 'd" "mmm\\ yyyy'
    sheet[f"M{y}"] = f"=F{y}*2"
sheet.merge_cells("A6:A8")
sheet.merge_cells("B6:B7")
sheet.merge_cells("J6:J7")
sheet.merge_cells("A9:A10")
sheet.append(["Total", None, None, None, None, "=SUM(F6:F10)"])
sheet["A11"].fill = PatternFill("solid", fgColor="DDDDDD")

old = book.create_sheet("Old list")
old.sheet_state = "hidden"
old.append(["Domain", "Group", "Capability", "Maturity", "Target", "Cost", "Owner", "Systems"])
for i in range(20):
    old.append(["Old", "Old", f"Old {i}", 1, 1, 1, "Nobody", "Nothing"])

levels = book.create_sheet("Coded")
levels.append(["Code", "Name", "FTE"])
for code, name, people in [
    ("1.0", "Sail", None),
    ("1.1", "Fleet", 4),
    ("1.10", "Safety", 7),
    ("2.0", "Sell", None),
    ("2.1", "Tickets", 5),
]:
    levels.append([code, name, people])

path = Path(__file__).with_name("harbour.xlsx")
book.save(path)
print(path, path.stat().st_size, "bytes")
