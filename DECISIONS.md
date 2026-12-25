# Texniki qərarlar

## Mərhələ 0

- **Prisma 7.10.1, 8 yox.** `@prisma/client` və `@prisma/adapter-pg` paketlərinin 8-ci versiyası hələ çıxmayıb, yalnız `prisma` CLI çıxıb. Üçü eyni versiyada olmalıdır.
- **TypeScript 6.0, 7 yox.** `typescript-eslint` 6.1-dən yuxarını hələ dəstəkləmir.
- **ESLint 9, 10 yox.** `eslint-plugin-react` 10-u dəstəkləmir.
- **Lokal Postgres npm paketindən.** İnkişaf kompüterində Docker yoxdur. Paket beta nömrəlidir və yalnız lokal inkişaf üçündür, serverdə adi PostgreSQL işlədilir. Windows-da 260 simvol yol limitinə görə `%TEMP%`-dəki qısa keçiddən açılır.
- **Redis, MinIO, Mailpit** `docker-compose.yml`-də var, amma kod hələ onlara qoşulmur. LiveKit Mərhələ 8-dən işləyir.
- **Port 5433.** Kompüterdə başqa Postgres olsa, toqquşmasın.
- **Şriftlər ə, ğ, ı, İ, ş və ₼ üzrə yoxlanıb.** Playfair, Rubik, Jost, Bodoni Moda, Figtree və başqalarında bunların biri və ya bir neçəsi yoxdur.
- **`fi` liqaturası söndürülüb.** Liqatura i hərfinin nöqtəsini udur, "afişa" sözü səhv oxunur.
- **Ay adları tərcümə faylındandır.** Chromium Azərbaycan dilində tarix yaza bilmir ("M02 6" çıxır).
- **GSAP və Motion hələ quraşdırılmayıb.** Eskizlərin hərəkəti onlarsız alınır. Lazım olan mərhələdə əlavə ediləcək.
- **Vizual istiqamət: Zal.** Üç eskizdən (Zal, Afişa, Maket) seçilib, 24.12.2026.
- **Ödəniş defoltu `DEMO_CARD`-dır** (PROMPT.md, C9). Kod Mərhələ 3-də yazılır.

## Mərhələ 1

- **Bütün API susmaya görə bağlıdır.** Qaydası (`@Public`, `@SignedIn`, `@InArea`, `@Can`) yazılmamış ünvan 403 verir. `test/access.test.ts` bütün ünvanları 10 rolun hər biri ilə yoxlayır, yeni ünvan siyahıya yazılmasa, test keçmir.
- **Giriş açarı 10 dəqiqəlikdir, amma hər sorğuda bazaya baxılır.** Bir əlavə sorğu dəyir, əvəzində blok və rol dəyişikliyi dərhal işləyir.
- **Yenilənmə açarı hər dəfə dəyişir.** Köhnəsi təkrar gəlsə, giriş bağlanır. İki tab eyni anda yeniləyəndə çıxış olmasın deyə 15 saniyə güzəşt var.
- **CSRF:** `SameSite=Lax` cookie və `Origin` yoxlaması.
- **Cəhd limiti Postgres-dədir, Redis-də yox.** Hələ Redis tələb edən başqa iş yoxdur.
- **Link açarı ünvanın `#` hissəsindədir**, server jurnallarına düşmür. Admin linki görmür, yalnız istifadəçinin poçtuna gedir.
- **Hesab silinmir, bloklanır.** Jurnal qeydləri kimə aid olduğunu itirmir. Məlumatın silinməsi (F3) Mərhələ 9-dadır.
- **Admin hesablarına yalnız super admin toxunur.** Kurs meneceri yalnız şagird və valideyn yarada bilir, işçiləri görmür.
- **İki mərhələli giriş lokalda məcburi deyil** (`MFA_ENFORCED=false`), serverdə söndürülə bilmir.
- **shadcn/ui əlavə edilmədi.** Komponentlər onun əsasında duran Radix, CVA və Tailwind ilə, Zal dizaynına uyğun yazılıb. İkinci komponent dəsti lazım deyil.
- **Sonraya qalanlar:** sinif kodu ilə qoşulma (Mərhələ 6), Excel ilə istifadəçi idxalı və "istifadəçi kimi bax" (Mərhələ 9).

