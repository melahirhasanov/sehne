# Səhnə

Tədbir və kurs platforması. Tam tapşırıq [PROMPT.md](PROMPT.md)-dədir, texniki seçimlər [DECISIONS.md](DECISIONS.md)-də, dizayn qaydaları [DESIGN.md](DESIGN.md)-dədir.

## İşə salmaq

Lazımdır: Node.js 22.12 və ya yeni.

```
npx pnpm install
npx pnpm dev
```

İkinci əmr `.env` faylını yaradır, bazanı qaldırır, miqrasiyanı işlədir, sonra API və saytı açır.

| Nə | Ünvan |
|---|---|
| Sayt | http://localhost:3000 |
| Komponentlər | http://localhost:3000/dizayn |
| API sənədi | http://localhost:4000/api/docs |

Windows-da Docker lazım deyil: Postgres layihənin içindən işləyir, məlumat `.data/pg` qovluğundadır. Mac və Linux-da əvvəl `npx pnpm services` işlət (Docker tələb olunur).

## Hesablar

Lokalda hər rol üçün nümunə hesab yaranır. Şifrə hamısında eynidir: `.env` faylında `SEED_PASSWORD`.

| Rol | E-poçt | Ünvan |
|---|---|---|
| Super admin | super@sehne.test | `/admin` |
| Admin | admin@sehne.test | `/admin` |
| Tədbir meneceri | tedbir@sehne.test | `/admin/tedbirler` |
| Girişdə yoxlayan | giris@sehne.test | `/admin/giris`, `/admin/imza` |
| Maliyyə | maliyye@sehne.test | `/admin/sifarisler` |
| Kurs meneceri | kurs@sehne.test | `/admin/kurslar` |
| Müəllim | muellim@sehne.test | `/muellim` |
| Şagird | sagird@sehne.test | `/sagird` |
| Valideyn | valideyn@sehne.test | `/valideyn` |

Digər işçi rolları: [seed.ts](apps/api/prisma/seed.ts). Məktublar lokalda göndərilmir, `.data/mail` qovluğuna fayl kimi yazılır.

Serverə çıxarmaq: [deploy/YAYIM.md](deploy/YAYIM.md). Pulsuz təqdimat saytı: [deploy/TEQDIMAT.md](deploy/TEQDIMAT.md).

## Tədbirlər

Tədbir, qonaq, məkan və tiplər `/admin`-dən idarə olunur, dərc olunan tədbir `/tedbirler`-də görünür. Baza boş olanda uydurma nümunələr yaranır. Yüklənən şəkillər `.data/media` qovluğundadır, serverdə `MEDIA_DIR` qalıcı disk olmalı və ehtiyat nüsxəyə düşməlidir. Sayt işə düşəndə `WEB_ORIGIN` real domen olmalıdır: axtarış sistemləri və paylaşım linkləri ondan qurulur.

Açıq saytın mətnləri `apps/web/messages/site`-dadır, üç fayl eyni açarlarla dolmalıdır (testlə yoxlanır).

## Bilet və ödəniş

Satış tədbirin səhifəsində "Biletlər və satış" düyməsindən qurulur. Nümunə tədbirlərdə satış hazırdır, promo kod `SEHNE20` "Küləyin yaddaşı" üçündür.

Ödəniş sınaq rejimindədir, kartdan pul çıxmır. Forma hazır doldurulub, üç kart tanınır:

| Kart | Nəticə |
|---|---|
| 4242 4242 4242 4242 | Ödəniş alınır |
| 4000 0000 0000 0002 | Bank rədd edir |
| 4000 0000 0000 9995 | Balans çatmır |

Bilet məktubu və PDF `.data/mail` qovluğuna düşür. Skaner `/admin/giris`-dədir. Telefonun kamerası yalnız https ünvanda açılır, ona görə lokalda kompüterin kamerası ilə və ya kodu əl ilə yazmaqla sına. Serverdə `TICKET_SECRET` təsadüfi olmalı və dəyişməməlidir: dəyişsə, satılmış biletlər işləməz.

## İmza günü, arxiv və müraciətlər

