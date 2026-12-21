"""Atheris fuzz target for md_cell (coverage-guided, libFuzzer based).

Run: python fuzz_mdcell.py -max_total_time=60
CI runs it on every pull request (.github/workflows/fuzz.yml).
"""
import sys

import atheris

with atheris.instrument_imports():
    from mdcell import has_unescaped_pipe, md_cell, unescape


def test_one_input(data: bytes) -> None:
    text = atheris.FuzzedDataProvider(data).ConsumeUnicodeNoSurrogates(4096)
    cell = md_cell(text)
    if "\n" in cell or "\r" in cell:
        raise AssertionError(f"newline survived: {cell!r}")
    if has_unescaped_pipe(cell):
        raise AssertionError(f"unescaped pipe: {cell!r}")
    if md_cell(text) != cell:
        raise AssertionError("not deterministic")
    single_line = " ".join(text.split())
    if unescape(cell) != single_line:
        raise AssertionError(f"round trip lost data: {text!r} -> {cell!r}")


if __name__ == "__main__":
    atheris.Setup(sys.argv, test_one_input)
    atheris.Fuzz()
