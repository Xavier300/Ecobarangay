# Garbage detection in the existing CCTV monitor

**AI on/off switch:** use AI Detection beneath each live camera tile. Off stops detection/capture for that camera and clears its boxes while video continues; On starts the model again and may take a few seconds to warm up. Saved photos remain available. Switch settings apply to all authorized viewers of that camera and survive bridge restarts in ignored `cctv-ai-settings.local`. `AI_ENABLED` sets the initial default when a camera has no saved setting. The private `CCTV_AI_SETTINGS_PATH` override can relocate this file for service deployments or isolated tests.

**Delete captured photos:** each history card includes Delete, which asks for confirmation and removes the photo and associated record. Pending local deletion also removes its retry metadata. Uploaded deletion is protected by the deployed migration `20261004070832_cctv_evidence_delete.sql` and the same camera assignment/permission rules as reading evidence. Storage and database removal are separate operations; if either fails, the page reports the failure and allows retry. The AI will continue suppressing the same visible pile after deleting its photo until its normal region-clear/cooldown conditions allow another event.

**Pending capture display:** Recent AI Detections now shows locally queued annotated snapshots even before Supabase uploads succeed. Cards include View Evidence and an upload-pending indicator. The page refreshes the history every 10 seconds while CCTV Monitoring is visible. Camera authorization is enforced for local evidence; cloud review actions become available after upload. Configure the private service-role key for durable Supabase synchronization, but it is no longer required merely to see a pending capture on the local CCTV workstation.

**Current interface update:** Possible Littering Review has been removed at the user's request, including its heuristic worker and local event endpoints. Live cameras and Recent AI Detections remain. Existing local evidence was retained. References to the legacy review queue in the original setup notes below describe the earlier implementation; `CCTV_EVENT_RETENTION_DAYS` is no longer used.

The Official Web keeps its existing CCTV grid, expanded viewer, and local possible-littering review queue. A separate **Recent AI Detections** area shows trash observations with evidence and Verify / Mark as False Detection / Resolve actions. Nothing automatically becomes an illegal-dumping report.

## Implementation and database

- `scripts/tapo-bridge.mjs`: existing FFmpeg camera bridge, now authenticates Supabase users and enforces camera assignments. Runs an independent AI subprocess per configured camera, with one inference request in flight. Feed FPS and inference FPS are independent.
- `scripts/cctv-ai.mjs`: validated configuration, RLS-backed authorization and durable evidence upload queue.
- `ai/garbage_detector.py`, `ai/event_tracker.py`: YOLO11 TorchScript inference, pixel-coordinate boxes, spatial confirmation, persistent-region suppression and annotated evidence.
- `public/official.html`, `public/official-cctv.js`: existing portal integration, authenticated JPEG feed requests, SVG boxes with the same contain scaling as the image, scoped Supabase history and review actions.
- `src/integrations/supabase/types.ts`: matching types for the three new tables.
- `supabase/migrations/20261004062329_ai_garbage_detection.sql`: `cctv_cameras`, `cctv_camera_officials`, `ai_garbage_detections`, review metadata trigger, indexes, RLS, column-restricted review grants and private `cctv-evidence` Storage bucket. No modifications to resident `reports` or their evidence bucket.
- `.env.cctv.example`, `.gitignore`, this guide, `PROJECT_CONTEXT.md`, `ARCHITECTURE.md`, and focused tests.
- Tests: `ai/test_event_tracker.py`, `ai/smoke_test.py`, `tests/cctv-ai.test.mjs`, `tests/cctv-ai-browser.test.mjs`, `supabase/tests/cctv-ai.test.mjs`. The browser test uses the ignored `.tmp-cctv-browser-tests` Playwright harness installed during verification.

The supplied model has been copied to `ai/models/eco-aidetection.torchscript`, outside public assets and ignored by Git. Its embedded metadata says Ultralytics 8.4.172, YOLO11n, detect, class 0 `trash`, fixed input 640×640, no embedded NMS. Ultralytics performs preprocessing, box scaling and NMS.

## 1. Install dependencies

Use Node.js 22+ (the existing bridge uses `--env-file`), FFmpeg on PATH and Python 3.11. From the project root, on Windows:

```powershell
npm install
python -m venv ai/.venv
ai/.venv/Scripts/python.exe -m pip install -r ai/requirements.txt
Copy-Item .env.cctv.example .env.cctv.local
```

If `.env.cctv.local` already exists, edit it; do not overwrite existing camera credentials. On Linux use `ai/.venv/bin/python` for installation and `PYTHON_BIN`. The Python requirements pin the model runtime versions. For GPU deployment, install a matching PyTorch CUDA build and set `AI_DEVICE=0`; begin with CPU for a local test.

