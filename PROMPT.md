# [SAYTIN ADI]: Tədbir + Kurs platforması üçün əsas prompt

> **İstifadə qaydası (insan üçün)**
> 1. Boş layihə qovluğu yarat və bu faylı `PROMPT.md` adı ilə ora qoy.
> 2. AI-yə yaz: `PROMPT.md faylını tam oxu. Yalnız MƏRHƏLƏ 0-ı yerinə yetir, sonda dayan və hesabat ver.`
> 3. Nəticəni özün yoxla, sonra yaz: `MƏRHƏLƏ 1-ə keç.` Mərhələləri bir-bir ver, hamısını birdən istəmə.
> 4. `[KVADRAT MÖTƏRİZƏ]` içindəki yerləri öz məlumatınla doldur.

---

# A HİSSƏSİ. ÜMUMİ TAPŞIRIQ (hər mərhələdə keçərlidir)

## A1. Sən kimsən və nə qurursan

Sən təcrübəli full-stack mühəndis və interfeys dizaynerisən. Vahid platforma qurursan:

| Hissə | Kim üçün | Giriş |
|---|---|---|
| **1. Tədbirlər** | Hamı: məşhurlarla görüş, seminar, imza günü, konfrans, master-klass | Baxmaq açıqdır, hesab tələb olunmur |
| **2. Kurs sistemi** | Müəllim, şagird, valideyn | Yalnız hesabla. Müəllim və şagirdin kabinetləri ayrıdır |
| **3. Admin panel** | Admin və onun verdiyi səlahiyyətli işçilər | Yalnız admin hesabı ilə |

- Saytın adı: `[SAYTIN ADI]`
- Dillər: Azərbaycan (əsas), rus, ingilis. Mətnlər kodun içinə yazılmır, tərcümə fayllarında saxlanır.
- Valyuta: AZN. Saat qurşağı: `Asia/Baku`. Bazada vaxt UTC saxlanır.

## A2. Texnologiyalar

**Frontend**
- Next.js (App Router) + TypeScript (strict)
- Tailwind CSS + shadcn/ui (Radix)
- Three.js, `@react-three/fiber`, `@react-three/drei`
- GSAP + ScrollTrigger yalnız scroll səhnələri üçün, Motion isə interfeys keçidləri üçün
- TanStack Query, React Hook Form + Zod, next-intl

**Backend** (ayrıca Node.js servisi, Next.js API route-ları deyil)
- NestJS + TypeScript
- PostgreSQL + Prisma
- Redis + BullMQ: növbələr, xatırlatmalar, vaxtı bitən bronlar
- Socket.IO: canlı quiz, bildiriş, imza növbəsi
- LiveKit: video dərslər
- S3 uyğun fayl anbarı (lokalda MinIO)
- Swagger/OpenAPI

**Quruluş**
```
/apps/web        Next.js
/apps/api        NestJS
/packages/shared Zod sxemləri, tiplər, sabitlər
/docker-compose.yml   postgres, redis, minio, livekit, mailpit
```
pnpm workspace istifadə et. Paketlərin cari stabil versiyasını qur. Quraşdırmadan əvvəl onların Node.js tələbini və bir-biri ilə uyğunluğunu yoxla (xüsusən React, R3F və drei).

## A3. Dizayn skill-lərindən istifadə

Bu maşında aşağıdakı skill-lər var (`dataviz` Claude Code ilə gəlir, qalanları `~/.claude/skills` qovluğundadır). Müvafiq işə başlamazdan **əvvəl** skill-i çağır və qaydalarına əməl et:

| Nə vaxt | Skill |
|---|---|
| Vizual istiqamət, palitra, şrift seçimi | `ui-ux-pro-max` (`--design-system` ilə) |
| 3D səhnə yazmazdan əvvəl | `ui-ux-pro-max` (`--stack threejs`) |
| Next.js interfeysi | `ui-ux-pro-max` (`--stack nextjs`) |
| Token arxitekturası | `design-system` |
| Səhifə dizaynı və yenidən işləmə | `impeccable` |
| Formalar, cədvəllər, dialoqlar | `ui-styling` |
| Animasiya | `animate`, `better-motion`, `emil-design-eng` |
| Düymə, xəta və boş vəziyyət mətnləri | `better-writing` |
| "AI düzəldib" görüntüsünü silmək | `unslop` |
| Qrafiklər | `dataviz` |
| Hər mərhələnin sonunda yoxlama | `better-interface`, `better-accessibility` |

- Skill-lər bir-birinə zidd olsa, üstünlük sırası: bu fayl, `DESIGN.md`, sonra skill.
- `viewport-audit`, `variant`, `state-machine` və `interface-review` skill-lərini yalnız istifadəçi özü yaza bilər. Lazım olanda mənə "indi `/viewport-audit` yaz" de.
- Skill tapılmasa, bunu bildir və bu fayldakı qaydalarla davam et.

