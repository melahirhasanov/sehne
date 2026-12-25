import { EMPTY_TEXT, type EventFormat, type Localized, type Question, slugify } from '@sehne/shared';
import { searchText } from '../src/events/json.js';
import type { MediaService } from '../src/media/media.service.js';
import { inviteCode } from '../src/tickets/codes.js';
import type { PrismaService } from '../src/prisma/prisma.service.js';

const t = (az: string, ru: string, en: string): Localized => ({ az, ru, en });

/** Uydurma adamlar, məkanlar və tədbirlər. Yalnız lokal inkişaf üçündür. */
const GUESTS = [
  { name: t('Nigar Səfərli', 'Нигяр Сафарли', 'Nigar Safarli'), role: t('Yazıçı', 'Писательница', 'Writer'), bio: t('Bakının köhnə məhəllələri haqqında üç romanın müəllifidir.\n\nOxucularla görüşdə ən çox qaralamalarından danışmağı sevir.', 'Автор трёх романов о старых кварталах Баку.\n\nНа встречах с читателями больше всего любит рассказывать о черновиках.', 'Author of three novels about the old quarters of Baku.\n\nAt readings she most enjoys talking about her drafts.') },
  { name: t('Rauf Kəngərli', 'Рауф Кенгерли', 'Rauf Kangarli'), role: t('Aktyor', 'Актёр', 'Actor'), bio: t('İyirmi ildir teatr səhnəsindədir. Son illər gənc aktyorlara dərs deyir.', 'Двадцать лет на театральной сцене. В последние годы преподаёт молодым актёрам.', 'Twenty years on the theatre stage. In recent years he teaches young actors.') },
  { name: t('Ülkər Vəliyeva', 'Улькер Велиева', 'Ulkar Valiyeva'), role: t('Sahibkar', 'Предприниматель', 'Entrepreneur'), bio: t('İki kiçik şirkət qurub, birini bağlayıb, hər ikisindən açıq danışır.', 'Основала две небольшие компании, одну закрыла и открыто рассказывает об обеих.', 'She founded two small companies, closed one, and speaks openly about both.') },
  { name: t('Tamerlan Quliyev', 'Тамерлан Гулиев', 'Tamerlan Guliyev'), role: t('Musiqiçi', 'Музыкант', 'Musician'), bio: t('Kamança və gitara üçün akustik musiqi yazır.', 'Пишет акустическую музыку для кяманчи и гитары.', 'He writes acoustic music for kamancha and guitar.') },
];
const VENUES = [
  { name: t('Səhnə evi', 'Дом сцены', 'Stage House'), address: t('Bakı, Nümunə küçəsi 12', 'Баку, улица Примерная 12', '12 Sample Street, Baku'), lat: 40.3725, lng: 49.8372, halls: [t('Böyük zal', 'Большой зал', 'Main hall'), t('Kiçik zal', 'Малый зал', 'Small hall')] },
  { name: t('Kitab həyəti', 'Книжный дворик', 'Book Courtyard'), address: t('Bakı, Oxucu küçəsi 5', 'Баку, улица Читателей 5', '5 Reader Street, Baku'), lat: 40.3667, lng: 49.8352, halls: [t('Oxu zalı', 'Читальный зал', 'Reading room')] },
];
type Sample = { title: Localized; summary: Localized; description: Localized; type: string; format: EventFormat; day: number; hour: number; length: number; venue: number | null; hall?: number; guests: number[]; age?: number; cover?: boolean; draft?: boolean; full?: boolean };
const EVENTS: Sample[] = [
  { title: t('Küləyin yaddaşı', 'Память ветра', 'Memory of the Wind'), summary: t('Yeni romanın ilk imza günü və qısa oxu.', 'Первая автограф-сессия нового романа и короткое чтение.', 'The first signing of a new novel, with a short reading.'), description: t('Müəllif romandan bir fəsil oxuyacaq, sonra kitabları imzalayacaq.\n\nKitabı evdən gətirə və ya yerində ala bilərsən.', 'Автор прочитает одну главу романа, а затем подпишет книги.\n\nКнигу можно принести с собой или купить на месте.', 'The author will read one chapter and then sign books.\n\nBring your own copy or buy one at the venue.'), type: 'imza-gunu', format: 'LIVE', day: 9, hour: 15, length: 3, venue: 1, hall: 0, guests: [0] },
  { title: t('Bir axşam, iki kreslo', 'Один вечер, два кресла', 'One Evening, Two Chairs'), summary: t('Səhnədə iki kreslo, hazır sual yoxdur. Aktyorla açıq söhbət.', 'Два кресла на сцене и ни одного готового вопроса. Открытый разговор с актёром.', 'Two chairs on stage and no prepared questions. An open talk with an actor.'), description: t('Birinci saat söhbətdir: ilk rol, uğursuz tamaşa, səhnə qorxusu.\n\nİkinci hissədə mikrofon zala keçir:\n- hər kəs bir sual verə bilər\n- sualı əvvəlcədən yazmaq lazım deyil\n- sonda şəkil çəkdirmək üçün yarım saat vaxt var', 'Первый час посвящён разговору: первая роль, провальный спектакль, страх сцены.\n\nВо второй части микрофон переходит в зал:\n- каждый может задать один вопрос\n- готовить вопрос заранее не нужно\n- в конце полчаса на фотографии', 'The first hour is a conversation about a first role, a failed play and stage fright.\n\nThen the microphone goes to the audience:\n- everyone may ask one question\n- no need to prepare it in advance\n- there is half an hour for photos at the end'), type: 'gorus', format: 'HYBRID', day: 16, hour: 19, length: 2.5, venue: 0, hall: 0, guests: [1, 0], age: 12, cover: true, full: true },
  { title: t('İlk şirkətim', 'Моя первая компания', 'My First Company'), summary: t('Bağlanan bir şirkətin real rəqəmləri üzərində seminar.', 'Семинар на реальных цифрах закрывшейся компании.', 'A seminar built on the real numbers of a company that closed.'), description: t('İlk ilin xərcləri, ilk işçi, ilk səhv qərar. Cədvəllər seminardan sonra iştirakçılara veriləcək.', 'Расходы первого года, первый сотрудник, первое неверное решение. Таблицы участники получат после семинара.', 'First-year costs, the first hire, the first wrong decision. Participants receive the spreadsheets afterwards.'), type: 'seminar', format: 'ONLINE', day: 23, hour: 11, length: 2, venue: null, guests: [2] },
  { title: t('Xəzər səsi', 'Голос Каспия', 'Voice of the Caspian'), summary: t('Kamança və gitara üçün akustik axşam.', 'Акустический вечер для кяманчи и гитары.', 'An acoustic evening for kamancha and guitar.'), description: t('Səs gücləndiricisi olmadan, bir saat yarım musiqi.', 'Полтора часа музыки без усилителей.', 'An hour and a half of music without amplifiers.'), type: 'konsert', format: 'LIVE', day: 44, hour: 20, length: 2, venue: 0, hall: 1, guests: [3], age: 6 },
  { title: t('Qaralamadan kitaba', 'От черновика к книге', 'From Draft to Book'), summary: t('Bir hekayəni birlikdə redaktə edirik.', 'Вместе редактируем один рассказ.', ''), description: t('Hər kəs öz mətnindən bir səhifə gətirir.', 'Каждый приносит страницу своего текста.', ''), type: 'master-klass', format: 'LIVE', day: 58, hour: 14, length: 3, venue: 1, hall: 0, guests: [0] },
  { title: t('Payız oxuları', 'Осенние чтения', 'Autumn Readings'), summary: t('Üç müəllif, üç hekayə.', 'Три автора, три рассказа.', 'Three authors, three stories.'), description: t('Hər müəllif iyirmi dəqiqə oxudu, sonra zalla söhbət etdi.', 'Каждый автор читал двадцать минут, затем говорил с залом.', 'Each author read for twenty minutes and then talked with the audience.'), type: 'gorus', format: 'LIVE', day: -40, hour: 18, length: 2, venue: 1, hall: 0, guests: [0, 1] },
  { title: t('Səhnə işığı necə qurulur', '', ''), summary: t('Zal işıqçısı ilə praktik dərs.', '', ''), description: EMPTY_TEXT, type: 'master-klass', format: 'LIVE', day: 70, hour: 12, length: 2, venue: 0, guests: [], draft: true },
];