## Mərhələ 2

- **Açıq sayt və sistem ayrı kök tərtibatdadır.** `/tedbirler`, `/ru/...`, `/en/...` üç dildədir. Giriş, kabinet və admin hələ yalnız azərbaycancadır.
- **Dili brauzer yox, insan seçir.** Azərbaycanca ünvan prefikssizdir.
- **Tərcümə boş ola bilər.** Azərbaycanca mətn göstərilir, səhifədə bu yazılır, `hreflang` və sayt xəritəsinə həmin dil düşmür.
- **Mətnlər JSON sütunundadır** (`{ az, ru, en }`). Axtarış üçün sadələşdirilmiş `searchText` var: "seher" yazan "Şəhər"i tapır. Tədbir sayı on minləri keçsə, `pg_trgm` indeksi əlavə olunmalıdır.
- **Şəkillər diskdədir (`MEDIA_DIR`), MinIO-da yox.** Bu kompüterdə Docker yoxdur, MinIO-nu yoxlamaq mümkün deyil. Yazma və oxuma bir servisdədir (`media.service.ts`). Bir neçə server olanda S3-ə keçirilməlidir.
- **Yüklənən şəkil yenidən WebP yazılır.** Orijinal saxlanmır, GPS və cihaz məlumatı silinir. SVG qəbul olunmur.
- **Tədbir mətni HTML deyil.** Abzas və "- " siyahısı kifayətdir, zərərli kod yerləşdirmək mümkün olmur.
- **Planlı dərc üçün ayrıca proses yoxdur.** Açıq sorğular `publishAt` vaxtına baxır.
- **Dərc olunmuş ünvan dəyişmir**, paylaşılan linklər sınmasın.
- **Eyni tədbiri iki nəfər redaktə edəndə** ikinci saxlayan xəbərdarlıq alır (`version`).
- **Səbət 30 gündür.** Köhnələr səbət açılanda silinir. Bərpa olunan tədbir qaralamadır.
- **Qonorar və müqavilə ayrı cədvəldə və ayrı icazədədir** (`guest.private`). Jurnala dəyəri yazılmır.
- **Xəritə OpenStreetMap-dir**, yalnız düymə basılanda yüklənir.
- **Sonraya qalanlar:** bilet, qiymət və ödəniş (Mərhələ 3), 3D tədbir səhnələri (Mərhələ 4), arxiv və tədbir sorğusu (Mərhələ 5), haqqımızda, əlaqə, qaydalar səhifələri (Mərhələ 9, real mətn lazımdır).

## Mərhələ 3