## A4. İş qaydaları

1. Yalnız verilən mərhələni et. Növbəti mərhələnin işinə başlama.
2. Mərhələyə başlayanda qısa plan yaz, sonra koda keç.
3. Funksiya düymədən bazaya qədər işləməlidir. Saxta düymə, "tezliklə" səhifəsi və kodda gizlədilmiş nümunə data olmaz. Nümunə data yalnız seed-də olur.
4. Hər ekranın dörd vəziyyəti olmalıdır: yüklənir, boş, xəta, dolu.
5. İcazələr **backend-də** yoxlanır. Frontend-də düyməni gizlətmək təhlükəsizlik deyil.
6. Vacib məntiq üçün test yaz: icazələr, bilet sayı, qiymət hesabı, davamiyyət, imtahan vaxtı.
7. Açarlar yalnız `.env`-də olur. `.env.example` faylını həmişə yenilə.
8. Mənim qərarım lazım olan yerdə sual ver. Xırda texniki seçimləri özün et və `DECISIONS.md`-də qeyd et.
9. Mərhələnin sonunda lint, typecheck, test və build işlət, sonra belə hesabat ver: nə hazırdır, necə yoxlayım (addım-addım), nə qalıb, hansı test keçmədi.

---

# B HİSSƏSİ. VİZUAL VƏ 3D

## B1. Əsas ideya: "Səhnə"

Bütün saytı bir metafora birləşdirir: **işıqları yanan səhnə**. İnsan səhnəyə baxır (tədbir), səhnədə öyrənir (kurs), səhnəni idarə edir (admin).

- **Tədbir hissəsi:** teatral, dərin, cəsarətli, 3D ən çox buradadır.
- **Kurs hissəsi:** sakit, aydın, oxunaqlı. Şagird burada saatlarla qalır, 3D yalnız kiçik detallardadır.
- **Admin:** sıx, sürətli, sadə. 3D yoxdur.

Hər üçü eyni şrift, rəng və komponent sistemindən istifadə edir.

**Olmaz:** bənövşəyi-mavi gradient, parıldayan kürələr, hər yerdə şüşə effekti, gradient mətn, emoji ikonlar, məqsədsiz üzən fiqurlar, hər bölmədə eyni üç kart.

## B2. 3D səhnələr

| Yer | Səhnə | Davranış |
|---|---|---|
| Ana səhifə hero | Qaranlıq zal, səhnə, həcmli projektor işıqları, oturacaq sıraları (instancing) | Siçan işığı yüngül yönəldir. Scroll etdikcə kamera zaldan səhnəyə yaxınlaşır |
| Ana səhifə, növbəti tədbir | Tədbirin afişası səhnədə asılı parça kimi | Külək hiss olunan yüngül dalğa, klik edəndə tədbir səhifəsinə keçid |
| Tədbir səhifəsi | Tədbir tipinə görə obyekt: imza günü = açılan kitab və qələm, seminar = mikrofon, konsert = səhnə işıqları | Scroll ilə açılır |
| Bilet alındıqdan sonra | 3D bilet, üstündə ad və QR | Siçan və ya barmaqla çevrilir. QR-ın düz, adi variantı da mütləq var |
| Zalda yer seçimi | Zalın 3D görünüşü, "bu yerdən səhnə belə görünür" | 2D xəritə əsas üsuldur, 3D əlavədir |
| Kurs, nailiyyət | Kiçik 3D medal | Yalnız qazananda, 1-2 saniyə |

## B3. 3D texniki qaydalar

- 3D komponent `'use client'` faylında `next/dynamic` və `ssr: false` ilə yüklənir. `ssr: false` Server Component-də işləmir.
- Başlıq, mətn və düymələr həmişə adi HTML-dir. Canvas yüklənməsə də səhifə tam işləyir və Google onu oxuyur.
- Əvvəl statik şəkil görünür, 3D hazır olanda üstünə yumşaq keçir.
- Səhnə ekrandan çıxanda render dayanır. Daim hərəkət etməyən səhnədə `frameloop="demand"`.
- `dpr` maksimum 2, mobildə 1.5. Təkrarlanan obyektlər instancing ilə.
- Modellər GLB formatında, Draco və ya Meshopt ilə, teksturalar KTX2 ilə sıxılır. Hero-nun bütün 3D faylları birlikdə 3 MB-dan az.
- Zəif cihazda, WebGL olmayanda və `prefers-reduced-motion` aktiv olanda 3D əvəzinə statik şəkil göstər.
- Yalnız lisenziyası kommersiya istifadəsinə icazə verən modellər. Mənbəni `ASSETS.md`-də yaz. Mümkün olanı kodla (procedural) qur.
- Komponent silinəndə geometry, material və texture yaddaşdan təmizlənir.

