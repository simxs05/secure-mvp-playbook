# File uploads

An upload is a file a stranger wrote, which you then store, process and serve back from your domain. Each of those three steps has its own attack.

## What goes wrong

- **Processing the file runs the attacker's code.** ImageTragick (CVE-2016-3714, 2016): crafted image files made ImageMagick execute shell commands, so sites that processed user-supplied images with it were open to remote code execution. In 2021, GitLab's CVE-2021-22205 turned an ExifTool bug in DjVu parsing (CVE-2021-22204) into remote code execution, later rescored as exploitable without authentication: GitLab passed uploaded image files to ExifTool, and a crafted DjVu file disguised as an image ran commands on the server. It was exploited in the wild months after the April 2021 fix, and CISA lists it as a known exploited vulnerability.
- **Serving the file runs the attacker's script in your users' browsers.** An SVG or HTML file served inline from your main origin is stored XSS: it runs with your cookies and your origin. This is a well-documented class (OWASP File Upload Cheat Sheet), and the reason ASVS 5.0 has requirement 1.3.4 for SVG.
- **The file carries more than the picture.** When Parler's public posts were archived in January 2021, researchers mapped where videos had been filmed from the GPS coordinates left in their metadata. EXIF location data survives unless you strip it.
- **The file name is a path.** A name like `../../app/config.js` or `..\\web.config` writes outside the upload folder when it is used in a path. Path traversal through file names is a standard class (OWASP), not a single incident.
- **The size is a bill.** A client that lies in `Content-Length`, or streams forever, makes your server buffer it. Decompression bombs do the same after unzip (ASVS 5.2.3).

## Threat, control, test

| Threat | Control | Test |
|---|---|---|
| Executable or HTML disguised as an image | Decide the type from the first bytes (magic bytes) against a short allowlist; ignore the browser's `Content-Type` | Existing: `examples/worker/test/features.test.ts`: *rejects SVG, HTML and unknown content whatever the file is called* |
| A real image named `.php`, `.html` or `.png.exe` | The extension must match the sniffed type | Existing: `examples/worker/test/features.test.ts`: *rejects a real image with a dangerous or mismatched extension* |
| SVG with script (stored XSS) | SVG is not on the allowlist; if you need SVG, sanitise it on a separate origin | Existing: *rejects SVG, HTML and unknown content whatever the file is called* |
| Path traversal and overwrites through the file name | Store under a random key; keep the original name only as display text | Existing: `examples/worker/test/features.test.ts`: *accepts allowlisted types by their magic bytes and stores them under a random key* |
| Huge or endless upload | Check `Content-Length`, then stop reading at the cap while streaming | Existing: `examples/worker/test/features.test.ts`: *caps the size, before and while reading the body* |
| Download rendered inline as HTML, or sniffed as another type | `Content-Disposition: attachment`, the sniffed `Content-Type`, `nosniff`, `Content-Security-Policy: default-src 'none'; sandbox` | Existing: `examples/worker/test/features.test.ts`: *serves downloads as attachments with the sniffed type and a safely encoded filename* |
| File name injects header parameters or breaks the header | RFC 6266 / RFC 8187 encoding: ASCII fallback plus `filename*` | Existing: same test as above |
| Uploads on your main origin can read its cookies | Serve from a separate origin (a storage bucket domain or a dedicated subdomain that holds no session) | Write this test (config): fetch an upload URL and assert its host differs from `APP_ORIGIN`, and the response sets no cookie |
| Location and device metadata leak | Strip EXIF on upload, or re-encode images | Write this test: upload a JPEG with a GPS EXIF block; the stored bytes contain no `Exif` APP1 segment |
| Parser exploits (ImageMagick, ExifTool, PDF) | Don't process uploads in the request path; if you must, use a patched, sandboxed worker with a type allowlist that matches the parser's | Write this test (dependency gate): CI fails if the image library is below the fixed version listed in your advisory notes |
| One user reads another user's file | Private bucket; short-lived signed URLs issued only after an ownership check | Write this test (Supabase): user B requests a signed URL for user A's object path and gets an error; storage RLS denies `select` on `storage.objects` for B |
| Malware shared between users | Scan files that other users will download | Write this test: the EICAR test string is rejected (or quarantined) by your scanning step |

## Minimal secure implementation

### Cloudflare Workers + D1 (+ R2)

[`examples/worker/src/upload.ts`](../../examples/worker/src/upload.ts) has the checks. A route that stores to R2 looks like this (the R2 part is not in this repo):

```ts
// POST /api/files   (session + CSRF)
const bytes = await readUploadBody(req);                       // null if too large
if (!bytes) return json({ error: "too_large" }, 413);
const check = validateUpload(bytes, url.searchParams.get("name") ?? "");
if (!check.ok) return json({ error: check.error }, 415);
await env.FILES.put(check.key, bytes, { httpMetadata: { contentType: check.mime } });
await env.DB.prepare("INSERT INTO files (key, owner_id, mime, original_name, size) VALUES (?1, ?2, ?3, ?4, ?5)")
  .bind(check.key, session.userId, check.mime, check.originalName.slice(0, 200), check.size).run();

// GET /api/files/:key   (session; ownership checked against the files table first)
return new Response(object.body, { headers: downloadHeaders(row.mime, row.original_name) });
```

### Supabase + Next.js

- A **private** bucket with `file_size_limit` and `allowed_mime_types` set on the bucket, and RLS on `storage.objects` that scopes paths to the owner, for example `(storage.foldername(name))[1] = auth.uid()::text`.
- Treat the bucket's MIME setting as a first filter, not proof of content: still sniff the bytes in a Server Action or Edge Function before you create the object, with the same allowlist as `upload.ts`.
- Generate the object path on the server (`${userId}/${crypto.randomUUID()}.png`), never from the file name.
- Hand out `createSignedUrl(path, 60, { download: true })` after checking ownership; the `download` option makes Storage send `Content-Disposition: attachment`.

## Checklist

- [ ] Allowlist by magic bytes; extension must match; no SVG or HTML unless sanitised on another origin
- [ ] Size capped before and while reading
- [ ] Random storage key; original name only as metadata
- [ ] Private storage, ownership check, short-lived signed URLs
- [ ] Downloads: attachment, sniffed type, `nosniff`, sandbox CSP, encoded file name
- [ ] Separate origin for user content
- [ ] EXIF stripped or images re-encoded
- [ ] No parsing in the request path; parser libraries patched
- [ ] Malware scanning when users share files

---

[← Password reset](password-reset.md) · [Feature threats](README.md) · [Payments →](payments.md) · [Contents](../../README.md#contents)
