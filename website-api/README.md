# Website API (EXAMSTUDENTSCENTRE11)

PHP endpoints used by the admin website's GCC TBC pages. Separate from the exam app's backend.

## Deploy to cPanel

1. In cPanel → **MySQL Databases**, the database `digitrix_EXAMSTUDENTSCENTRE11` and its user already exist. Import the data with `database/exam_centre11_parts/` (part01 to part11).
2. Upload this folder to the server as `MSCE_WEBSITE_API/api/` (so it is reachable at `https://api1.digitrixmedia.com/MSCE_WEBSITE_API/api/`). Do not upload `.env.example` as a real config.
3. On the server, copy `.env.example` to `.env` in that folder and fill `DB_PASS`. Keep `.env` out of Git and out of any public listing.
4. Test in a browser:
   - `.../list_centres.php` → `{"ok":true,"centres":[...]}` with 11 centres
   - `.../get_exam_students.php?centre_code=5401` → students of that centre

## Endpoints

| File | Params | Returns |
|---|---|---|
| `list_centres.php` | `search` (optional) | `centres` |
| `get_exam_students.php` | `centre_code` (required), `search` | `rows` |
| `list_centre_devices.php` | `centre_code` | `devices` (always empty for now) |

Field names match `src/admin/lib/gcctbcApi.ts`, so the admin pages need no other changes.