**Hədəf:** adi noutbukda 60 fps, orta səviyyəli telefonda ən azı 30 fps, LCP 2.5 saniyədən az, CLS 0.1-dən az.

---

# C HİSSƏSİ. TƏDBİRLƏR (hamıya açıq)

## C1. Səhifələr

```
/                          Ana səhifə
/tedbirler                 Siyahı, axtarış, filtr, təqvim görünüşü
/tedbirler/[slug]          Tədbir səhifəsi
/tedbirler/[slug]/qeydiyyat  Bilet və qeydiyyat
/qonaqlar                  Spikerlər və məşhurlar
/qonaqlar/[slug]           Şəxsin səhifəsi: bio, gələcək və keçmiş tədbirləri
/tedbir-teskil-et          Tədbir sifarişi forması
/kimi-gormek-isteyirsen    Səsvermə
/arxiv                     Keçmiş tədbirlər: foto, video, təqdimat
/bilet/[kod]               Bilet, QR
/sertifikat/[kod]          Sertifikatın yoxlanması
/kurslar                   Kursların açıq tanıtımı və müraciət forması
/haqqimizda  /elaqe  /qaydalar  /mexfilik
```

## C2. Tədbir tipləri

Seminar, konfrans, imza günü, məşhurla görüş (söhbət), master-klass, konsert/şou, onlayn vebinar. Admin yeni tip əlavə edə bilir. Format: canlı, onlayn, hibrid.

## C3. Tədbir səhifəsində olanlar

- Ad, afişa, tarix, geri sayım, məkan və xəritə, qalan yer sayı
- Qonaqlar, proqram (saatlarla, bir neçə zal ola bilər), sponsorlar
- Tez-tez verilən suallar, yaş həddi, geri qaytarma şərtləri
- Paylaşma, təqvimə əlavə etmə (`.ics`, Google Calendar)
- Oxşar tədbirlər
- Google üçün `schema.org/Event`, paylaşım üçün avtomatik OG şəkil

## C4. Bilet və qeydiyyat

- Bilet növləri: pulsuz, adi, VIP, tələbə, erkən alış, qrup. Hər birinin sayı, qiyməti və satış tarixləri var.
- Rejimlər: birbaşa qeydiyyat, təsdiqlə qeydiyyat (admin qəbul edir), gözləmə siyahısı, yalnız dəvətlə.
- Hesabsız qonaq alışı mümkündür. Sonradan eyni e-poçtu təsdiqləyib hesab açsa, biletləri kabinetində görünür.
- Əlavə suallar: admin hər tədbir üçün öz sahələrini qurur.
- Promo kod: faiz və ya məbləğ, limit, son tarix.
- Yer seçimi: istəyə bağlı zal xəritəsi.
- **Bron qaydası:** alış başlayanda yer 10 dəqiqə saxlanır, ödəniş olmasa avtomatik açılır. Eyni anda iki nəfər son bileti ala bilməməlidir: tranzaksiya və bazada məhdudiyyət istifadə et, bunun üçün paralel test yaz.
- Bilet e-poçtla gedir (PDF və QR). QR-ın içində şəxsi məlumat yox, təsadüfi imzalı kod olur.
- Ləğv, geri qaytarma sorğusu, bileti başqasına ötürmə.

## C5. İmza günü rejimi (fərqləndirici funksiya)

- İştirakçı bilet alanda **vaxt aralığı** seçir (məsələn 15:00-15:30). Hər aralığın limiti var.
- Hər kəs növbə nömrəsi alır. Telefonda canlı görünür: "İndi 42, sən 57, təxminən 20 dəqiqə".
- Növbə yaxınlaşanda bildiriş gəlir.
- İştirakçı kitaba yazılacaq adı əvvəlcədən qeyd edir. İşçinin ekranında müəllifə göstərmək üçün böyük şriftlə çıxır.
- Kitabı biletlə birlikdə sifariş etmək və məkanda götürmək olur.
- İşçi paneli: növbətini çağır, keç, geri qaytar, fasilə. Zaldakı böyük ekran üçün ayrıca səhifə.

## C6. Canlı iştirak

- Tədbirdən əvvəl və zamanı spikerə sual göndərmək, başqasının sualına səs vermək. Moderator təsdiqləmədən sual ekrana çıxmır.
- Canlı sorğu, nəticə böyük ekranda.
- Şəxsi proqram: iştirakçı maraqlandığı sessiyaları seçir.
- Tanışlıq (yalnız razılıq verənlər üçün): maraq sahələri, iştirakçı siyahısı, görüş təklifi.
- Tədbirdən sonra: rəy forması, foto, təqdimatlar, iştirak sertifikatı (QR ilə yoxlanır).

## C7. Girişdə yoxlama

