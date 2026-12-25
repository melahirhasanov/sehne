# Dizayn: Zal

İnsan işıqları sönmüş teatr zalında oturub, pərdənin açılmasını gözləyir. Bütün sayt bu anın üstündə qurulur. Canlı nümunə: `/` və `/dizayn`.

## Harada nə qədər teatr

| Hissə | Rejim | 3D və hərəkət |
|---|---|---|
| Tədbirlər (açıq sayt) | İlk açılışda tünd, gündüz rejimi seçilə bilər | Tam səhnə: pərdə, işıq, kreslolar |
| Kurs | Susmaya görə açıq, istifadəçi tündə keçirə bilər | Yalnız nailiyyət anında kiçik hərəkət |
| Admin | Susmaya görə açıq, istifadəçi tündə keçirə bilər | Yoxdur |

Kurs açıqdır, çünki gündüz, saatlarla oxunur. Sayt rejimi bir il brauzerdə saxlanılır. Səhnənin üzərində başlıq hər iki rejimdə açıq rəngdədir.

## Rəng

Mənbə: `apps/web/lib/theme.ts`. Komponentdə hex yazılmır, yalnız token (`bg-accent`, `text-muted`).

| Token | Tünd | Açıq | Nə üçün |
|---|---|---|---|
| `bg` | `#2b0710` | `#faf5ea` | Səhifə fonu |
| `surface` | `#3d0d19` | `#fffdf8` | Bölmə, sahə |
| `ink` | `#ffeae0` | `#36070f` | Mətn |
| `muted` | `#e0a9a2` | `#70484a` | İkinci dərəcəli mətn |
| `line` | `#a85a62` | `#a9626b` | Xətt, çərçivə |
| `accent` | `#ffbd5c` | `#981430` | Əsas düymə, seçilmiş vəziyyət |
| `series1`, `series2` | `#c9821a`, `#4a90d9` | `#b3203f`, `#2a6fb0` | Yalnız qrafik. Rəng korluğu üçün yoxlanıb |
| `good`, `warn`, `bad` | | | Status. Həmişə ikon və ya sözlə birlikdə |

`accent` səhnə işığıdır: bir ekranda bir əsas hərəkətə düşür. Mətn kontrastı ən azı 4.5:1, testlə yoxlanır.

## Yazı

- **Başlıq:** Noto Serif Display, ensiz (62.5%), 800. Afişa kimi hündür və sıx.
- **Mətn:** Commissioner. Əsas mətn 16-18px, sətir ən çox 65-75 simvol.
- Başlığın üstündə kiçik etiket qoyulmur. Böyük hərflərlə yazılmış uzun mətn olmur.
- Cədvəldə və vaxtda rəqəmlər eyni enlidir (`nums`).
- `fi` liqaturası söndürülüb: nöqtəni udur, i isə ı-dan fərqli hərfdir.
- Yeni şrift yalnız ə, ğ, ı, İ, ş və ₼ yoxlanandan sonra əlavə olunur.

## Forma

- Künclər düzdür. Kölgə və şüşə effekti yoxdur, dərinliyi rəng və 3D verir.
- Siyahılar kart yox, nazik xətlə ayrılan sətirlərdir, teatr proqramı kimi.
- Toxunma sahəsi ən azı 44px, əsas düymə 48px.
- Klaviatura fokusu həmişə görünür: 3px, `ink` rəngində.

## Hərəkət

- Böyük hərəkət birdir: pərdə. Digər bölmələrə görünmə animasiyası qoyulmur.
- Düymə 150ms, vəziyyət keçidi 500ms, `cubic-bezier(0.22, 1, 0.36, 1)`.
- "Hərəkəti azalt" aktivdirsə, 3D yüklənmir, statik şəkil qalır və bütün məlumat görünür.

## 3D

- Material: məxmər, taxta, mis. İşıq isti sarıdır. Neon və parıltı yoxdur.
- Mətn həmişə HTML-dir, canvas yalnız dekorasiyadır.
- Səhnə növbəti tədbirin tipinə uyğun qurulur: söhbət üçün iki kreslo, imza günü üçün masa və kitab, seminar üçün kürsü, konsert üçün mikrofon və işıqlar. Afişa səhnənin ortasından asılır.
- Tədbir səhifəsində bir obyekt var: kitab və qələm, mikrofon və ya səhnə işıqları. Sürüşdürdükcə açılır.
- Hər səhnənin statik variantı var. Hamısına `/dizayn` səhifəsində baxmaq olur.
- Kadr sürəti düşəndə piksel sıxlığı avtomatik azalır.

## Mətnin tonu

Qısa, isti, "sən" ilə. Düymə nə edəcəyini deyir: "Bilet al", "Bileti qaytar". Xəta nə olduğunu və nə etməli olduğunu yazır.
