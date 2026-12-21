# ASVS mapping generator

Rebuilds `docs/asvs-mapping.md` from the OWASP ASVS 5.0.0 release data and the row decisions in `data.py`.

```sh
git clone --depth 1 --branch v5.0.0_release https://github.com/OWASP/ASVS /tmp/asvs
python3 -I tools/asvs-mapping/build.py <asvs.json> docs/asvs-mapping.md tools/asvs-mapping
```
When you add a control, add its row in `data.py` with the test that proves it, then rebuild.