/** Yalnız nümunə qonaq və məkanlar varsa, yarımçıq qalmış əvvəlki cəhddir: davam etmək olar. */
export async function onlySamples(prisma: PrismaService): Promise<boolean> {
  const [events, speakers, venues] = await Promise.all([prisma.event.count(), prisma.speaker.count({ where: { slug: { notIn: GUESTS.map(({ name }) => slugify(name.az)) } } }), prisma.venue.findMany({ select: { name: true } })]);
  return events + speakers === 0 && venues.every(({ name }) => VENUES.some((sample) => sample.name.az === (name as Localized).az));
}

export async function seedEvents(prisma: PrismaService, media: MediaService, poster: Buffer): Promise<number> {
  // Fayl anbarı işləmirsə, bazaya heç nə yazılmamış dayanır.
  const cover = await media.upload(poster);
  await media.setAlt(cover.id, t('Qırmızı pərdəli teatr səhnəsi', 'Театральная сцена с красным занавесом', 'A theatre stage with a red curtain'));
  const guests: { id: string }[] = [];
  for (const { name, role, bio } of GUESTS) guests.push(await prisma.speaker.upsert({ where: { slug: slugify(name.az) }, update: {}, create: { slug: slugify(name.az), name, role, bio, links: [], searchText: searchText(name, role) } }));
  const venues = [];
  for (const { halls, ...venue } of VENUES) {
    const include = { halls: { orderBy: { position: 'asc' } } } as const;
    const found = await prisma.venue.findFirst({ where: { name: { equals: venue.name } }, include });
    venues.push(found ?? await prisma.venue.create({ data: { ...venue, searchText: searchText(venue.name, venue.address), halls: { create: halls.map((name, position) => ({ name, position, capacity: position ? 80 : 300 })) } }, include }));
  }
  const types = new Map((await prisma.eventType.findMany()).map((type) => [type.slug, type.id]));

  const today = new Date(Date.now() + 4 * 3_600_000).toISOString().slice(0, 10);
  for (const item of EVENTS) {
    const start = new Date(new Date(`${today}T${String(item.hour).padStart(2, '0')}:00:00+04:00`).getTime() + item.day * 86_400_000);
    const at = (hours: number) => new Date(start.getTime() + hours * 3_600_000);
    const venue = item.venue === null ? null : venues[item.venue]!;
    const hallId = venue && item.hall !== undefined ? venue.halls[item.hall]!.id : null;
    await prisma.event.create({
      data: {
        slug: slugify(item.title.az), title: item.title, summary: item.summary, description: item.description, cancelReason: EMPTY_TEXT, format: item.format,
        refund: item.full ? t('Tədbirə 24 saat qalana qədər bileti qaytarmaq olar.', 'Билет можно вернуть не позднее чем за 24 часа до начала.', 'Tickets can be returned up to 24 hours before the start.') : EMPTY_TEXT,
        faq: item.full ? [{ question: t('Uşaqla gəlmək olar?', 'Можно прийти с ребёнком?', 'Can I bring a child?'), answer: t('Bəli, 12 yaşdan yuxarı.', 'Да, с 12 лет.', 'Yes, from the age of 12.') }, { question: t('Gecikən adam zala buraxılır?', 'Пускают ли опоздавших?', 'Are latecomers admitted?'), answer: t('Fasilədə daxil ola bilərsən.', 'Войти можно в перерыве.', 'You can enter during the break.') }] : [],
        sponsors: item.full ? [{ name: 'Nümunə Nəşriyyatı', url: '' }] : [],
        startsAt: start, endsAt: at(item.length), ageLimit: item.age ?? null, typeId: types.get(item.type)!, venueId: venue?.id ?? null, hallId, coverId: item.cover ? cover.id : null,
        status: item.draft ? 'DRAFT' : 'PUBLISHED', everPublished: !item.draft, publishAt: item.draft ? null : new Date(Math.min(Date.now(), start.getTime())),
        searchText: searchText(item.title, item.summary),
        speakers: { create: item.guests.map((index, position) => ({ speakerId: guests[index]!.id, position })) },
        sessions: {
          create: item.full
            ? [
                { startsAt: at(0), endsAt: at(1), title: t('Söhbət', 'Разговор', 'Conversation'), hallId, speakerId: guests[1]!.id },
                { startsAt: at(1), endsAt: at(1.25), title: t('Fasilə', 'Перерыв', 'Break') },
                { startsAt: at(1.25), endsAt: at(2.5), title: t('Zalın sualları', 'Вопросы зала', 'Questions from the audience'), hallId, speakerId: guests[0]!.id },
              ]
            : [],
        },
      },
    });
  }
  return EVENTS.length;
}