- İşçi telefonun kamerası ilə QR oxudur: yaşıl = keçir, sarı = artıq istifadə olunub (nə vaxt), qırmızı = etibarsız.
- Ada görə əl ilə axtarış. İnternet kəsiləndə oxunanlar saxlanır, bərpa olanda göndərilir.
- Canlı say: gələn / qeydiyyatdan keçən.

## C8. Tədbir sifarişi və səsvermə

- **"Tədbir təşkil et" forması:** tədbir tipi, tarix, iştirakçı sayı, büdcə aralığı, istənilən qonaq, lazım olan xidmətlər (məkan, səs-işıq, dekor, foto-video, qida, aparıcı, tərcümə). Müraciət admindəki lövhəyə düşür.
- **"Kimi görmək istəyirsən?":** insanlar ad təklif edir və səs verir. Səsverən istəsə, həmin qonaqla tədbir açılanda xəbər alır. Admin buradan real tələbi görür.

## C9. Ödəniş

- `PaymentProvider` interfeysi yaz: `create`, `verifyCallback`, `refund`, `status`.
- **Defolt provayder `DEMO_CARD`-dır: saxta kart ödənişi, real pul çıxmır.**
  - Axın həqiqi ödəniş kimi görünür: kart forması (nömrə, ad, tarix, CVV), "Bank əməliyyatı emal edir" ekranı, sonra uğurlu və ya uğursuz nəticə, qəbz və bilet.
  - Forma sınaq kartı ilə əvvəlcədən doldurulur. Yalnız siyahıdakı sınaq kartları qəbul olunur: `4242 4242 4242 4242` uğurlu, `4000 0000 0000 0002` rədd, `4000 0000 0000 9995` balans çatmır. Başqa nömrə serverə göndərilmədən formada dayandırılır.
  - Ekranda və qəbzdə "Sınaq rejimi, kartdan pul çıxmır" yazısı görünür ki, heç kim öz real kartını yazmasın. Kart nömrəsi və CVV serverə getmir, serverə yalnız sınaq ssenarisinin adı gedir.
  - Bazada sifariş, ödəniş və geri qaytarma qeydləri real provayderdəki kimi yaranır, `isDemo = true` işarəsi ilə. Hesabatlarda demo gəlir real gəlirdən ayrı göstərilir.
- Real provayder (Epoint, Payriff və ya bank) sonra eyni interfeyslə, `PAYMENT_PROVIDER` dəyişəni ilə qoşulur. Rəsmi API sənədini oxumadan endpoint uydurma, sənəd yoxdursa məndən istə.
- Ödəniş yalnız serverə gələn və imzası yoxlanan callback ilə təsdiqlənir. İstifadəçinin "uğurlu" səhifəsinə qayıtması təsdiq sayılmır.
- Eyni callback iki dəfə gəlsə, ikinci bilet yaranmır (idempotent).
- Kart məlumatı bizim serverdə nə keçir, nə saxlanır.

---

# D HİSSƏSİ. KURS SİSTEMİ (yalnız hesabla)

Google Classroom (siniflər, tapşırıqlar) və Classtime (canlı sual-cavab) məntiqinin bir sistemdə birləşməsi, üstəgəl video dərs, davamiyyət və ödəniş nəzarəti.

## D1. Giriş və rollar

- `/daxil-ol` ortaq səhifədir, amma **Müəllim** və **Şagird** girişləri ayrı görünür. Girişdən sonra hər rol öz kabinetinə gedir: `/muellim`, `/sagird`, `/valideyn`.
- Seçilən düymə rolu təyin etmir. Rol bazadakı hesabdan gəlir.
- Müəllim hesabını yalnız admin yaradır. Şagird admin dəvəti və ya sinif kodu ilə qoşulur.
- Valideyn yalnız öz övladının məlumatını, yalnız oxumaq üçün görür.
- E-poçt təsdiqi, şifrə bərpası, aktiv cihazların siyahısı, müəllim və admin üçün iki mərhələli giriş.

## D2. Quruluş

```
Kurs (məs. İngilis dili B1)
 └─ Qrup (məs. B1-Axşam): müəllim(lər), şagirdlər, cədvəl, qiymətləndirmə qaydası
     ├─ Lent: elan, şərh
     ├─ Dərslər: mövzu, material, video dərs, davamiyyət
     ├─ Tapşırıqlar
     ├─ Quizlər və imtahanlar
     └─ Jurnal: qiymətlər, ortalama
```

## D3. Müəllim kabineti

- Bu gün: dərslər, yoxlanacaq işlər, diqqət tələb edən şagirdlər
- Qrup idarəsi, elan, material (fayl, video, link)
- Tapşırıq: son tarix, bal, meyar cədvəli (rubrika), gecikmə qaydası, fayl üstündə qeyd, geri qaytarma
- Sual bankı: mövzu, çətinlik, etiket üzrə. Excel ilə idxal
- Quiz və imtahan qurmaq, canlı quiz aparmaq
- Video dərs açmaq, davamiyyəti düzəltmək
- Jurnal, Excel və PDF ixracı
- Başqa müəllimin qruplarını görmür