- **Fon işləri Postgres-dədir, Redis və BullMQ-də yox.** Bu kompüterdə Docker və Redis yoxdur, onlarla yazılan kodu yoxlamaq mümkün deyil. Məktub növbəsi `MailJob` cədvəlidir (`FOR UPDATE SKIP LOCKED`), bron vaxtı hər 15 saniyədən bir yoxlanır. Bir neçə server olanda da işləyir.
- **Son bilet iki dəfə satılmır.** Yer bir SQL əmri ilə tutulur, bazada da `CHECK (taken <= quantity)` var. Testdə 50 paralel sorğudan biri keçir.
- **Bilet yalnız imzalı bank bildirişindən yaranır.** Uğur səhifəsi heç nəyi təsdiqləmir. Sınaq bankı da real bank kimi eyni bildiriş yolundan keçir, ona görə real bank qoşulanda yalnız `payment-provider.ts` dəyişir.
- **Sınaq kartının nömrəsi və CVV-si brauzerdən çıxmır.** Serverə yalnız ssenarinin adı gedir. Siyahıda olmayan nömrə formada dayandırılır. Brauzerin yadda saxladığı kartı təklif etməməsi üçün `autocomplete` söndürülüb.
- **Sınaq gəliri real gəlirlə toplanmır.** Admində iki ayrı sətirdir.
- **`TICKET_SECRET` giriş açarından ayrıdır.** QR-da yalnız təsadüfi, imzalı kod var, ad və e-poçt yoxdur. Sifariş linki də imzalıdır, bazada saxlanmır.
- **Kodda nöqtə yoxdur**, çünki dil yönləndirməsi nöqtəli ünvanı fayl sayır.
- **Gecikən ödəniş:** bron bitibsə, yer yenidən tutulur, yer qalmayıbsa, pul avtomatik qaytarılır.
- **Boşalan yer əvvəl növbəyə təklif olunur** (12 saat). Yerə sığmayan sifariş ötürülür, sıradakı yoxlanır.
- **Müraciətli tədbirdə yer yalnız qəbul ediləndə tutulur**, ödəniş üçün 24 saat verilir. Bu rejimdə növbə yoxdur.
- **Pulsuz bilet dərhal ləğv olunur, ödənişli üçün admin qərar verir.** Ötürülən bileti alıcı qaytara bilmir.
- **Tədbir ləğv olunanda** alıcılara məktub gedir və pulu son tarixdən asılı olmadan istəmək olur. Sifarişi olan tədbir ləğv edilmədən silinmir.
- **Skaner internetsiz oxuyur, amma yoxlaya bilmir.** Kod telefonda saxlanır, ekran yaşıl yanmır, internet qayıdanda nəticə görünür. Səhifə internet kəsilməzdən əvvəl açılmış olmalıdır. Eyni oxutma iki dəfə gəlsə, bir dəfə sayılır (`clientId`).
- **Kamera üçün `jsQR`** yalnız telefonun öz QR oxuyucusu olmayanda yüklənir. Kamera https tələb edir.
- **IP limitləri genişdir**, mobil operator çox adamı bir IP-dən çıxarır.
- **Sonraya qalanlar:** zal xəritəsində yer seçimi (PROMPT-da istəyə bağlıdır), real bank (şirkət hesabı və müqavilə lazımdır), 3D bilet (Mərhələ 4), imza günü saatları (Mərhələ 5).

## Mərhələ 4

- **Bütün 3D kodla qurulub, model faylı yoxdur.** GLB, Draco və KTX2 lazım olmadı. Ana səhifə 3D ilə birlikdə təxminən 1 MB yüklənir (limit 3 MB).
- **GSAP və Motion quraşdırılmadı.** Sürüşdürmə bir rəqəmdir (0-1), onu `progress.ts` verir. Əlavə kitabxana yalnız yük olardı.
- **Növbəti tədbirin afişası ayrıca bölmə deyil, zalın səhnəsindədir.** Bir səhifədə bir canvas qalır. Afişaya klik siçan üçün əlavə yoldur, eyni keçid HTML linkdir.
- **Səhnə tədbirin tipindən seçilir** (`lib/stage-kind.ts`). Adminin əlavə etdiyi yeni tip iki kreslo və mikrofon alır.
- **3D yoxdursa** (WebGL, zəif cihaz, trafikə qənaət, azaldılmış hərəkət, prosessorla çəkilən 3D) səhnənin son vəziyyətinin şəkli gəlir. Biletin statik variantı HTML-dir, çünki ad və QR hər kəsdə fərqlidir.
- **3D bilet QR-ın əvəzi deyil.** `/bilet/[kod]` səhifəsində düz QR əvvəldədir. Bileti sürükləmədən "Bileti çevir" düyməsi də çevirir.
- **Obyekt və bilet səhnələri dayananda kadr çəkmir**, zal isə ekrandan çıxanda dayanır.
- **Keyfiyyət ekranın tezliyinə görə seçilir.** Kadr sürəti ekranın verə bildiyinin 90%-dən aşağı düşəndə piksel sıxlığı azalır. Prosessorun içindəki videokartda səhnə 1.5 milyon pikseldən başlayır.
- **Sonraya qalanlar:** "bu yerdən səhnə belə görünür" (zal xəritəsi hələ yoxdur), nailiyyət medalı (nailiyyətlər kurs hissəsi ilə gəlir).

### Ölçmə (24.12.2026, istehsal yığımı)

