import type { CertificateKind, Locale } from '@sehne/shared';
import type { MailKind } from './stock.js';

type Values = { name: string; event: string; when: string; number: string; amount: string; link: string; until: string; reason: string };
type Text = (v: Values) => [subject: string, ...lines: string[]];

/** Məktublar qısadır: nə oldu və indi nə etmək lazımdır. Boş sətir göndərilmir. */
export const MAIL: Record<MailKind, Record<Locale, Text>> = {
  tickets: {
    az: (v) => [`Biletin hazırdır: ${v.event}`, `${v.event}\n${v.when}`, 'Bilet PDF kimi əlavə olunub. Girişdə telefondan QR kodu göstərmək kifayətdir.', `Sifariş ${v.number}, məbləğ ${v.amount}. Qəbz, biletlər və qaytarma:`, v.link],
    ru: (v) => [`Ваш билет: ${v.event}`, `${v.event}\n${v.when}`, 'Билет приложен в PDF. На входе достаточно показать QR-код с телефона.', `Заказ ${v.number}, сумма ${v.amount}. Чек, билеты и возврат:`, v.link],
    en: (v) => [`Your ticket: ${v.event}`, `${v.event}\n${v.when}`, 'Your ticket is attached as a PDF. Showing the QR code on your phone is enough at the entrance.', `Order ${v.number}, total ${v.amount}. Receipt, tickets and refunds:`, v.link],
  },
  review: {
    az: (v) => [`Müraciətin qəbul olundu: ${v.event}`, 'Təşkilatçı müraciətinə baxıb qərarını bu ünvana yazacaq. Hələ heç nə ödəməmisən.', v.link],
    ru: (v) => [`Заявка принята: ${v.event}`, 'Организатор рассмотрит заявку и напишет решение на этот адрес. Вы ещё ничего не оплатили.', v.link],
    en: (v) => [`Application received: ${v.event}`, 'The organiser will review it and email you the decision. You have not paid anything yet.', v.link],
  },
  approved: {
    az: (v) => [`Müraciətin təsdiqləndi: ${v.event}`, `Yerin ${v.until} tarixinə qədər saxlanılır. Məbləğ ${v.amount}. Ödəmək üçün:`, v.link],
    ru: (v) => [`Заявка одобрена: ${v.event}`, `Место сохраняется до ${v.until}. Сумма ${v.amount}. Оплатить:`, v.link],
    en: (v) => [`Application approved: ${v.event}`, `Your place is held until ${v.until}. Total ${v.amount}. Pay here:`, v.link],
  },
  rejected: {
    az: (v) => [`Müraciətin qəbul olunmadı: ${v.event}`, 'Təəssüf ki, təşkilatçı bu dəfə yer ayıra bilmədi.', v.reason, v.link],
    ru: (v) => [`Заявка отклонена: ${v.event}`, 'К сожалению, в этот раз организатор не смог выделить место.', v.reason, v.link],
    en: (v) => [`Application declined: ${v.event}`, 'Unfortunately, the organiser could not offer you a place this time.', v.reason, v.link],
  },
  offer: {
    az: (v) => [`Yer açıldı: ${v.event}`, `Növbədə sıra sənə çatdı. Yer ${v.until} tarixinə qədər sənindir, məbləğ ${v.amount}. Bileti götürmək üçün:`, v.link],
    ru: (v) => [`Место освободилось: ${v.event}`, `Подошла ваша очередь. Место за вами до ${v.until}, сумма ${v.amount}. Получить билет:`, v.link],
    en: (v) => [`A place opened up: ${v.event}`, `It is your turn. The place is yours until ${v.until}, total ${v.amount}. Get the ticket:`, v.link],
  },
  transfer: {
    az: (v) => [`Sənə bilet göndərildi: ${v.event}`, `${v.event}\n${v.when}`, 'Bilet artıq sənin adınadır və PDF kimi əlavə olunub:', v.link],
    ru: (v) => [`Вам передали билет: ${v.event}`, `${v.event}\n${v.when}`, 'Билет теперь на ваше имя и приложен в PDF:', v.link],
    en: (v) => [`You received a ticket: ${v.event}`, `${v.event}\n${v.when}`, 'The ticket is now in your name and attached as a PDF:', v.link],
  },
  refunded: {
    az: (v) => [`Pul qaytarıldı: ${v.amount}`, `${v.event}, sifariş ${v.number}. Məbləğ ödədiyin karta qayıdır, qaytarılan biletlər artıq işləmir.`, v.link],
    ru: (v) => [`Возврат: ${v.amount}`, `${v.event}, заказ ${v.number}. Деньги вернутся на карту оплаты, возвращённые билеты больше не действуют.`, v.link],
    en: (v) => [`Refund: ${v.amount}`, `${v.event}, order ${v.number}. The money goes back to the card you paid with. Refunded tickets no longer work.`, v.link],
  },
  refund_rejected: {
    az: (v) => [`Qaytarma sorğusu qəbul olunmadı: ${v.event}`, 'Biletin işləyir, tədbirə gələ bilərsən.', v.reason, v.link],
    ru: (v) => [`Запрос на возврат отклонён: ${v.event}`, 'Ваш билет действует, вы можете прийти на событие.', v.reason, v.link],
    en: (v) => [`Refund request declined: ${v.event}`, 'Your ticket still works and you can attend.', v.reason, v.link],
  },
  late_refund: {
    az: (v) => [`${v.amount} qaytarılır`, `${v.event}: ödəniş yer artıq saxlanmayanda və ya sifariş ödəniləndən sonra gəldi. Məbləğ bütövlükdə karta qayıdır.`, v.link],
    ru: (v) => [`Возвращаем ${v.amount}`, `${v.event}: оплата пришла, когда бронь уже закончилась или заказ был оплачен. Вся сумма вернётся на карту.`, v.link],
    en: (v) => [`Refunding ${v.amount}`, `${v.event}: the payment arrived after the hold ended or the order was already paid. The full amount goes back to your card.`, v.link],
  },
  near: {
    az: (v) => [`Növbən yaxınlaşır: ${v.event}`, 'Səndən əvvəl bir neçə nəfər qalıb. İmza masasına yaxınlaş, canlı növbə bilet səhifəndədir:', v.link],
    ru: (v) => [`Скоро ваша очередь: ${v.event}`, 'Перед вами осталось несколько человек. Подойдите к столу автографов, живая очередь на странице билета:', v.link],
    en: (v) => [`Almost your turn: ${v.event}`, 'Only a few people are ahead of you. Please come to the signing table. The live queue is on your ticket page:', v.link],
  },
  event_cancelled: {
    az: (v) => [`Tədbir ləğv olundu: ${v.event}`, v.reason, 'Ödəniş etmisənsə, bu səhifədən pulu geri istə:', v.link],
    ru: (v) => [`Событие отменено: ${v.event}`, v.reason, 'Если вы оплачивали билет, запросите возврат на этой странице:', v.link],
    en: (v) => [`Event cancelled: ${v.event}`, v.reason, 'If you paid for a ticket, request your refund on this page:', v.link],
  },
};
/** Bilet məktubuna əlavə olunur. */
export const SIGNING_NOTE: Record<Locale, { slot: (time: string) => string; pick: string }> = {
  az: { slot: (time) => `İmza vaxtın: ${time}. Nömrən və kitaba yazılacaq ad bilet səhifəsindədir.`, pick: 'İmza vaxtını hələ seçməmisən. Aşağıdakı linkdən seç.' },
  ru: { slot: (time) => `Время автографа: ${time}. Ваш номер и имя для подписи на странице билета.`, pick: 'Вы ещё не выбрали время автографа. Выберите его по ссылке ниже.' },
  en: { slot: (time) => `Your signing time: ${time}. Your number and the name for the book are on the ticket page.`, pick: 'You have not chosen a signing time yet. Choose it at the link below.' },
};
type RequestText = [subject: string, text: string];
export const REQUEST_MAIL: Record<Locale, RequestText> = {
  az: ['Müraciətin bizdədir', 'Tədbir haqqında yazdıqlarını aldıq. Komandamız baxıb bu ünvana və ya telefonuna cavab verəcək.'],
  ru: ['Ваша заявка у нас', 'Мы получили описание вашего события. Наша команда изучит его и ответит на этот адрес или по телефону.'],
  en: ['We have your request', 'We received the details of your event. Our team will review them and reply to this address or by phone.'],
};
export const HELLO: Record<Locale, string> = { az: 'Salam', ru: 'Здравствуйте', en: 'Hello' };
export const DEMO_NOTE: Record<Locale, string> = { az: 'Sınaq rejimi: kartdan pul çıxmır.', ru: 'Тестовый режим: деньги с карты не списываются.', en: 'Test mode: no money is taken from the card.' };