## D4. Şagird kabineti

- Bu gün: növbəti dərs ("Dərsə qoşul"), son tarixi yaxın işlər, yeni qiymətlər
- Qruplarım, materiallar, tapşırıq təhvil vermək
- Quiz və imtahan vermək, izahlı nəticə (müəllim icazə verəndə)
- Öz ortalaması, davamiyyəti və zamanla inkişaf qrafiki
- Zəif mövzular və həmin mövzuda məşq sualları
- Dərs yazıları, sertifikatlar, nailiyyətlər
- **Başqa şagirdin qiymətini adı ilə görmür.** Yalnız qrup ortalamasını görür, qrupda ən azı 5 qiymətləndirilmiş şagird varsa.

## D5. Sual tipləri

Tək seçim, çox seçim, doğru/yanlış, qısa cavab, açıq cavab (müəllim yoxlayır), uyğunlaşdırma, ardıcıllıq, boşluq doldurma, kateqoriyalara ayırma, şəkildə nöqtə seçmə, mətndə qeyd etmə, səs yazısı ilə cavab (dil kursları üçün). Formula (KaTeX), şəkil və səs dəstəklənir.

## D6. Quiz və imtahan

**Üç rejim**
1. **Canlı quiz:** hamı eyni anda, müəllim cavabların gəlişini real vaxtda görür (şagird x sual cədvəli).
2. **Sərbəst quiz:** son tarixə qədər, istənilən vaxt.
3. **İmtahan:** təyin olunmuş vaxt, ciddi qaydalar.

**Komanda çağırışı:** canlı quizdə qrup təsadüfi komandalara bölünür, hər düzgün cavab ortaq məqsədi irəli aparır. Tək yarış lövhəsi əvəzinə birgə məqsəd. Müəllim söndürə bilər.

**İmtahan qaydaları**
- Vaxtı **server** hesablayır. Brauzerin saatını dəyişmək heç nə vermir.
- Hər cavab avtomatik saxlanır. İnternet kəsilsə, şagird qayıdıb davam edir, vaxt dayanmır. Vaxt bitəndə server özü təhvil verir.
- Sual və variantların qarışdırılması, sual bankından təsadüfi seçim.
- Düzgün cavablar imtahan bitməmiş brauzerə **heç vaxt** göndərilmir.
- Nəzarət jurnalı: tabdan çıxma, tam ekrandan çıxma, kopyalama cəhdi, ikinci cihaz. Bunlar **müəllimə siqnaldır, avtomatik cəza deyil**. Şagird imtahandan əvvəl nəyin izləndiyini görür.
- Üz tanıma istifadə etmə.
- Ayrı şagirdə əlavə vaxt vermək, təkrar cəhd açmaq olur.

**Analiz:** hər sual üzrə düzgün cavab faizi, ən çox seçilən səhv variant, mövzu üzrə nəticə.

## D7. Ortalama hesabı

Qiymətləndirmə qaydası hər qrupda ayrıca təyin olunur. Susmaya görə:

| Kateqoriya | Çəki |
|---|---|
| Quiz | 25% |
| Tapşırıq | 25% |
| İmtahan | 40% |
| Davamiyyət | 10% |

- Hər nəticə 100 ballıq faizə çevrilir. Kateqoriya balı = həmin kateqoriyadakı nəticələrin ortası.
- **Şagirdin ortalaması** = Σ(kateqoriya balı × çəki) / Σ(nəticəsi olan kateqoriyaların çəkisi). Hələ nəticə olmayan kateqoriya hesaba qatılmır.
- Vaxtı keçmiş və verilməmiş iş 0 sayılır. Müəllimin "üzrlü" etdiyi iş hesabdan çıxır. Yoxlanmamış iş "gözləyir" kimi qalır.
- **Qrupun ortalaması** = qiyməti olan şagirdlərin ortalamalarının ortası. **Kursun ortalaması** bütün qruplardakı şagirdlər üzərindən hesablanır, qrup ortalamalarının ortası kimi yox.
- Göstərişdə 5 ballıq, 10 ballıq və ya 100 ballıq şkala seçilir, bazada həmişə faiz saxlanır.
- Hesab yalnız backend-də, bir servisdə aparılır və testlə yoxlanır. Şagird balın necə alındığını aça bilir.

## D8. Onlayn video dərs (LiveKit)