Cihaz: Intel i7-7500U, HD Graphics 620, 48 Hz ekran. Telefon təqliddir: prosessor 4 dəfə yavaş, 4G, ekran 390x844. Təqlid telefonun videokartını yavaşlatmır, ona görə real telefonda da baxmaq lazımdır.

| | Hədəf | Noutbuk | Telefon təqlidi |
|---|---|---|---|
| LCP, ana səhifə | < 2.5 s | 0.9 s | 0.9 s |
| CLS | < 0.1 | 0 | 0 |
| Kadr, ana səhifə | 60 / 30 | 48 (ekranın limiti) | 48, sürüşdürəndə 39 |
| Kadr, tədbir səhifəsi | 60 / 30 | 47-48 (ekranın limiti) | 48 |
| Ana səhifənin həcmi | 3D < 3 MB | 997 KB | 985 KB |

60 fps bu ekranda birbaşa görünmür. Limit götürüləndə zal əksər nöqtələrdə 79-221, pərdə açılmağa başlayanda 56 fps verir. Ekrandan çıxanda çəkiliş 0-dır, 12 səhifə keçidindən sonra bir WebGL açıq qalır və yaddaş artmır.

## Mərhələ 5

- **Yalnız arxiv, tədbir müraciəti və imza günü qurulub.** PROMPT-un bu mərhələsindəki canlı sual və səsvermə, "Kimi görmək istəyirsən?" və iştirak sertifikatı tapşırıqda adı çəkilmədiyi üçün gözləyir.
- **Canlı bağlantı yalnız "dəyişdi" xəbərini daşıyır.** Ad və nömrə WebSocket-dən keçmir, hər ekran öz məlumatını icazəsi ilə API-dən alır. Bağlantı kəsilsə, 10 saniyədən bir soruşur və bunu yazır.
- **Bir neçə API serveri olanda** socket.io üçün ortaq adapter lazımdır (Redis və ya Postgres). İndi bir server var.
- **Nömrə ödənişdən sonra verilir və vaxta bağlıdır.** Hər vaxtın öz nömrə aralığı var, ona görə erkən vaxt həmişə qabaqdadır.
- **Yazılan olan vaxtın saatı dəyişmir və silinmir**, yalnız yer sayı artır və ya yazılanların sayına qədər azalır. Tədbirin tarixi dəyişəndə vaxtlar onunla birlikdə sürüşür.
- **Eyni anda bir nəfər çağırılır**, bunu baza da qoruyur. İki işçi eyni anda basanda ikincisi xəbərdarlıq alır, heç kim ötürülmür.
- **Böyük ekranda ad yoxdur, yalnız nömrə var.** Ekran linki hamıya açıqdır.
- **Müraciətdəki şəxsi məlumat jurnala yazılmır.** Silinəndə həmişəlik silinir.
- **Video yüklənmir, YouTube və ya Vimeo linki verilir.** Oynadıcı yalnız basılanda açılır.
- **Təqdimat yalnız PDF-dir**, `MEDIA_DIR` qovluğunda saxlanır.

## Mərhələ 6