type SampleType = { name: Localized; description?: Localized; price: number; quantity: number; min?: number; max?: number; opensInDays?: number };
type SampleSale = { mode?: 'OPEN' | 'APPROVAL' | 'INVITE'; refundHours?: number | null; questions?: Question[]; types: SampleType[] };
/** Hər satış növü bir nümunədə görünsün: ödənişli, müraciətli, pulsuz, hələ açılmayan. */
const SALES: Record<string, SampleSale> = {
  'kuleyin-yaddasi': {
    questions: [
      { id: 'kitab', kind: 'YES_NO', label: t('Kitabı yerində almaq istəyirsən?', 'Хотите купить книгу на месте?', 'Would you like to buy the book on site?'), options: [], required: true },
      { id: 'haradan', kind: 'CHOICE', label: t('Tədbiri haradan eşitdin?', 'Откуда вы узнали о событии?', 'How did you hear about the event?'), options: [t('Dostumdan', 'От друга', 'From a friend'), t('Sosial şəbəkədən', 'Из соцсетей', 'On social media')], required: false },
    ],
    types: [
      { name: t('Adi bilet', 'Обычный билет', 'Standard'), price: 1000, quantity: 200 },
      { name: t('Tələbə', 'Студенческий', 'Student'), description: t('Girişdə tələbə bileti göstərilir', 'На входе нужен студенческий билет', 'Student card required at the entrance'), price: 500, quantity: 50, max: 2 },
      { name: t('VIP', 'VIP', 'VIP'), description: t('Birinci sıra', 'Первый ряд', 'Front row'), price: 3000, quantity: 1, max: 1 },
    ],
  },
  'bir-axsam-iki-kreslo': {
    types: [
      { name: t('Parter', 'Партер', 'Stalls'), price: 2500, quantity: 180 },
      { name: t('Dostlarla, 4 nəfər', 'С друзьями, от 4 человек', 'With friends, from 4 people'), description: t('Hər bilet 5 ₼ ucuzdur', 'Каждый билет дешевле на 5 ₼', 'Each ticket is 5 ₼ cheaper'), price: 2000, quantity: 80, min: 4, max: 8 },
    ],
  },
  'ilk-sirketim': { mode: 'APPROVAL', questions: [{ id: 'meqsed', kind: 'TEXT', label: t('Seminardan nə gözləyirsən?', 'Чего вы ждёте от семинара?', 'What do you expect from the seminar?'), options: [], required: true }], types: [{ name: t('İştirakçı', 'Участник', 'Participant'), price: 1500, quantity: 30, max: 2 }] },
  'xezer-sesi': { types: [{ name: t('Giriş', 'Вход', 'Admission'), price: 1200, quantity: 120, opensInDays: 7 }] },
  'qaralamadan-kitaba': { refundHours: null, types: [{ name: t('Pulsuz yer', 'Бесплатное место', 'Free place'), price: 0, quantity: 40, max: 2 }] },
};