- Kamera, mikrofon, ekran paylaşma, qoşulmadan əvvəl cihaz yoxlaması
- Çat, əl qaldırma, reaksiya, sorğu, dərsin içində canlı quiz başlatmaq
- Lövhə (açıq mənbəli və lisenziyası uyğun həll)
- Gözləmə otağı, müəllimin hamını səssiz etməsi, çıxarması, otağı kilidləməsi
- Kiçik qruplar: hər biri ayrıca LiveKit otağı kimi. Müəllim otaqlar arasında keçir, hamını geri çağırır
- Yazı: LiveKit Egress ayrıca servis kimi qurulur. Yazı başlayanda hamı görünən işarə görür. Yazı yalnız həmin qrupa açıqdır, müvəqqəti imzalı linklə verilir
- Otağa giriş tokenini backend verir: qısa müddətli, rola uyğun icazələrlə, yalnız qrupun üzvünə
- Zəif internetdə keyfiyyət avtomatik düşür, "yalnız səs" rejimi var

## D9. Davamiyyət (qayıb)

**Statuslar:** iştirak etdi, gecikdi, qayıb, üzrlü qayıb, erkən çıxdı.

**Onlayn dərsdə avtomatik**
- LiveKit `participant_joined` və `participant_left` webhook-ları ilə iştirak aralıqları yazılır. İki cihazdan qoşulanda üst-üstə düşən vaxt iki dəfə sayılmır.
- Webhook-un çatmasına zəmanət yoxdur. Buna görə dərs gedərkən hər dəqiqə otaqdakı iştirakçı siyahısı ilə tutuşdur.
- Susmaya görə (qrupda dəyişilir): ümumiyyətlə qoşulmayıb və ya dərsin 25%-indən az olub = qayıb. 10 dəqiqədən gec qoşulub = gecikdi. Vaxtında qoşulub, amma dərsin 75%-indən az olub = erkən çıxdı. Qalan hallarda = iştirak etdi. Qaydalar bu ardıcıllıqla yoxlanır.
- Nəticə müəllimə təklif kimi gəlir, müəllim təsdiqləyir və ya düzəldir. Kimin nəyi dəyişdiyi saxlanır.

**Əyani dərsdə:** siyahıda bir kliklə qeyd və ya hər 15 saniyədən bir dəyişən QR.

**Sonra:** qayıb yazılanda valideynə bildiriş, şagirdin səbəb göndərməsi, müəllimin təsdiqi, buraxılan dərsin materialı və yazısının avtomatik təklif olunması. Aylıq cədvəl və ixrac.

Davamiyyət balı: iştirak 100, gecikdi 70, erkən çıxdı 50, qayıb 0, üzrlü hesabdan çıxır. Rəqəmlər qrupda dəyişilir.

## D10. Əlavə funksiyalar

- **Erkən xəbərdarlıq:** ortalama kəskin düşəndə, ardıcıl 2 qayıb olanda və ya 3 iş verilməyəndə müəllimə səbəbi ilə birlikdə siqnal.
- **Valideyn xülasəsi:** həftəlik e-poçt: davamiyyət, qiymətlər, verilməmiş işlər.
- **Təhsil haqqı:** aylıq ödəniş, borc, qəbz, xatırlatma. Borca görə girişi avtomatik bağlama, qərarı admin verir.
- **Sertifikat:** kursu bitirənə PDF və yoxlama linki.
- **Tədbirlə bağlantı:** müəllim qrupunu tədbirə aparır, iştirak davamiyyətə yazıla bilər. Kurs şagirdlərinə xüsusi bilet.
- **AI köməkçi (istəyə bağlı, ayrıca açar ilə söndürülür):** mətndən quiz sualları təklif edir, açıq cavaba rəy qaralaması yazır. Son qərar həmişə müəllimindir.

---

# E HİSSƏSİ. ADMİN PANEL (`/admin`)

## E1. İmkanlar

| Bölmə | Nə edir |
|---|---|
| **İcmal** | Satış, qeydiyyat, aktiv şagird, davamiyyət, borclar, bu günkü tədbir və dərslər |
| **Tədbirlər** | Yarat, redaktə, kopyala, qaralama, planlı dərc, ləğv. Bilet, promo kod, zal, proqram, sual moderasiyası, giriş yoxlaması |
| **Qonaqlar** | Profil, müqavilə qeydi, qonorar (yalnız icazəli görür), texniki tələblər |
| **Sifariş müraciətləri** | Lövhə: yeni, danışıq, təklif, təsdiq, bitdi. Məsul şəxs, qeyd, büdcə |
| **Kurslar** | Kurs, qrup, cədvəl, müəllim təyini, bütün jurnallar və imtahanlar |
| **İstifadəçilər** | Yarat, Excel ilə idxal, rol, blok, şifrə sıfırlama linki, cihazlardan çıxarma |
| **Maliyyə** | Ödənişlər, geri qaytarma, borclar, müəllim haqqı hesabatı, ixrac |
| **Sayt məzmunu** | Ana səhifə bölmələri, menyu, statik səhifələr, FAQ, sponsorlar, banner, üç dildə mətn, SEO |
| **Media** | Şəkil, video, 3D model, ölçü və alt mətn |
| **Bildirişlər** | E-poçt, SMS, sayt daxili. Şablonlar, seqmentə göndəriş, tarixçə |
| **Hesabatlar** | Tədbir gəliri, iştirak faizi, qruplar və müəllimlər üzrə göstəricilər |
| **Parametrlər** | Rollar, ödəniş, dillər, logo, təmir rejimi |
| **Əməliyyat jurnalı** | Kim, nə vaxt, nəyi, hansı dəyərdən hansına dəyişdi |

