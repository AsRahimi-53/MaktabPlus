# د MaktabPlus (مکتب پلس) د ډسکټاپ اپلیکېشن جوړولو لارښود (GitHub Actions)

دا پروژه په بشپړه توګه د **Electron** ډسکټاپ اپلیکېشن او **GitHub Actions** اتومات جوړولو لپاره چمتو شوې ده.

---

## ۱. څه شی چمتو شوي دي؟
- `electron/main.cjs` او `electron/preload.cjs`: د ډسکټاپ اصلي کړکۍ، بشپړ افلاین محلي سرور، او خوندي اړیکه.
- `electron-builder.json`: د وینډوز (`Setup .exe`)، لینکس (`AppImage` او `deb`)، او مک (`dmg`) د انسټالرانو تنظیمات.
- `.github/workflows/build-desktop.yml`: د GitHub Actions کاري بهیر (Workflow) چې په اتومات ډول کوډ چک کوي، د `.exe` فایل سلامتیا (PE Header او SHA-256) تاییدوي، او د ډاونلوډ لپاره فایل چمتو کوي.

---

## ۲. په GitHub کې د پروژې خپرول
```bash
git add .
git commit -m "Fix Windows desktop workflow to match Setup installer target"
git push origin main
```

---

## ۳. د `.exe` فایل ترټولو خوندي ډاونلوډ طریقه (پرته له ZIP!)
کله چې build پای ته ورسېږي:
1. د خپل GitHub Repository ښي اړخ ته د **Releases** برخې ته لاړ شئ.
2. پر **MaktabPlus Desktop (Latest Build)** کلیک وکړئ.
3. هلته مستقیم `.exe` فایل پروت دی (**پرته له ZIP** او که انټرنېټ پرې شي بیرته له هماغه ځایه Resume کېږي):
   - `MaktabPlus-Setup-1.0.0.exe` (بشپړ انسټالر چې په Desktop او Start Menu کې شارټ‌کټ جوړوي).

---

## ۴. له Actions Artifacts څخه ډاونلوډول (دوهمه لاره)
که له **Actions -> Build MaktabPlus Desktop -> Artifacts** څخه ډاونلوډ کوئ، فایل پرته له دوه ځلي کمپرس (`compression-level: 0`) څخه اپلوډ کېږي:
- `MaktabPlus-Setup-Windows`

---

## ۵. که بیا هم `CRC failed` یا `NSIS Error` راغی؟
- دا تېروتنه د **نا بشپړ ډاونلوډ** له امله راځي (د انټرنېټ د پرې کېدو له کبله). فایل بیا له **Releases** څخه مستقیم ډاونلوډ کړئ.
- د ZIP خلاصولو لپاره د وینډوز خپل **Extract All** یا نوی **7-Zip** وکاروئ (زوړ WinRAR کله ناکله له لویو ZIP64 فایلونو سره ستونزه کوي).
- د فایل سلامتیا په Windows CMD کې له `SHA256SUMS.txt` سره پرتله کولای شئ:
  ```cmd
  certutil -hashfile MaktabPlus-Setup-1.0.0.exe SHA256
  ```

> **یادونه:** کله چې `.exe` په وینډوز کې خلاصوئ، که د Windows SmartScreen خبرداری راغی (ځکه اپلیکېشن تجارتي ډیجیټل امضا نلري)، پر **More info** او بیا **Run anyway** کلیک وکړئ.