Üçü də tədbirin admin səhifəsindən və ya menyudan açılır, nümunələr hazırdır.

| Nə | Admində | Saytda |
|---|---|---|
| İmza vaxtları | tədbirdə "İmza vaxtları" | bilet alanda və biletin səhifəsində |
| Növbə | `/admin/imza` | `/tedbirler/<ünvan>/ekran` (böyük ekran, nümunə: `kuleyin-yaddasi`) |
| Arxiv | bitmiş tədbirdə "Arxiv" | `/arxiv` |
| Tədbir müraciəti | `/admin/sorgular` | `/tedbir-teskil-et` |

Növbə WebSocket ilə yenilənir (`/api/live`). Serverin qarşısında nginx varsa, bu ünvan üçün `Upgrade` başlığını ötürməlidir. Ötürməsə, növbə 10 saniyədən bir yenilənir.

## Kurslar

Nümunə kursda bir qrup, iki şagird, keçmiş dərslər və qiymətlər var.

- **Admin** (`/admin/kurslar`): kurs, qrup, həftəlik cədvəl, müəllim, şagird siyahısı, jurnala baxış.
- **Müəllim** (`/muellim`): lent, dərs və davamiyyət, material, tapşırıq, yoxlama, jurnal (Excel, PDF), sinif kodu, qiymətləndirmə qaydası.
- **Şagird** (`/sagird`): görüləsi işlər, təhvil, rəy, qiymətin necə hesablandığı.
- **Valideyn** (`/valideyn`): yalnız öz övladının qiymətləri, davamiyyəti və dərsləri.
- **Sinif kodu** (`/qosul`): hesabı olmayan şagird kodla qoşulur, şifrə linki e-poçtuna gedir.

## Quiz və imtahan

Nümunə qrupda 11 suallıq bank, sərbəst quiz, imtahan və canlı quiz var.

- **Sual bankı** (`/muellim/suallar`): 12 sual tipi, düstur (`$\frac{1}{2}$`), şəkil və səs, mövzu, çətinlik, etiket, Excel idxalı (şablon orada yüklənir).
- **Quiz yaratmaq:** qrup, "Tapşırıqlar", "Quiz və ya imtahan yarat". Üç rejim: canlı, sərbəst, imtahan.
- **Canlı quiz:** quizin səhifəsində "Canlı quizi aç". Şagird öz kabinetindən qoşulur.
- **Nəticələr:** yoxlama, nəzarət jurnalı, bir şagirdə əlavə vaxt və cəhd, analiz. Bal jurnala özü düşür.

## Video dərs və davamiyyət