## 2. Apply the migration and provision cameras

Review and apply the migration through your normal Supabase deployment process. If using the CLI, first inspect `supabase db push --help` and its dry-run option for your installed version. The migration was prepared locally; it was **not applied to a hosted project** during implementation.

**Connection repair update (October 4):** the migration has now been applied to the configured project, Camera 1 is registered, and incoming video plus AI readiness were verified. Do not apply the same migration twice. The bridge now inherits Supabase settings from `.env` before applying `.env.cctv.local` overrides and automatically selects `ai/.venv` when `PYTHON_BIN` is absent. Officials still need an explicit camera assignment. Evidence persistence requires a server-only service-role key; the existing private camera environment currently has only the RTSP source configured.

Camera metadata intentionally contains no stream URL or password. Register each configured bridge ID (`cam-01` through `cam-06`) and assign only the officials authorized for that camera. Example SQL, run as an administrator in the Supabase SQL editor:

```sql
insert into public.cctv_cameras(id, name, location)
values ('cam-01', 'Barangay Hall', 'Calatagan Proper hall entrance');

insert into public.cctv_camera_officials(camera_id, user_id)
values ('cam-01', 'REPLACE_WITH_AUTHORIZED_OFFICIAL_UUID');
```

The official must have an active account, the `official` role and `cctv.view` permission, assigned through the existing Admin permission controls. Admins retain system-wide access. An assignment alone cannot grant CCTV access to a resident, collector or disabled account. No automatic assignment to every official is performed.

The repository has no barangay tenant key. Camera-specific assignments enforce the new feature's access scope without claiming that the rest of the application supports multiple barangays. Before assigning cameras across barangays, ensure those assignments reflect approved jurisdiction; broad tenant support still requires a separate architecture change.

## 3. Configure the private bridge environment

Put these in `.env.cctv.local`, never `public/`, `VITE_*` or `EXPO_PUBLIC_*`:

| Variable | Purpose / default |
| --- | --- |
| `SUPABASE_URL` | Same Supabase project as the existing portal |
| `SUPABASE_PUBLISHABLE_KEY` | Existing project publishable key, used for caller-scoped access checks |
| `SUPABASE_SERVICE_ROLE_KEY` | Server-only evidence upload/event persistence |
| `TAPO_RTSP_URL` | Camera 1 private RTSP URL |
| `TAPO_RTSP_URL_2` … `_6` | Additional private RTSP cameras |
| `CCTV_CAMERA_NAME_1` … `_6` | Bridge display names; match registered camera metadata |
| `PYTHON_BIN` | Windows: `ai/.venv/Scripts/python.exe` |
| `AI_MODEL_PATH` | `ai/models/eco-aidetection.torchscript` |
| `AI_ENABLED` | `true`; initial default, overridden by saved per-camera switch choices |
| `AI_DEVICE` | `cpu` |
| `AI_CONFIDENCE_THRESHOLD` | `0.40` |
| `AI_INFERENCE_FPS` | `1`; sample current frames at this maximum rate |
| `AI_MIN_CONFIRMED_FRAMES` | `3` consecutive spatially matched analyzed frames |
| `AI_EVENT_COOLDOWN_SECONDS` | `60`, per camera |
| `AI_CLEAR_FRAMES` | `5` missing analyzed frames before clearing a tracked region |
| `CCTV_STREAM_FPS` | `8`, independent of inference |
| `CCTV_ALLOWED_ORIGINS` | Existing local defaults on port 5173; add the actual portal origin when needed |
| `CCTV_BRIDGE_PORT` | Existing default `8099`; portal currently uses that port |
| `CCTV_EVENT_RETENTION_DAYS` | Existing optional retention for the legacy local queue |

The bridge validates configuration and fails closed if authentication or camera assignment lookup is unavailable. Caller authorization is cached for at most 15 seconds to avoid database operations per frame; changes to permissions/assignments take effect after that bound. Browser requests carry the session bearer token in headers, never query strings. The bridge remains bound to loopback.

## 4. Test a video or webcam, then connect CCTV

Before connecting actual CCTV, set an override for camera 1:

```dotenv
CCTV_VIDEO_FILE_1=D:/Videos/trash-test.mp4
```

The test video loops in real time. For a Windows webcam, list DirectShow device names using `ffmpeg -list_devices true -f dshow -i dummy`, then use:

```dotenv
CCTV_WEBCAM_1=video=Integrated Camera
```