- **Qiymət hesabı bir fayldadır:** `apps/api/src/courses/grading.ts`. Jurnal, kabinetlər, hesabat, Excel və PDF ondan istifadə edir. Ortalama bazada saxlanmır, hər dəfə hesablanır, ona görə köhnəlmir.
- **Nəticə faizlə saxlanır**, 5, 10 və 100 ballıq şkala yalnız göstərişdir. Şkala dəyişəndə qiymətlər itmir.
- **Son tarixi keçən və verilməyən onlayn iş 0-dır.** İstisnalar: üzrlü iş, yoxlanmamış iş, düzəlişə qaytarılan iş və şagirdin qoşulduğu tarixdən əvvəlki iş. Kağız üzərindəki iş bal yazılana qədər sayılmır.
- **Gecikmə cəriməsi qazanılan baldan çıxılır:** 80% yazılan iş 10% cərimə ilə 72% olur. Hər başlanan gün sayılır. Müəllimin qaytardığı iş yenidən gələndə gecikmiş sayılmır.
- **Kağız üzərindəki quiz və imtahanın balını** müəllim əl ilə yazır. Onlayn quiz və imtahan Mərhələ 7-dədir.
- **Kənar adam 403 yox, 404 alır:** başqa müəllimin qrupunun varlığı da deyilmir. Yoxlama `membership.service.ts` faylındadır.
- **Admin jurnala yalnız baxır.** Qiyməti və davamiyyəti qrupun müəllimi yazır, hər dəyişiklik əməliyyat jurnalına düşür.
- **Cədvəl dərsləri əvvəlcədən yaradır.** Cədvəl dəyişəndə keçmiş dərslərə və müəllimin dəyişdiyi dərslərə toxunulmur, belə dərslərin sayı adminə yazılır.
- **Fayl linki 5 dəqiqə işləyir** və hər açılışda üzvlük yoxlanır. Tip fayl adından yox, məzmundan müəyyən olunur. Makrolu Office faylı qəbul olunmur, şəkildən yer məlumatı silinir. Heç yerə bağlanmayan fayl bir gündən sonra silinir.
- **Sinif kodu ilə yeni hesab** e-poçt təsdiqindən sonra açılır. Bu e-poçtla hesab varsa, ekranda deyilmir: sahibinə məktub gedir və o, kodu kabinetində yazır.
- **Kurs və qrup silinmir, arxivə düşür.** Qrupdan çıxan şagirdin qiymətləri qalır və qayıdanda bərpa olunur.
- **Sonraya qalanlar:** quiz, imtahan və sual bankı (7), canlı dərs, avtomatik və QR davamiyyət (8), bildirişlər, valideynə həftəlik məktub, ödənişlər və səbət (9). Açıq `/kurslar` səhifəsi, zəif mövzular, kurs sertifikatı və nailiyyətlər PROMPT-da heç bir mərhələyə yazılmayıb.

## Mərhələ 7

- **Onlayn quiz jurnalda adi işdir:** `Assignment` + `Quiz`, açarları eynidir. Ona görə ortalama, valideyn hesabatı, Excel və PDF ayrıca kod istəmir. Quizin balı yalnız cəhddən gəlir, tapşırıq yolu ilə yazılmır.
- **Sualların balı bir fayldadır:** `apps/api/src/courses/questions.ts`. Çoxlu seçim və mətndə qeyd: (düzgün - səhv) / düzgünlərin sayı, sıfırdan aşağı düşmür. Uyğunlaşdırma, ardıcıllıq, boşluq və kateqoriya: düzgün yerlərin payı. Böyük-kiçik hərf, artıq boşluq və sondakı nöqtə cavabı səhv etmir. Müəllim istənilən balı dəyişə bilir.
- **Düzgün cavab serverdən çıxmır.** Şagirdə `publicQuestion` ilə düzəldilmiş ayrı məlumat gedir. İzah yalnız müəllim açandan və hamının vaxtı bitəndən sonra görünür.
- **Bank müəllimindir**, ən çox 5000 sual. Quizə sualın surəti düşür: bankdakı dəyişiklik keçmiş quizi dəyişmir. İlk cəhddən sonra quizin sualları və rejimi bağlanır.
- **Vaxtı server sayır.** Cavab əvvəl cihazda, sonra serverdə saxlanır. Son anda yola çıxan cavab üçün 5 saniyə güzəşt var. Səhifə bağlı olsa da, işi fon işi təhvil verir.
- **Bir neçə cəhddən ən yaxşısı sayılır.**
- **Nəzarət jurnalı siqnaldır**, bala toxunmur və heç nəyi bağlamır. Səhifəni yeniləmək də "səhifədən çıxmaq" kimi yazılır. İkinci cihaz qadağan deyil, amma qeyd olunur.
- **Canlı quizdə yalnız verilən suallar sayılır.** Quiz bitəndə qoşulmayan şagird 0 alır, müəllim onu üzrlü edə bilər. Keçirilməyən quiz heç kimə 0 yazmır. Açıq qalan otaq 12 saatdan sonra bağlanır.
- **Komandalar yarışmır:** hər düzgün cavab eyni ortaq xətti uzadır, komandaların sıralaması yoxdur.
- **Excel idxalı ya hamısını yazır, ya heç nəyi**, səhv sətirlər nömrəsi ilə göstərilir. Ən çox 500 sətir. "Şəkildə nöqtə" sualı Excel ilə verilmir, çünki yer şəkildə seçilir.
- **Sonraya qalanlar:** quiz və imtahan bildirişləri (9).