/** Bilet satışı heç qurulmayıbsa, nümunə tədbirlərə əlavə olunur. Admin quran satışa toxunulmur. */
export async function seedSales(prisma: PrismaService): Promise<number> {
  if ((await prisma.eventSales.count()) + (await prisma.ticketType.count()) > 0) return 0;
  const events = await prisma.event.findMany({ where: { slug: { in: Object.keys(SALES) }, deletedAt: null, startsAt: { gt: new Date() } } });
  for (const { id, slug } of events) {
    const { mode = 'OPEN', refundHours = 24, questions = [], types } = SALES[slug]!;
    await prisma.eventSales.create({ data: { eventId: id, mode, refundHours, questions, inviteCode: inviteCode() } });
    for (const [position, { name, description = EMPTY_TEXT, price, quantity, min = 1, max = 10, opensInDays }] of types.entries()) {
      await prisma.ticketType.create({ data: { eventId: id, name, description, price, quantity, minPerOrder: min, maxPerOrder: max, position, salesFrom: opensInDays ? new Date(Date.now() + opensInDays * 86_400_000) : null } });
    }
  }
  const promo = events.find((event) => event.slug === 'kuleyin-yaddasi');
  if (promo && !(await prisma.promoCode.count())) await prisma.promoCode.create({ data: { code: 'SEHNE20', eventId: promo.id, kind: 'PERCENT', value: 20, maxUses: 100 } });
  return events.length;
}