type Pair = [subject: string, text: string];
export const CERTIFICATE_MAIL: Record<Locale, Record<CertificateKind, (title: string) => Pair>> = {
  az: {
    EVENT: (title) => [`İştirak sertifikatın: ${title}`, `"${title}" tədbirində iştirak etdiyin üçün sertifikatın hazırdır. PDF əlavə olunub, sənədi istənilən vaxt bu səhifədə yoxlamaq olur:`],
    COURSE: (title) => [`Sertifikatın hazırdır: ${title}`, `Təbrik edirik, "${title}" kursunu bitirdin. Sertifikat PDF kimi əlavə olunub, sənədi istənilən vaxt bu səhifədə yoxlamaq olur:`],
    DIPLOMA: (title) => [`Diplomun hazırdır: ${title}`, `Təbrik edirik, "${title}" kursunu yüksək nəticə ilə bitirdin. Diplom PDF kimi əlavə olunub, sənədi istənilən vaxt bu səhifədə yoxlamaq olur:`],
  },
  ru: {
    EVENT: (title) => [`Ваш сертификат участника: ${title}`, `Сертификат участника события «${title}» готов. PDF приложен, документ всегда можно проверить на этой странице:`],
    COURSE: (title) => [`Ваш сертификат готов: ${title}`, `Поздравляем с окончанием курса «${title}». PDF приложен, документ всегда можно проверить на этой странице:`],
    DIPLOMA: (title) => [`Ваш диплом готов: ${title}`, `Поздравляем, вы окончили курс «${title}» с высоким результатом. PDF приложен, документ всегда можно проверить на этой странице:`],
  },
  en: {
    EVENT: (title) => [`Your certificate of attendance: ${title}`, `Your certificate for attending "${title}" is ready. The PDF is attached, and anyone can verify it on this page:`],
    COURSE: (title) => [`Your certificate is ready: ${title}`, `Congratulations on completing "${title}". The PDF is attached, and anyone can verify it on this page:`],
    DIPLOMA: (title) => [`Your diploma is ready: ${title}`, `Congratulations on completing "${title}" with distinction. The PDF is attached, and anyone can verify it on this page:`],
  },
};
export const APPLICATION_MAIL: Record<Locale, (course: string) => Pair> = {
  az: (course) => [`Müraciətin bizdədir: ${course}`, `"${course}" kursuna müraciətini aldıq. Qrup və dərs vaxtını razılaşdırmaq üçün sənə zəng edəcəyik və ya yazacağıq.`],
  ru: (course) => [`Ваша заявка у нас: ${course}`, `Мы получили заявку на курс «${course}». Позвоним или напишем, чтобы согласовать группу и время.`],
  en: (course) => [`We have your application: ${course}`, `We received your application for "${course}". We will call or email you to agree on a group and a time.`],
};
export const WISH_MAIL: Record<Locale, (name: string, event: string, when: string) => Pair> = {
  az: (name, event, when) => [`${name} gəlir`, `Görmək istədiyin qonaq "${event}" tədbirindədir: ${when}. Biletlər bu səhifədə:`],
  ru: (name, event, when) => [`${name} приезжает`, `Гость, которого вы хотели увидеть, участвует в событии «${event}»: ${when}. Билеты на этой странице:`],
  en: (name, event, when) => [`${name} is coming`, `The guest you wanted to see is at "${event}": ${when}. Tickets are on this page:`],
};