## Mərhələ 8

- **Otağa icazəni API verir.** Token 60 saniyəlikdir, bir otaq və bir adam üçündür. Hüquqlar (danışmaq, ekran paylaşmaq) tokenin içindədir, müəllim dəyişəndə LiveKit-də də dərhal dəyişir. Hər kiçik qrup ayrı LiveKit otağıdır.
- **Davamiyyət qaydası bir fayldadır:** `apps/api/src/courses/attendance.ts`. Sıra: qayıb (<25%), gecikdi (>10 dəqiqə), erkən çıxdı (<75%), iştirak. Hədləri müəllim qrup üçün dəyişə bilir.
- **Sayt yalnız təklif edir.** Müəllim yadda saxlayana qədər jurnala heç nə yazılmır. Hər dəyişiklik kim və nə vaxt ilə saxlanır.
- **Vaxt otağın açıq olduğu müddətdən hesablanır:** müəllim gec açsa və ya tez bağlasa, şagird cəzalanmır. Qapıda gözləmək gecikmə sayılmır. İki cihazdan girəndə vaxt bir dəfə sayılır.
- **Giriş-çıxış LiveKit webhook-undan gəlir**, hər dəqiqə real siyahı ilə tutuşdurulur: itən xəbər vaxtı pozmur.
- **QR 15 saniyədən bir dəyişir**, bir əvvəlki kod da qısa müddət keçir ki, yavaş telefon çatsın. QR-da çıxış bilinmir, ona görə yalnız "iştirak" və "gecikdi" təklif olunur.
- **Yazı LiveKit Egress ilə yox, müəllimin brauzerində aparılır.** Egress yalnız Linux Docker-də işləyir, bu kompüterdə Docker yoxdur. Məhdudiyyəti: müəllim vərəqi bağlasa, yazı dayanır və yalnız Chrome, Edge olar. Hissələr 5 saniyədən bir serverə gedir, ona görə kəsilməyə qədər olan saxlanır. Serverdə Egress istənsə, yalnız `recordings.service.ts`-ə gələn mənbə dəyişir.
- **Yazı bitəndə faylın başına ümumi vaxt və keçid cədvəli əlavə olunur** (`webm.ts`), yoxsa uzun dərsdə irəli çəkmək olmur.
- **Yazının linki** 3 saatlıqdır, imzalıdır və yalnız onu alan adamın hesabında açılır. Qrupdan çıxanın linki işləmir.
- **Razılıq:** valideyni bağlı olan şagird razılıq verilməyibsə, yazı vaxtı yalnız dinləyir və yazışır. Valideyni bağlı olmayan şagird üçün bu yoxlama yoxdur: belə azyaşlının razılığını kurs özü almalıdır. Razılığın saytda düzgün mətnini hüquqşünas baxmalıdır.
- **Lövhə Excalidraw-dır (MIT).** Azərbaycan dili onda 17% idi, tərcüməni `patches/` qovluğunda tamamladıq. Şriftlər öz saytımızdan yüklənir. Şəkil əlavə etmək bağlıdır.
- **Reaksiyalar saxlanmır**, birbaşa otaqdakılara gedir. Çat, sorğu və lövhə bazadadır.
- **Sonraya qalanlar:** qayıb olanda valideynə bildiriş (9), server tərəfdə Egress yazısı, telefonda ekran paylaşma (telefon brauzerləri dəstəkləmir).

## Mərhələ 9

Bu mərhələyə PROMPT-da heç bir mərhələyə düşməyən işlər də daxildir: açıq kurs səhifəsi, sertifikatlar, nailiyyətlər, məşq, canlı sual və səsvermə, onlayn görüş, qonaq istəyi.

### Canlı sual, səsvermə, istək

