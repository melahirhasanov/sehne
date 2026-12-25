# Yayım təlimatı

Bir Linux server hər şeyi daşıyır: sayt, API, baza, video, ehtiyat nüsxə. Addımlar Ubuntu 24.04 üçündür. `sehne.example` hər yerdə sənin domenindir.

> Bu fayllar Windows kompüterdə hazırlanıb. Ehtiyat nüsxə, bərpa və monitorinq skriptləri sınanıb. systemd, Caddy və `release.sh` real serverdə hələ işləməyib: ilk yayımda hər addımın sonundakı yoxlamanı et.

## Əvvəlcədən lazımdır

1. **Domen** (illik ödənişlidir). Üç A yazısı serverin IP-sinə baxmalıdır: `sehne.example`, `www`, `video`.
2. **Server.** Pulsuz variant: Oracle Cloud Always Free, Ampere (ARM). 2026-da mənbələr limitin 2 prosessor və 12 GB-a endirildiyini yazır, ona görə `VM.Standard.A1.Flex`, **2 OCPU, 12 GB**, 100 GB disk seç. Qeydiyyatda kart istənilir. Oracle boş dayanan pulsuz serveri geri ala bilər və pulsuz planda boş yer tapılmaya bilər. Ona görə nüsxəni başqa yerdə də saxla. Ödənişli istənilən VPS (2 prosessor, 4 GB+) eyni addımlarla işləyir.
3. **Poçt (SMTP).** Serverdə məcburidir. Brevo-nun pulsuz planı gündə 300 məktub verir. Domeni orada təsdiqlə (SPF, DKIM), yoxsa məktublar spama düşər.
4. **Kod.** Şəxsi (private) git anbarında olmalıdır.

**Pul barədə:** bank hələ qoşulmayıb. `DEMO_CARD` rejimində hər kəs pullu bileti pulsuz ala bilir. Real bank qoşulana qədər yalnız pulsuz tədbirləri aç.

## 1. Portlar

Bulud panelində (Security List) və serverdə aç: 80/tcp, 443/tcp, 7881/tcp, 7882/udp. Oracle-ın Ubuntu şəklində daxili firewall ayrıca bağlıdır, qayda REJECT sətrindən **əvvəl** dayanmalıdır:

```bash
sudo iptables -L INPUT -n --line-numbers      # REJECT neçənci sətirdədir? Aşağıda 5 yazılıb
for p in 80 443 7881; do sudo iptables -I INPUT 5 -p tcp --dport $p -j ACCEPT; done
sudo iptables -I INPUT 5 -p udp --dport 7882 -j ACCEPT
sudo netfilter-persistent save
```

3000, 4000, 5432 və 7880 portlarını **açma**.

## 2. Proqramlar

```bash
sudo apt update && sudo apt upgrade -y
sudo apt install -y git curl postgresql-common ca-certificates
sudo /usr/share/postgresql-common/pgdg/apt.postgresql.org.sh -y
sudo apt install -y postgresql-17
curl -fsSL https://deb.nodesource.com/setup_22.x | sudo -E bash - && sudo apt install -y nodejs
```

Caddy: https://caddyserver.com/docs/install (Debian/Ubuntu bölməsi). LiveKit: https://github.com/livekit/livekit/releases, `linux_arm64` (Intel serverdə `linux_amd64`), sınanan versiya 1.14.1. Faylı `/usr/local/bin/livekit-server` et.

Yoxla: `node -v` (22.12+), `psql --version` (17), `caddy version`, `livekit-server --version`.

## 3. İstifadəçi, baza, qovluqlar

```bash
sudo useradd --system --create-home --shell /bin/bash sehne
sudo install -d -o sehne -g sehne -m 750 /srv/sehne /srv/sehne/releases
sudo install -d -o sehne -g sehne -m 700 /srv/sehne/media /srv/sehne/backup
sudo install -d -o root -g sehne -m 750 /etc/sehne
sudo -u postgres createuser --pwprompt sehne
sudo -u postgres createdb --owner sehne --encoding UTF8 --locale C --template template0 sehne
sudo -u sehne git clone <anbarın ünvanı> /srv/sehne/repo
```

Bərpa yeni baza yaradır, ona görə: `sudo -u postgres psql -c "ALTER ROLE sehne CREATEDB"`.

## 4. Ayarlar

```bash
cd /srv/sehne/repo/deploy
sudo install -o root -g sehne -m 640 env.example /etc/sehne/env
sudo install -o root -g sehne -m 640 livekit.yaml /etc/sehne/livekit.yaml
sudo cp Caddyfile /etc/caddy/Caddyfile
sudo cp systemd/* /etc/systemd/system/
sudo nano /etc/sehne/env           # boşluqları doldur
sudo nano /etc/sehne/livekit.yaml  # eyni LIVEKIT_API_SECRET
sudo nano /etc/caddy/Caddyfile     # öz domenin
```

