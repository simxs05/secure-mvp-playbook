# ASVS mapping generator

Rebuilds `docs/asvs-mapping.md` from the OWASP ASVS 5.0.0 release data and the row decisions in `data.py`.

```sh
git clone --depth 1 --branch v5.0.0_release https://github.com/OWASP/ASVS /tmp/asvs
python3 -I tools/asvs-mapping/build.py <asvs.json> docs/asvs-mapping.md tools/asvs-mapping
```
When you add a control, add its row in `data.py` with the test that proves it, then rebuild.

## Tests and fuzzing

Every table cell goes through `md_cell()` in `mdcell.py`, so a `|`, backslash or newline in the data cannot break the table.

```sh
cd tools/asvs-mapping
python3 -m unittest test_mdcell                 # unit tests, no dependencies
pip install --require-hashes -r requirements-fuzz.txt   # Linux, Python 3.12
python3 fuzz_mdcell.py -max_total_time=60       # Atheris fuzzer
```
CI runs both in [`.github/workflows/fuzz.yml`](../../.github/workflows/fuzz.yml).