- **Girişsiz adamı brauzerdəki təsadüfi iz tanıyır.** Bazada ad, hesab və IP yazılmır, iz hər tədbirdə fərqlidir. Güzəşt: başqa brauzerdən ikinci səs vermək olur. Bunu yalnız giriş tələbi tam bağlayardı, IP üzrə hədd isə toplu saxta səsi dayandırır.
- **Sual əvvəl moderatora düşür.** Moderator bunu söndürə bilər, onda sual dərhal görünür.
- **Səsvermənin nəticəsi səs verəndən sonra görünür** ki, çoxluğun seçimi təsir etməsin.
- **Böyük ekranda bir şey olur:** axırıncı seçilən sual və ya səsvermə.
- **İstək siyahıya yoxlamadan sonra düşür.** Yazılan e-poçta bir məktub gedir, sonra ünvan silinir.

### Onlayn görüş

- **Qonaq linklə, hesabsız qoşulur,** aparıcı buraxana qədər qapıda gözləyir. Eyni qonaq səhifəni yeniləyəndə ikinci adam olmur.
- **Dinləyici tədbirlərdə** kameranı və mikrofonu yalnız aparıcının söz verdiyi adam aça bilir.
- **Ekranda ən çox 24 video** görünür, qalanlar siyahıdadır.

### Sertifikat və diplom

- **Kurs sənədi qrup bitəndən sonra verilir.** Yekun bal tam faizə yuvarlaqlaşır və həddlə müqayisə olunur. Hədləri kurs müəyyən edir (susmaya görə 60% və 85%).
- **Tədbir sertifikatı yalnız gələnə gedir,** bir biletə bir sənəd.
- **Hər sənədin nömrəsi və QR kodu var,** hər kəs `/sertifikat` səhifəsində yoxlaya bilər. Yenidən verilən sənəd nömrəsini saxlayır. Ləğv olunanın PDF-i bağlanır.
- **Valideyn uşağının sənədlərini öz hesabında görür.**

### Kurs

- **Müraciətdən qrupa:** kurs meneceri müraciəti qəbul edəndə şagird hesabı yaranır və dəvət gedir. İşçinin e-poçtu yazılıbsa, hesabına şagird rolu verilmir.
- **Məşq qiymətə toxunmur.** Sual məşqə yalnız müəllim bankda icazə verəndə düşür.
- **Nailiyyət yarış deyil:** hər kəs yalnız özününkünü görür.

### Pul

- **Yarımçıq ay dərslərin sayına görə hesablanır.** Hər həftəlik dərs vaxtı üçün ən azı 4 dərs olan ay tam sayılır.
- **Borca görə bağlama söndürülüb.** Admin gün sayını yazanda materiallar bağlanır, qiymətlər və ödəniş açıq qalır.
- **Sınaq ödənişi real gəlirə qarışmır:** maliyyə səhifəsində ayrıca baxılır.

### Bildiriş, admin, sayt

- **Qayıb bildirişi dərs bitəndən 30 dəqiqə sonra gedir** ki, müəllim düzəliş edə bilsin. Bildirişdə balın özü yazılmır.
- **"Onun kimi bax"** yalnız oxumaqdır, 30 dəqiqəlikdir və jurnala düşür.
- **Səbət 30 günlükdür.** Tədbir müraciətləri səbətə düşmür: orada şəxsi məlumat var, silinən dərhal silinir.
- **Excel ilə yalnız şagird, müəllim və valideyn əlavə olunur.** İşçi hesabları tək-tək yaradılır.
- **Təmir rejimində** bilet, görüş və sertifikat səhifələri açıq qalır.
- **Ana səhifəyə şəkil seçiləndə** 3D zalın yerinə o görünür. Boş qalan mətn saytın öz mətnidir.
- **İcmal icazəyə görədir:** hər işçi yalnız öz hissəsini görür. Davamiyyət son 30 gündür, üzrlü qayıb sayılmır.
- **Qrafikdə iki rəng** (`series1`, `series2`) rəng korluğu üçün yoxlanıb. Hər qrafikin cədvəl görünüşü var.
- **Haqqımızda, qaydalar və məxfilik mətnləri başlanğıc nümunədir.** Real mətni sayt sahibi yazmalıdır.
- **Hələ yoxdur:** real bank (müqavilə lazımdır), SMS (pullu xidmətdir), şəxsi proqram və iştirakçı tanışlığı, AI köməkçi, qrupla tədbirə getmək, cədvəllərdə saxlanmış görünüş və toplu əməliyyat, sponsorlar bölməsi, ayrıca media kitabxanası.

