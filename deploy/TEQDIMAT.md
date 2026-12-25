# Təqdimat saytı: Render + Neon + Cloudinary

Pulsuz və kiçik quruluş, yalnız saytı göstərmək üçün. Real müştəri üçün: [YAYIM.md](YAYIM.md).

| Hissə | Harada | Nə üçün |
|---|---|---|
| Sayt və API | Render (Free) | bir ünvan: `https://....onrender.com` |
| Baza | Neon (Free) | Postgres |
| Şəkil, PDF, dərs faylları | Cloudinary (Free) | Render diski silinir, əsas nüsxə buradadır |

Şifrə və açarları yalnız Render-in öz səhifəsinə yaz. Koda, GitHub-a və söhbətə yazma.

## 1. Neon
1. neon.com-da qeydiyyatdan keç, yeni layihə aç: Postgres **17**, region **Frankfurt**.
2. **Connect** düyməsi, **Connection pooling-i söndür**, `postgresql://...` sətrini kopyala. Bu `DATABASE_URL`-dir.

## 2. Cloudinary
1. cloudinary.com-da qeydiyyatdan keç.
2. **Settings > API Keys** bölməsindən cloud name, key və secret-i götür, belə birləşdir: `cloudinary://KEY:SECRET@CLOUD_NAME`. Bu `CLOUDINARY_URL`-dir.

## 3. GitHub
Kod **private** repoda olmalıdır. `.env` ora düşmür (`.gitignore`).

## 4. Render
1. render.com-da GitHub ilə gir, **New > Blueprint**, repo-nu seç. Ayarlar `render.yaml`-dan oxunur.
2. `DATABASE_URL` və `CLOUDINARY_URL` soruşulacaq, yapışdır və təsdiqlə.
3. İlk yığım bir neçə dəqiqə çəkir. Bazanı və nümunə məlumatı özü yaradır.
4. Giriş: `admin@sehne.test`. Şifrə Render-də **Environment > SEED_PASSWORD** sətrindədir.

Kod dəyişəndə: **Manual Deploy > Deploy latest commit**.

## Təqdimat günü
- Sayt 15 dəqiqə istifadə olunmasa yatır, ilk açılış 1 dəqiqəyə yaxın çəkir. **5 dəqiqə əvvəl aç və açıq saxla.**
- Saytı saatlarla boş yerə açıq saxlama: baza limiti (ayda 100 CU-saat) yalnız sayt oyaq olanda xərclənir.
- Admin şifrəsini yalnız lazım olan adama ver.

## Bu versiyada fərqli olanlar
- `DEMO_SITE=true`: nümunə hesablar var, telefon kodu tələb olunmur, axtarış sistemlərinə düşmür. Real istifadədə yazılmamalıdır.
- **Məktub getmir.** Render-in pulsuz planı SMTP portlarını (Gmail də daxil) bağlayır. Lazım olsa: brevo.com-da hesab aç, göndərən ünvanı təsdiqlə, Render-də `BREVO_API_KEY` və `MAIL_FROM` (`Səhnə <unvan>`) yaz. Məktublar https ilə gedəcək.
- **Video dərs otağı bağlıdır.** Lazım olsa: livekit.io-da pulsuz Cloud layihəsi aç, Render-də `LIVEKIT_URL` (`wss://...livekit.cloud`), `LIVEKIT_API_KEY`, `LIVEKIT_API_SECRET` yaz, LiveKit-də webhook ünvanı: `https://SAYT/api/v1/lessons/webhook`. Sonra yenidən deploy et.
- Fayl 8 MB-lıq hissələrlə saxlanır, çünki Cloudinary-nin pulsuz planında bir faylın həddi 10 MB-dır.
- `scripts/backup.mjs` Cloudinary-dəki faylları yox, yalnız `MEDIA_DIR`-i götürür.