Video server LiveKit-dir. `npx pnpm dev` onu `.data/livekit/livekit-server.exe` faylından özü açır (proqram: https://github.com/livekit/livekit/releases). Fayl yoxdursa, sayt işləyir, yalnız dərs otağı açılmır.

- **Müəllim:** dərsin səhifəsində "Dərs otağını aç" (dərsə 30 dəqiqə qalmış açılır). İçəridə çat, lövhə, ekran, quiz, sorğu, kiçik qruplar, yazı və qapı ayarları var.
- **Şagird:** kabinetdə və ya dərsin səhifəsində "Dərsə qoşul". Müəllim açana qədər qapıda gözləyir.
- **Davamiyyət:** otaq bağlananda sayt hər şagird üçün təklif verir, müəllim yoxlayıb yazır. Hədlər qrupun "Qiymətləndirmə" bölməsindədir.
- **QR:** əyani dərsdə "QR ilə davamiyyət". Kodu telefon öz kamerası ilə açır, ona görə telefon saytın ünvanını görməlidir. `localhost` telefonda açılmır.
- **Yazı:** Chrome və ya Edge-də, müəllimin kompüterində aparılır. Fayl `MEDIA_DIR/recordings` qovluğundadır. Valideyn razılığını `/valideyn`-də verir.

Sınaq üçün üç ayrı brauzer pəncərəsi aç (biri adi, biri gizli, biri başqa brauzer): müəllim, sagird@ və sagird2@.

Serverdə `LIVEKIT_URL` `wss://` ünvanı, açar və sirr LiveKit-in öz ayarı ilə eyni olmalıdır. LiveKit-in webhook ünvanı: `<API>/api/v1/lessons/webhook`. Kamera yalnız https saytda açılır. Lokal video server yalnız bu kompüter üçündür.

## Canlı sual, görüş, sertifikat

| Nə | Harada idarə olunur | Kim görür |
|---|---|---|
| Canlı sual və səsvermə | tədbirdə "Canlı sual və səsvermə" | `/tedbirler/<ünvan>/canli` (girişsiz), böyük ekran: `/canli/ekran` |
| Onlayn görüş | `/admin/gorusler` və ya onlayn tədbirin öz səhifəsi | linki alan hər kəs, hesabsız |
| Tədbir sertifikatı | tədbirdə "Canlı sual və səsvermə", "İştirak sertifikatı" | gələnlərə e-poçtla |
| Kurs sertifikatı və diplomu | kursda "Saytdakı səhifə" (hədlər), qrupda "Sertifikatlar" | `/hesab`, yoxlama: `/sertifikat` |
| Açıq kurs səhifəsi | kursda "Saytdakı səhifə" | `/kurslar` |
| Qonaq istəkləri | `/admin/istekler` | `/kimi-gormek-isteyirsen` |

## Pul, bildiriş, sayt mətni

- **Kurs haqqı:** qrupda "Kurs haqqı". Hesab hər ay özü yaranır, şagird və valideyn `/odenisler` səhifəsində ödəyir. Nağd ödənişi mühasib `/admin/maliyye/hesablar`-da yazır.
- **Maliyyə və hesabatlar:** `/admin/maliyye`, `/admin/hesabatlar`, hər ikisi Excel ilə endirilir.
- **Bildirişlər:** `/bildirisler`. Elan göndərmək: `/admin/elanlar`.
- **Ana səhifə, digər səhifələr, əlaqə və təmir rejimi:** `/admin/ana-sehife`, `/admin/sehifeler`, `/admin/sayt`.
- **Səbət:** `/admin/sebet`, silinənlər 30 gün qalır.

## Yoxlamaq

API testləri ayrıca `sehne_test` bazasında işləyir. Əvvəl `npx pnpm dev` və ya `npx pnpm db` açıq olmalıdır.

```
npx pnpm lint
npx pnpm typecheck
npx pnpm test
npx pnpm build
npx pnpm e2e
```

`e2e` hazır yığımı brauzerdə yoxlayır (Windows-da Edge, başqa sistemdə əvvəl `npx playwright install chromium`): bilet və ödəniş, girişdə skan, tapşırıq və qiymət, quiz, tədbirin dərci, hesabın silinməsi, 34 səhifədə əlçatanlıq (WCAG 2.2 AA, açıq və tünd rejim, 320 px-ə qədər). Hər dəfə öz `sehne_e2e` bazasını sıfırdan qurur, sənin məlumatına toxunmur, açıq saytla eyni vaxtda işləyə bilər.

## Ehtiyat nüsxə və şəxsi məlumat

- **Nüsxə:** `node scripts/backup.mjs`, **bərpa:** `node scripts/restore.mjs <qovluq> <yeni baza> <yeni fayl qovluğu>`. `pg_dump` 17 lazımdır, PATH-da deyilsə, `PG_BIN` ilə qovluğunu göstər.
- **Məlumatın surəti:** hər kəs `/hesab` səhifəsindən öz məlumatını endirir, valideyn uşağınınkını da.
- **Hesabın silinməsi:** super admin istifadəçinin səhifəsindən edir. Geri qayıtmır, ödəniş qeydləri adsız qalır.

3D səhnə dəyişəndə statik şəkilləri yenilə: sayt işləyərkən `npx pnpm --filter @sehne/web posters` (Edge brauzeri lazımdır). Səhnələrin hamısı `/dizayn` səhifəsindədir.

3D-nin sürətini ölçmək üçün istehsal yığımını işlət, sonra `npx pnpm --filter @sehne/web measure`. Dev rejimində rəqəmlər düzgün olmur.
