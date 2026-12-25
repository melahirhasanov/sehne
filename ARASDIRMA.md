# Araşdırma: oxşar layihələr və onlardan götürülənlər

Məlumat axtarış nəticələrinə əsaslanır, saytların özünə girib funksiyaları əl ilə sınamamışam.

## Tədbirlər: xarici

| Layihə | Nə edir | Bizə nə götürdük |
|---|---|---|
| [Luma](https://help.luma.com/p/waitlist) | [Təsdiqlə qeydiyyat](https://help.luma.com/p/payment-require-approval), gözləmə siyahısı, [QR ilə giriş](https://help.luma.com/p/managing-your-guest-list), toplu mesaj | Qeydiyyat rejimləri, skaner (C4, C7) |
| [Web Summit](https://sites.google.com/websummit.com/lis-speakersupporthub/networking) | Tətbiqdə iştirakçı axtarışı, görüş təyini, şəxsi proqram | Tanışlıq və şəxsi proqram (C6) |
| [TED](https://www.ted.com/pages/virtual-events-at-ted) | Şəxsi cədvəl, spiker siyahısı, iştirakçılar arası mesaj | Şəxsi proqram, qonaq səhifələri |
| [Fane](https://www.fane.co.uk/about) (Britaniya) | Yazıçı və məşhurlarla canlı söhbət tədbirləri qurur. Sənin ideyana ən yaxın model | "Məşhurla görüş" tipi, qonaq profilləri |
| [Authors Unbound](https://authorsunbound.com/?p=29259) | İmza üçün ayrıca pulsuz qeydiyyat məsləhət görür | İmza günü rejimi (C5) |
| [Ticket Fairy](https://www.ticketfairy.com/blog/author-talks-signings-cookbook-sales-at-food-festivals-monetising-culture-without-blocking-service) | Festivalda 30 dəqiqəlik imza aralıqları nümunəsi | Vaxt aralığı və növbə (C5) |

## Tədbirlər: Azərbaycan

| Layihə | Nə edir | Nəticə |
|---|---|---|
| [iTicket.az](https://iticket.az/en/page/about) | 2016-dan konsert, teatr, festival, idman biletləri | Güclü bilet satışıdır. Tapdığım mənbələrdə imza günü növbəsi və ya spikerə sual kimi funksiya görünmədi |
| [Bakı Konqres Mərkəzi](https://www.cvent.com/venues/ru-RU/baku/cvb/baku-convention-center/venue-bcae251f-ed75-452f-8a6f-8892e48ad85b) | 3500 nəfərə qədər zal, konfrans və seminarlar | Böyük tədbir üçün məkan nümunəsi, zal xəritəsi ehtiyacı |
| [ADZONE 360 və digər agentliklər](https://techbehemoths.com/companies/event-marketing-planning/baku) | Bakıda tədbir, kreativ və istehsal xidmətləri (kataloq məlumatı) | "Tədbir təşkil et" sifariş forması (C8) |

Yerli imza günü platforması axtardım, uyğun nəticə çıxmadı. Bu, bazarda belə sayt olmadığını sübut etmir.

## Kurs sistemi

| Layihə | Nə edir | Bizə nə götürdük |
|---|---|---|
| [Google Classroom](https://workspaceupdates.googleblog.com/2026/07/redesigned-google-classroom-homepage-with-tailored-views-based-on-users-role.html) | 2026-da ana səhifəni rola görə ayırdı: müəllimə yoxlanacaq işlər, şagirdə son tarixlər | Ayrı kabinetlər, "Bu gün" ekranı (D3, D4) |
| [Google Meet](https://support.google.com/edu/classroom/answer/10090454?hl=en) | Davamiyyət hesabatı, [kiçik otaqlar, sorğu, əl qaldırma](https://support.google.com/a/users/answer/12035416) | Video dərs və avtomatik qayıb (D8, D9) |
| [Classtime](https://www.trustradius.com/products/classtime) | Canlı nəticə, çoxlu sual tipi | Canlı cədvəl, sual tipləri (D5, D6) |
| [Classtime komanda oyunları](https://help.classtime.com/en/articles/13707-how-to-set-up-the-team-challenge-endangered-species) | Komandalar düzgün cavabla ortaq məqsədə gedir | Komanda çağırışı (D6) |
| [E-jurnal (Elm və Təhsil Nazirliyi)](https://edu.gov.az/az/news-and-updates/20563-1) | Məktəblərdə elektron jurnal və gündəlik. [Valideyn qiymət və davamiyyəti izləyir](https://qebulol.az/e-jurnal/) | Valideyn kabineti, tanış jurnal məntiqi |
| [Tədris mərkəzi CRM-ləri](https://www.umaicrm.kz/en) | Cədvəl, ödəniş, qrup idarəsi | Təhsil haqqı və borc nəzarəti (D10) |

## Texniki mənbələr

- [LiveKit webhook-ları](https://docs.livekit.io/intro/basics/rooms-participants-tracks/webhooks-events.md): davamiyyət üçün əsas, amma çatmasına zəmanət yoxdur. Promptda ikinci yoxlama buna görə var.
- [LiveKit Egress](https://docs.livekit.io/transport/media/ingress-egress/egress/): öz serverində dərs yazısı üçün ayrıca qurulur.
- [React Three Fiber performansı](https://r3f.docs.pmnd.rs/advanced/scaling-performance) və [Next.js lazy loading](https://nextjs.org/docs/app/guides/lazy-loading): B3 qaydalarının əsası.
- [Epoint](https://creativegroup.az/en/blog/epoint-az-odenis-sistemi-inteqrasiyasi): yerli ödəniş variantı. Rəsmi API sənədini özündən almaq lazımdır.

## Mənim əlavə etdiyim ideyalar

Bunlar konkret saytdan götürülməyib:

1. **Canlı imza növbəsi:** telefonda "indi 42, sən 57", kitaba yazılacaq ad əvvəlcədən.
2. **"Kimi görmək istəyirsən?":** tədbir pulu xərclənməmiş real tələbi ölçür.
3. **Yerdən səhnəyə 3D baxış:** 3D burada bəzək deyil, bilet seçməyə kömək edir.
4. **Erkən xəbərdarlıq:** geri qalan şagird müəllimə səbəbi ilə göstərilir.
5. **Tədbir və kurs bağlantısı:** qrup tədbirə gedir, iştirak davamiyyətə yazılır. İki hissəni bir sayt edən budur.
