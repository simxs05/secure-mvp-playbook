import random
import string
import unittest

from mdcell import has_unescaped_pipe, md_cell, unescape


class MdCellTest(unittest.TestCase):
    def test_escapes_pipes_and_backslashes(self):
        self.assertEqual(md_cell("a|b"), "a\\|b")
        self.assertEqual(md_cell("a\\|b"), "a\\\\\\|b")
        self.assertFalse(has_unescaped_pipe(md_cell("x \\| y | z")))

    def test_collapses_newlines(self):
        self.assertEqual(md_cell("one\ntwo\r\n\tthree"), "one two three")

    def test_plain_text_is_unchanged(self):
        s = "`examples/worker/src/index.ts` (`interstitial()`)"
        self.assertEqual(md_cell(s), s)

    def test_random_round_trip(self):
        rnd = random.Random(1)
        alphabet = string.printable + "|\\\u00e9\u2192"
        for _ in range(5000):
            text = "".join(rnd.choice(alphabet) for _ in range(rnd.randint(0, 40)))
            cell = md_cell(text)
            self.assertNotIn("\n", cell)
            self.assertFalse(has_unescaped_pipe(cell), (text, cell))
            self.assertEqual(unescape(cell), " ".join(text.split()))


if __name__ == "__main__":
    unittest.main()
