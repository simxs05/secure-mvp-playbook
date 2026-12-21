"""Escape text for one cell of a GitHub-flavoured Markdown table.

A raw "|" ends the cell and a newline ends the row, so either one in a
requirement, implementation or proof string would silently break the
ASVS mapping table. Backslashes are escaped first so an existing "\\|"
cannot turn into an unescaped pipe.
"""


def md_cell(text: str) -> str:
    text = text.replace("\\", "\\\\").replace("|", "\\|")
    return " ".join(text.split())  # newlines, tabs and runs of spaces become one space


def unescape(cell: str) -> str:
    """Inverse of md_cell for text that had no newlines or repeated whitespace."""
    out, i = [], 0
    while i < len(cell):
        if cell[i] == "\\" and i + 1 < len(cell) and cell[i + 1] in "\\|":
            out.append(cell[i + 1])
            i += 2
        else:
            out.append(cell[i])
            i += 1
    return "".join(out)


def has_unescaped_pipe(cell: str) -> bool:
    backslashes = 0
    for ch in cell:
        if ch == "|" and backslashes % 2 == 0:
            return True
        backslashes = backslashes + 1 if ch == "\\" else 0
    return False