Hər sirr üçün ayrıca: `openssl rand -base64 48 | tr -d '\n=+/'`. `/etc/sehne/env` faylının surətini şifrə menecerində saxla: ehtiyat nüsxəyə bilərəkdən düşmür, `TICKET_SECRET` itsə, satılmış biletlər işləmir.

## 5. İlk yayım

```bash
sudo systemctl daemon-reload
sudo systemctl enable sehne-api sehne-web
sudo systemctl enable --now sehne-livekit sehne-backup.timer sehne-watch.timer
sudo bash /srv/sehne/repo/deploy/release.sh main
sudo systemctl reload caddy
```

İlk super admin (dəvət linki poçta gedir):

```bash
sudo -u sehne bash -c 'set -a; . /etc/sehne/env; cd /srv/sehne/app/apps/api && node dist/cli/create-admin.js "Ad Soyad" ad@mail.com'
```

## 6. Yoxla

- `https://sehne.example`, `/ru`, `/en` və bir tədbir açılır.
- `https://sehne.example/api/v1/health` cavabı `"status":"ok"`.
- Dəvət linki poçta gəlir, giriş telefon kodu ilə işləyir.
- Pulsuz sınaq tədbirində bilet al, PDF məktubla gəlsin, `/admin/giris`-də telefonla oxut.
- `/admin/gorusler`-də görüş aç, telefonun **mobil internetindən** qoşul: səs və şəkil getməlidir.
- `sudo systemctl start sehne-watch; journalctl -u sehne-watch -n 20`: hamısı "qaydada".
- Kənardan `http://<server IP>:3000` **açılmır**.

## Yenilə və geri qaytar

`sudo bash /srv/sehne/repo/deploy/release.sh main`: yeni qovluqda yığır, bazanın nüsxəsini götürür, miqrasiya edir, keçir. Yeni versiya cavab verməsə, köhnə özü qayıdır. Miqrasiya geri qayıtmır: baza da pozulubsa, aşağıdakı bərpanı et.

## Ehtiyat nüsxə

Hər gecə 03:30-da `/srv/sehne/backup`-a yazılır (baza və yüklənən fayllar), 14 gün qalır. **Eyni serverdəki nüsxə server itəndə kömək etmir.** Həftədə ən azı bir dəfə öz kompüterinə köçür:

```bash
scp -r ubuntu@sehne.example:/srv/sehne/backup/<ən yeni qovluq> .
```

Qovluq yalnız `sehne` istifadəçisinə açıqdır, əvvəl `sudo cp -r` ilə öz qovluğuna köçürüb oxuma icazəsi ver. İçində şəxsi məlumat var: şifrəli diskdə saxla. Silinən hesab köhnə nüsxələrdə 14 günə qədər qalır. Nüsxədən bərpa etsən, o hesabı yenidən sil.

## Bərpa

Skript heç nəyin üstünə yazmır: yeni baza və yeni qovluq yaradır, fayl zədəsini və hər cədvəlin sətir sayını yoxlayır.

```bash
sudo -u sehne bash -c 'set -a; . /etc/sehne/env; cd /srv/sehne/app && node scripts/restore.mjs /srv/sehne/backup/<qovluq> sehne_yeni /srv/sehne/media_yeni'
```

"Bərpa düzgündür" yazılandan sonra:

1. `sudo systemctl stop sehne-api`
2. `/etc/sehne/env`-də `DATABASE_URL`-in sonunu `/sehne_yeni`, `MEDIA_DIR`-i `/srv/sehne/media_yeni` et.
3. `sudo systemctl edit sehne-api` və əlavə et: `[Service]`, `ReadWritePaths=/srv/sehne/media_yeni`.
4. `sudo systemctl start sehne-api`, 6-cı bölməni təkrarla. Köhnə bazanı bir həftədən tez silmə.

Bunu 3 ayda bir (1-ci addımdan əvvələ qədər) sına.

## Monitorinq

- **Serverin içindən:** `sehne-watch` 5 dəqiqədən bir sayt, API, baza, video, sertifikat, disk, nüsxə və məktub növbəsinə baxır. Nasazlıq iki dəfə ardıcıl görünsə, `ALERT_EMAIL`-ə yazır, düzələndə bir də yazır.
- **Kənardan:** server tam sönsə, özü xəbər verə bilmir. UptimeRobot kimi pulsuz xidmətdə `https://sehne.example/api/v1/health` ünvanını izlə.
- **Jurnal:** `journalctl -u sehne-api -f`. Xətaları seç: `journalctl -u sehne-api --since today | grep ERROR`.
- **Yeniləmə:** ayda bir `sudo apt upgrade` və lokalda `npx pnpm audit --prod`.