## E2. Rollar

`SUPER_ADMIN`, `ADMIN`, `EVENT_MANAGER`, `CHECKIN_STAFF`, `COURSE_MANAGER`, `ACCOUNTANT`, `CONTENT_EDITOR`, `TEACHER`, `STUDENT`, `PARENT`.

- Bir insanın bir neçə rolu ola bilər. İcazələr ayrı-ayrı açarlardır (`event.publish`, `payment.refund`), super admin rolun icazələrini paneldən dəyişir.
- Super admin hər şeyi görür. "İstifadəçi kimi bax" rejimi yalnız oxumaq üçündür, ekranda aydın yazılır və jurnala düşür.
- Heç kim, admin də daxil, şifrəni görə bilməz.
- Sonuncu super admini silmək və ya bloklamaq olmaz.

## E3. Rahatlıq

`Ctrl+K` ümumi axtarış, cədvəllərdə filtr və saxlanmış görünüşlər, toplu əməliyyat, CSV/Excel ixrac. Silinənlər 30 gün səbətdə qalır. Geri dönməyən əməliyyatda adı yazaraq təsdiq.

---

# F HİSSƏSİ. BAZA, API, TƏHLÜKƏSİZLİK

## F1. Əsas cədvəllər

- **Hesab:** User, Role, Permission, UserRole, Session, ParentStudent, AuditLog
- **Tədbir:** Event, EventType, Venue, Hall, Seat, EventSession (proqram), Speaker, EventSpeaker, TicketType, Order, OrderItem, Ticket, SeatHold, PromoCode, Waitlist, CheckIn, SigningSlot, QueueEntry, Question, QuestionVote, Poll, Feedback, EventRequest, SpeakerWish, WishVote
- **Kurs:** Course, Group, GroupTeacher, Enrollment, ScheduleRule, Lesson, Material, Announcement, Comment, Assignment, Submission, Rubric, GradePolicy, Grade
- **İmtahan:** QuestionBank, BankQuestion, Quiz, QuizQuestion, Attempt, Answer, ProctorEvent
- **Dərs:** LiveRoom, PresenceInterval, Attendance, AbsenceReason, Recording
- **Ümumi:** Payment, Refund, Invoice, Certificate, Notification, NotificationTemplate, MediaFile, Page, PageBlock, Setting

Qaydalar: pul tam ədədlə (qəpik) saxlanır. İmtahan başlayanda sualın həmin anki surəti cəhdə yazılır ki, sonrakı redaktə köhnə nəticəni pozmasın. Təkrar qeydlərə qarşı unikal indekslər qoyulur.

## F2. API

- `/api/v1`, REST, OpenAPI ilə sənədləşir. Frontend tipləri ondan yaranır.
- Bütün siyahılarda səhifələmə. Vahid xəta formatı: `{ code, message, fields? }`.
- Socket.IO otaqlarına qoşulmazdan əvvəl üzvlük yoxlanır.

## F3. Təhlükəsizlik

- Şifrə Argon2id. Qısa ömürlü access token, dəyişən refresh token, ikisi də `httpOnly`, `Secure`, `SameSite` cookie-də. CSRF qorunması.
- Hər sorğuda obyekt səviyyəsində yoxlama: "bu müəllim bu qrupun müəllimidirmi?". Başqasının ID-sini yazmaqla məlumat açılmamalıdır, bunun üçün test yaz.
- Giriş, qeydiyyat, promo kod və səsvermədə sorğu limiti.
- Fayl yükləmədə tip (məzmuna görə) və ölçü yoxlaması, şəxsi fayllar yalnız müvəqqəti imzalı linklə.
- Zəngin mətn təmizlənir (XSS). Təhlükəsizlik başlıqları (CSP və s.) qurulur.
- Şagirdlərin çoxu azyaşlı ola bilər: minimum məlumat topla, video yazı üçün valideyn razılığını saxla, məlumatın ixracı və silinməsi mümkün olsun.
- Bazanın gündəlik ehtiyat nüsxəsi və bərpa təlimatı.

---

# G HİSSƏSİ. MƏRHƏLƏLƏR

Hər mərhələ yalnız "Hazırdır, əgər" bəndləri real yoxlanandan sonra bitmiş sayılır.

