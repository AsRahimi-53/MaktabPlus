# د MaktabPlus (مکتب پلس) د ډسکټاپ اپلیکېشن جوړولو لارښود (GitHub Actions)

دا پروژه په بشپړه توګه د **Electron** ډسکټاپ اپلیکېشن او **GitHub Actions** اتومات جوړولو لپاره چمتو شوې ده.

---

## ۱. څه شی چمتو شوي دي؟
- `electron/main.cjs` او `electron/preload.cjs`: د ډسکټاپ اصلي کړکۍ، بشپړ افلاین محلي سرور، او خوندي اړیکه.
- `electron-builder.json`: د وینډوز (`Setup .exe` او `Portable .exe`)، لینکس (`AppImage` او `deb`)، او مک (`dmg`) د انسټالرانو تنظیمات.
- `.github/workflows/build-desktop.yml`: د GitHub Actions کاري بهیر (Workflow) چې په اتومات ډول کوډ چک کوي او ډسکټاپ انسټالران جوړوي.

---

## ۲. په GitHub کې د پروژې خپرول (لومړی ځل)
۱. په خپل GitHub اکاونټ کې یو نوی Repository (مثلاً `maktabplus-desktop`) جوړ کړئ.
۲. دا ټوله پروژه (د `.github`، `electron` او `electron-builder.json` په ګډون) خپل GitHub Repository ته **Push / Upload** کړئ:
   ```bash
   git init
   git add .
   git commit -m "Prepare MaktabPlus desktop build"
   git branch -M main
   git remote add origin https://github.com/<ستاسو-کارن-نوم>/maktabplus-desktop.git
   git push -u origin main
   ```

---

## ۳. د ډسکټاپ فایل (`.exe`) جوړول او ډاونلوډول
کله چې کوډ `main` برانچ ته Push شي، GitHub Actions په خپله کار پیل کوي:

1. په GitHub کې د خپل Repository پاڼه خلاصه کړئ او د **Actions** ټب ته لاړ شئ.
2. هلته به د **Build MaktabPlus Desktop** تر سرلیک لاندې روان بهیر ووینئ (شاوخوا ۳–۵ دقیقې وخت نیسي).
   - که غواړئ په لاسي ډول یې چالان کړئ: **Build MaktabPlus Desktop** -> **Run workflow** کلیک کړئ او مطلوب سیستم (`windows` یا `all`) وټاکئ.
3. کله چې شنه نښه (✓) راغله، پر همدې رن کلیک وکړئ او لاندې د **Artifacts** برخې ته راشئ.
4. پر **MaktabPlus-Windows** کلیک وکړئ ترڅو زپ فایل ډاونلوډ شي. دننه پکې دوه فایلونه شته:
   - `MaktabPlus-Setup-1.0.0.exe` (د کمپیوټر لپاره بشپړ انسټالر چې په Desktop او Start Menu کې شارټ‌کټ جوړوي).
   - `MaktabPlus-Portable-1.0.0.exe` (بې له انسټال څخه مستقیم چالانېدونکی فایل).

---

## ۴. د رسمي Release جوړول (اختیاري — د نسخو لپاره)
که غواړئ د خپرېدو لپاره رسمي نسخه (**Release**) جوړه شي ترڅو د وینډوز، لینکس او مک ټول فایلونه پکې یو ځای پراته وي:
```bash
git tag v1.0.0
git push origin v1.0.0
```
له دې وروسته به ستاسو د Repository په **Releases** برخه کې په اتومات ډول ټول انسټالران خپاره شي.

> **یادونه:** د لومړي ځل لپاره د دې فایلونو د جوړولو پر مهال کله چې `.exe` په وینډوز کې خلاصوئ، که د Windows SmartScreen خبرداری راغی (ځکه اپلیکېشن تجارتي دیجیتال امضا نلري)، پر **More info** او بیا **Run anyway** کلیک وکړئ.