On Linux use `CCTV_WEBCAM_1=/dev/video0`. A video override takes precedence over the webcam, which takes precedence over RTSP. Remove overrides when connecting the real camera. Set its RTSP credentials in `TAPO_RTSP_URL`, preserve the same camera ID and register its real location in Supabase.

Start the AI worker through the existing bridge command:

```powershell
npm run cctv:bridge
npm run dev
```

Sign in as the assigned official and open **CCTV Monitoring**. The model warms up before AI becomes Active. A camera may remain LIVE while AI is Offline. Hold visible trash in a stable region for at least three analyzed frames. Expect a confidence label and box, then one annotated evidence event. Keep the same pile visible past the cooldown: it should not repeatedly create events. Clear it for five analyzed frames and reintroduce it after cooldown to permit another event. Deduplication is spatial, not a guarantee of object identity; camera movement or a worker restart can produce a new event.

## 5. Verify Supabase persistence and authorization

```sql
select id, camera_id, confidence, detected_at, status, snapshot_path
from public.ai_garbage_detections
order by detected_at desc limit 20;
```

Confirm that `cctv-evidence/<camera_id>/<event_id>.jpg` exists in the private bucket and contains the boxes from the analyzed frame. The UI creates short-lived signed evidence URLs through the existing Supabase client and RLS. Verify updates status and database-authored reviewer/time fields; False Detection and Resolve do the same. Refreshing history retrieves those saved decisions.

Check access using an assigned official, an unassigned official, a resident, a collector and a disabled account. Only the authorized official (or admin through the backend) should see the camera/evidence. Revoke `cctv.view` or remove the assignment and verify access stops. Do not use a service-role client to test RLS because it bypasses those policies.

Confirmed events are first written to `cctv-ai-queue.local` as an annotated JPEG plus JSON. Uploads retry every 15 seconds with the same event UUID; retries cannot create duplicate rows or reset a review status. The UI exposes evidence sync `ready`, `retrying` or `not_configured`. Failed uploads do not interrupt the feed. Protect and monitor the spool disk: it holds private evidence and intentionally retains pending events until delivered. The legacy retention setting does not prune the new Supabase history; establish a separate approved evidence retention/cleanup policy before production.

## Verification commands

```powershell
python -m unittest discover -s ai -p 'test_*.py'
ai/.venv/Scripts/python.exe ai/smoke_test.py
# Optional positive sample supplied locally:
# ai/.venv/Scripts/python.exe ai/smoke_test.py --image D:/Photos/trash.jpg
node --test tests/cctv-ai.test.mjs tests/cctv-request-guard.test.mjs
node supabase/tests/cctv-ai.test.mjs
node tests/official-inline-syntax.test.mjs
npx tsc --noEmit
npm run build
```

The SQL test uses the repository's existing `.tmp-waste-db-test` PGlite harness and checks assignment scope, private evidence, all four roles, disabled/revoked access, review metadata and protected columns. Hosted Auth/Storage and real camera acceptance checks remain necessary.

Actual model smoke tests passed on a blank frame and an existing local CCTV snapshot, with no boxes above 0.40 on either input. These prove loading, preprocessing and the worker protocol, not positive trash detection accuracy. Confirmation/cooldown behavior and evidence retry are covered by separate deterministic tests. Desktop (1200px) and mobile (390px) mocked browser checks verify frame/overlay alignment, history/review, viewer, bearer headers and offline behavior. The broader existing test run passed 18 tests; four older browser tests could not start because their `.tmp-waste-browser-tests` Playwright harness is absent.

## Production deployment

Deploy the bridge and Python worker together on an access-controlled barangay workstation/edge host with network access to the cameras and Supabase. Install FFmpeg and the pinned Python environment, copy the model through your private deployment process, and run the bridge under Windows service supervision or systemd. Set the working directory to the application root, inject secrets through a private environment file/secret manager, persist the evidence spool, and monitor process health/disk usage. Start with one camera and measure CPU/inference latency before scaling to six independent workers; use an appropriate GPU host if needed.

For the current local deployment, the official's browser must run on that workstation because the portal connects to `127.0.0.1:8099`. A hosted HTTPS portal plus remote camera service requires an authenticated HTTPS reverse proxy, a configured non-secret bridge URL in the portal and matching origin rules; do not expose the loopback bridge or private RTSP URLs directly. Browser mixed-content/private-network rules must be tested for that deployment. This implementation does not claim remote production streaming is configured.

Runtime references: [Ultralytics prediction](https://docs.ultralytics.com/modes/predict/) and [Supabase Storage access control](https://supabase.com/docs/guides/storage/security/access-control).