## Mərhələ 10

- **CSP nonce-suz.** Skriptdə `'unsafe-inline'` qalır: nonce hər səhifəni hər sorğuda yenidən yığdırardı. Xarici skript, çərçivə və forma ünvanı bağlıdır. `LIVEKIT_URL` build zamanı oxunur, dəyişsə, sayt yenidən yığılmalıdır.
- **Next `-H` olmadan başladılır.** `-H 127.0.0.1` ilə dil yönləndirməsi xarici ünvan sayılır: proksi arxasında dövr və ya 500 verir. Port systemd qaydası ilə bağlanır.
- **Excalidraw-ın köhnə paketləri** (nanoid, lodash-es, katex) `overrides` ilə yenilənib, `pnpm audit --prod` təmizdir.
- **Hesabın silinməsi adsızlaşdırmadır.** Şagirdin işləri, faylları, davamiyyəti, yazışması və kurs sertifikatı silinir. Hesablar və jurnal qalır, ad və e-poçt əvəzlənir. Biletlər e-poçtla alınır və hesaba bağlı deyil, ona görə silinmir. Yalnız super admin edə bilər, super adminin özü əvvəl rolunu itirməlidir.
- **Məlumat surətində quizin balı yoxdur:** müəllim nəticəni açmamış ola bilər. Bal kabinetdə görünür.
- **Köhnə girişlər** (IP, cihaz): vaxtı bitən dərhal, bağlanan 30 gün sonra silinir.
- **Docker şəkli yoxdur**, systemd və Caddy seçilib: bir server üçün daha sadədir. Redis və MinIO istifadə olunmur.
- **Nüsxə və sətir sayı eyni andan** (`pg_export_snapshot`) götürülür. Bərpa heç vaxt mövcud bazanın üstünə yazmır.
- **Lövhənin şriftləri** özümüzdən gəlir. Excalidraw siyahıya ehtiyat kimi `esm.sh` də yazır, CSP onu bağlayır. Konsoldakı bu qeyd zərərsizdir.

Ölçü (istehsal yığımı, eyni cihaz): ana səhifə LCP 1,2 s (noutbuk) və 1,0 s (telefon), CLS 0; siyahı səhifələri 0,7-1,2 s. Kadr: noutbuk 48 (ekranın limiti), telefon 48, sürüşdürəndə 33. Giriş və kabinetlər telefonda 2,2-3,7 s: məzmun hesab yoxlanandan sonra çıxır, bu səhifələr axtarışda deyil.

## Təqdimat versiyası (Render + Neon + Cloudinary)

- **İstifadəçinin qərarı (25.12.2026):** təqdimat üçün kiçik pulsuz quruluş kifayətdir. Real server yolu (deploy/YAYIM.md) olduğu kimi qalır.
- **Bir xidmət:** API, sayt və kiçik proksi eyni serverdədir (`scripts/render.mjs`). Sayt və API bir ünvandadır, giriş kukiləri və WebSocket dəyişmədən işləyir. Netlify lazım olmadı.
- **Cloudinary yalnız fayl anbarıdır:** fayllar bağlı ("authenticated") saxlanır və saytın öz icazə yoxlamasından keçib verilir. Açıq CDN linki verilsəydi, dərs faylını hər kəs aça bilərdi.
- **Ölçü** (Windows, 240 sorğudan sonra): 457 MB, Render-in həddi 512 MB. Çox adam üçün deyil.

## Əhatədən çıxarılanlar

İstifadəçinin qərarı (25.12.2026): AI köməkçi, iştirakçıların tanışlığı və şəxsi proqramı, qrupu tədbirə bağlamaq, cədvəllərdə yadda saxlanan görünüş və toplu əməliyyat, sponsor bölməsi, media kitabxanası yazılmır.