### MƏRHƏLƏ 0. Təməl və dizayn
Monorepo, docker-compose, lint, test və CI qur. Dizayn skill-ləri ilə **3 fərqli vizual istiqamət** hazırla (palitra, şrift, ana səhifə eskizi) və göstər. Seçimimi gözlə, sonra `DESIGN.md` və tokenləri yaz.
**Hazırdır, əgər:** bir komanda ilə bütün servislər qalxır, istiqaməti mən seçmişəm, `/dizayn` səhifəsində əsas komponentlər açıq və tünd rejimdə görünür.

### MƏRHƏLƏ 1. Hesab, rollar, admin skeleti
Giriş, bərpa, rollar, icazələr, istifadəçi idarəsi, əməliyyat jurnalı, seed.
**Hazırdır, əgər:** hər rol yalnız öz bölməsinə girir, icazəsiz API sorğusu 403 qaytarır və bu testlə yoxlanır.

### MƏRHƏLƏ 2. Tədbirlər: məzmun
Admindən tədbir, qonaq, məkan idarəsi. Açıq səhifələr, axtarış, filtr, SEO, üç dil. Hələ 3D-siz.
**Hazırdır, əgər:** admindən dərc etdiyim tədbir saytda düzgün görünür və telefonda rahat işləyir.

### MƏRHƏLƏ 3. Bilet, ödəniş, giriş yoxlaması
Bron, sifariş, saxta kart ödənişi (`DEMO_CARD`), QR bilet, e-poçt, gözləmə siyahısı, promo kod, skaner.
**Hazırdır, əgər:** bilet alıb QR-la giriş edə bilirəm, son bilet üçün 50 paralel sorğudan yalnız biri uğurlu olur.

### MƏRHƏLƏ 4. 3D və ana səhifə
B hissəsindəki səhnələr, ehtiyat statik variantlar, performans ölçməsi.
**Hazırdır, əgər:** B3 hədəfləri ölçülüb və rəqəmləri hesabatdadır, WebGL söndürüləndə sayt tam işləyir.

### MƏRHƏLƏ 5. Fərqləndirici tədbir funksiyaları
İmza günü növbəsi, canlı sual və sorğu, səsvermə, tədbir sifarişi, arxiv, sertifikat.
**Hazırdır, əgər:** iki telefon və bir böyük ekranla növbə canlı yenilənir.

### MƏRHƏLƏ 6. Kurs: əsas
Kurs, qrup, cədvəl, lent, material, tapşırıq, jurnal, müəllim, şagird və valideyn kabinetləri, D7 hesabı.
**Hazırdır, əgər:** müəllim tapşırıq verir, şagird təhvil verir, qiymət və ortalamalar düzgün yenilənir, D7-nin hər qaydası üçün test var.

### MƏRHƏLƏ 7. Quiz və imtahan
Sual bankı, bütün sual tipləri, üç rejim, komanda çağırışı, nəzarət jurnalı, analiz.
**Hazırdır, əgər:** imtahan zamanı internet kəsilib qayıdanda cavablar qalır, brauzerə gələn məlumatda düzgün cavab yoxdur, vaxt bitəndə iş özü təhvil verilir.

### MƏRHƏLƏ 8. Video dərs və davamiyyət
LiveKit otağı, idarəetmə, kiçik qruplar, yazı, avtomatik davamiyyət.
**Hazırdır, əgər:** müəllim və iki şagird real dərs keçir, gec gələn "gecikdi" olur, müəllim düzəliş edir, yazı yalnız qrupa açılır.

### MƏRHƏLƏ 9. Admin tam, maliyyə, bildirişlər
E hissəsinin qalan bölmələri, təhsil haqqı, real ödəniş provayderi (yalnız mən istəsəm), hesabatlar, xəbərdarlıqlar.
**Hazırdır, əgər:** ana səhifədəki mətni, şəkli və bölmə sırasını koda toxunmadan dəyişə bilirəm.

### MƏRHƏLƏ 10. Son yoxlama və yayım
Əlçatanlıq (WCAG 2.2 AA), performans, təhlükəsizlik yoxlaması, əsas yollar üçün Playwright testləri, monitorinq, ehtiyat nüsxə, yayım təlimatı. İstəsəm, yayımı sən hazırla, amma serverə **mənim təsdiqim olmadan** çıxarma.
**Hazırdır, əgər:** əsas yolların testləri keçir, ehtiyat nüsxədən bərpa bir dəfə sınanıb, `README.md` ilə yeni proqramçı layihəni qaldıra bilir.

---

# H HİSSƏSİ. BAŞLA

Bu faylı tam oxu. Sonra:
1. Layihəni öz sözlərinlə 5 cümlədə izah et.
2. Ziddiyyət və ya risk görürsənsə, siyahıla.
3. Cavabsız işə başlaya bilmədiyin sualları ver (ən çox 5).
4. Cavablarımdan sonra **yalnız MƏRHƏLƏ 0-ı** yerinə yetir.
