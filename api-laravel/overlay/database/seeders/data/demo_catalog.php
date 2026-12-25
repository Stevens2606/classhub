<?php

/*
 * Demo catalog for local development and screenshots: six high school courses, each with three
 * materials and one tryout of ten questions. Only seeded outside production (see DemoSeeder).
 */

$q = fn (string $body, array $options, string $correct, string $explanation) => [
    'body' => $body, 'options' => $options, 'correct_option' => $correct, 'explanation' => $explanation,
];

return [
    [
        'title' => 'Matematika Dasar: Aljabar dan Persamaan Linear',
        'description' => 'Bentuk aljabar, persamaan dan pertidaksamaan linear, sistem persamaan, serta fungsi untuk kelas 10.',
        'price' => 150000,
        'status' => 'published',
        'materials' => [
            ['title' => 'Ringkasan bentuk aljabar', 'type' => 'pdf', 'url' => 'https://example.com/classhub/matematika/bentuk-aljabar.pdf'],
            ['title' => 'Menyelesaikan persamaan linear satu variabel', 'type' => 'video', 'url' => 'https://example.com/classhub/matematika/persamaan-linear'],
            ['title' => 'Sistem persamaan linear dua variabel', 'type' => 'article', 'url' => 'https://example.com/classhub/matematika/spldv'],
        ],
        'tryout' => [
            'title' => 'Tryout Aljabar 1',
            'duration_minutes' => 20,
            'max_attempts' => 3,
            'pass_score' => 70,
            'questions' => [
                $q('Berapa nilai x jika 2x + 3 = 11?', ['3', '4', '5', '7'], 'B', 'Kurangi kedua ruas dengan 3: 2x = 8, lalu bagi dengan 2: x = 4.'),
                $q('Bentuk sederhana dari 3(x + 2) - x adalah ...', ['2x + 2', '2x + 6', '4x + 6', '3x + 2'], 'B', '3(x + 2) = 3x + 6, lalu 3x + 6 - x = 2x + 6.'),
                $q('Gradien garis y = -2x + 5 adalah ...', ['5', '2', '-2', '-5'], 'C', 'Pada y = mx + c, gradiennya m. Jadi gradiennya -2.'),
                $q('Jika x + y = 10 dan x - y = 2, nilai x adalah ...', ['4', '5', '6', '8'], 'C', 'Jumlahkan kedua persamaan: 2x = 12, jadi x = 6 (dan y = 4).'),
                $q('Nilai x positif yang memenuhi x² - 9 = 0 adalah ...', ['1', '3', '9', '81'], 'B', 'x² = 9 memberi x = 3 atau x = -3. Yang positif adalah 3.'),
                $q('Faktor dari x² + 5x + 6 adalah ...', ['(x + 1)(x + 6)', '(x + 2)(x + 3)', '(x - 2)(x - 3)', '(x + 5)(x + 1)'], 'B', '2 dan 3 jika dikalikan 6 dan dijumlahkan 5, jadi x² + 5x + 6 = (x + 2)(x + 3).'),
                $q('Jika f(x) = 3x - 1, nilai f(4) adalah ...', ['7', '11', '12', '13'], 'B', 'f(4) = 3 · 4 - 1 = 12 - 1 = 11.'),
                $q('Penyelesaian dari 5 - 2x > 1 adalah ...', ['x > 2', 'x < 2', 'x > -2', 'x < -2'], 'B', '-2x > -4. Membagi dengan bilangan negatif membalik tanda, jadi x < 2.'),
                $q('Hasil dari 2³ · 2² adalah ...', ['2⁵', '2⁶', '4⁵', '4⁶', '2¹'], 'A', 'Bilangan pokoknya sama, jadi pangkatnya dijumlahkan: 2³ · 2² = 2⁵ = 32.'),
                $q('Harga satu pulpen Rp3.000. Andi membayar Rp20.000 dan menerima kembalian Rp2.000. Berapa pulpen yang ia beli?', ['4', '5', '6', '7'], 'C', 'Uang yang dipakai 20.000 - 2.000 = 18.000, dan 18.000 : 3.000 = 6 pulpen.'),
            ],
        ],
    ],
    [
        'title' => 'Fisika Intensif: Mekanika dan Hukum Newton',
        'description' => 'Gerak lurus, hukum Newton, usaha, dan energi lengkap dengan contoh soal dan tryout.',
        'price' => 250000,
        'status' => 'published',
        'materials' => [
            ['title' => 'Gerak lurus beraturan dan berubah beraturan', 'type' => 'video', 'url' => 'https://example.com/classhub/fisika/glb-glbb'],
            ['title' => 'Rangkuman hukum Newton', 'type' => 'pdf', 'url' => 'https://example.com/classhub/fisika/hukum-newton.pdf'],
            ['title' => 'Usaha dan energi dalam kehidupan sehari-hari', 'type' => 'article', 'url' => 'https://example.com/classhub/fisika/usaha-energi'],
        ],
        'tryout' => [
            'title' => 'Tryout Mekanika 1',
            'duration_minutes' => 25,
            'max_attempts' => 3,
            'pass_score' => 70,
            'questions' => [
                $q('Benda bermassa 2 kg di bidang licin diberi gaya 10 N. Percepatannya adalah ...', ['2 m/s²', '5 m/s²', '10 m/s²', '20 m/s²'], 'B', 'Hukum II Newton: a = F / m = 10 / 2 = 5 m/s².'),
                $q('Hukum Newton yang menyatakan gaya aksi sama besar dan berlawanan arah dengan gaya reaksi adalah ...', ['Hukum I', 'Hukum II', 'Hukum III', 'Hukum gravitasi'], 'C', 'Hukum III Newton membahas pasangan gaya aksi dan reaksi.'),
                $q('Kecepatan 72 km/jam sama dengan ...', ['7,2 m/s', '20 m/s', '72 m/s', '200 m/s'], 'B', '72 km/jam = 72.000 m : 3.600 s = 20 m/s.'),
                $q('Benda jatuh bebas dari keadaan diam selama 2 sekon (g = 10 m/s²). Kecepatannya menjadi ...', ['10 m/s', '20 m/s', '40 m/s', '5 m/s'], 'B', 'v = g · t = 10 · 2 = 20 m/s.'),
                $q('Berat benda bermassa 5 kg (g = 10 m/s²) adalah ...', ['5 N', '0,5 N', '50 N', '500 N'], 'C', 'w = m · g = 5 · 10 = 50 N.'),
                $q('Benda yang bergerak lurus beraturan memiliki ...', ['percepatan tetap yang tidak nol', 'kecepatan tetap', 'gaya yang terus bertambah', 'posisi yang tidak berubah'], 'B', 'Pada GLB kecepatannya tetap, sehingga percepatannya nol.'),
                $q('Energi kinetik benda bermassa 4 kg yang bergerak 3 m/s adalah ...', ['6 J', '12 J', '18 J', '36 J'], 'C', 'Ek = ½ · m · v² = ½ · 4 · 9 = 18 J.'),
                $q('Gaya 20 N memindahkan benda sejauh 5 m searah gaya. Usahanya adalah ...', ['4 J', '25 J', '100 J', '200 J'], 'C', 'W = F · s = 20 · 5 = 100 J.'),
                $q('Satuan newton setara dengan ...', ['kg·m/s', 'kg·m/s²', 'kg/(m·s²)', 'J/s'], 'B', 'Dari F = m · a, satuannya kg · m/s².'),
                $q('Buku bermassa 3 kg diam di atas meja datar (g = 10 m/s²). Besar gaya normalnya adalah ...', ['3 N', '10 N', '30 N', '0 N'], 'C', 'Benda diam di bidang datar, jadi N = w = m · g = 30 N.'),
            ],
        ],
    ],
    [
        'title' => 'Kimia SMA: Stoikiometri dan Ikatan Kimia',
        'description' => 'Konsep mol, massa molar, persamaan reaksi, konfigurasi elektron, dan jenis ikatan kimia.',
        'price' => 175000,
        'status' => 'published',
        'materials' => [
            ['title' => 'Konsep mol dan massa molar', 'type' => 'pdf', 'url' => 'https://example.com/classhub/kimia/konsep-mol.pdf'],
            ['title' => 'Menyetarakan persamaan reaksi', 'type' => 'video', 'url' => 'https://example.com/classhub/kimia/setara-reaksi'],
            ['title' => 'Ikatan ion, kovalen, dan logam', 'type' => 'article', 'url' => 'https://example.com/classhub/kimia/ikatan-kimia'],
        ],
        'tryout' => [
            'title' => 'Tryout Stoikiometri 1',
            'duration_minutes' => 20,
            'max_attempts' => 3,
            'pass_score' => 70,
            'questions' => [
                $q('Massa molar H₂O (Ar H = 1, O = 16) adalah ...', ['16 g/mol', '17 g/mol', '18 g/mol', '34 g/mol'], 'C', 'Mr H₂O = 2 · 1 + 16 = 18, jadi massa molarnya 18 g/mol.'),
                $q('Jumlah mol dalam 44 gram CO₂ (Ar C = 12, O = 16) adalah ...', ['0,5 mol', '1 mol', '2 mol', '44 mol'], 'B', 'Mr CO₂ = 12 + 2 · 16 = 44, jadi n = 44 / 44 = 1 mol.'),
                $q('Ikatan antara Na dan Cl dalam NaCl adalah ikatan ...', ['kovalen', 'ion', 'logam', 'hidrogen'], 'B', 'Na melepas elektron dan Cl menerimanya, sehingga terbentuk ion Na⁺ dan Cl⁻ yang saling tarik.'),
                $q('Nilai bilangan Avogadro kira-kira ...', ['6,02 × 10²³', '6,02 × 10²²', '3,01 × 10²³', '1,6 × 10⁻¹⁹'], 'A', 'Satu mol zat berisi sekitar 6,02 × 10²³ partikel.'),
                $q('Pada reaksi 2H₂ + O₂ → 2H₂O, perbandingan mol H₂ dan O₂ adalah ...', ['1 : 1', '1 : 2', '2 : 1', '3 : 1'], 'C', 'Perbandingan mol sama dengan perbandingan koefisien: 2 : 1.'),
                $q('Molekul yang memiliki ikatan kovalen rangkap tiga adalah ...', ['O₂', 'N₂', 'H₂', 'Cl₂'], 'B', 'Dua atom N berbagi tiga pasang elektron (N≡N).'),
                $q('Konfigurasi elektron atom Na (nomor atom 11) adalah ...', ['2 8 1', '2 9', '2 8 2', '2 1 8'], 'A', 'Kulit K berisi 2, L berisi 8, dan sisa 1 elektron di kulit M.'),
                $q('Volume 1 mol gas ideal pada keadaan STP adalah ...', ['11,2 L', '22,4 L', '24 L', '6,02 L'], 'B', 'Pada STP (0 °C, 1 atm), 1 mol gas menempati 22,4 L.'),
                $q('pH larutan netral pada suhu 25 °C adalah ...', ['0', '1', '7', '14'], 'C', 'Pada 25 °C, [H⁺] = [OH⁻] = 10⁻⁷ M, jadi pH = 7.'),
                $q('Unsur berikut yang termasuk golongan gas mulia adalah ...', ['Na', 'Ne', 'N', 'Ni'], 'B', 'Neon (Ne) berada di golongan VIIIA bersama He, Ar, Kr, Xe, dan Rn.'),
            ],
        ],
    ],
    [
        'title' => 'Biologi SMA: Sel dan Genetika',
        'description' => 'Struktur dan fungsi sel, pembelahan sel, DNA, serta pewarisan sifat menurut Mendel.',
        'price' => 160000,
        'status' => 'published',
        'materials' => [
            ['title' => 'Organel sel dan fungsinya', 'type' => 'article', 'url' => 'https://example.com/classhub/biologi/organel-sel'],
            ['title' => 'Mitosis dan meiosis', 'type' => 'video', 'url' => 'https://example.com/classhub/biologi/mitosis-meiosis'],
            ['title' => 'Hukum Mendel dan diagram persilangan', 'type' => 'pdf', 'url' => 'https://example.com/classhub/biologi/hukum-mendel.pdf'],
        ],
        'tryout' => [
            'title' => 'Tryout Sel dan Genetika 1',
            'duration_minutes' => 20,
            'max_attempts' => 3,
            'pass_score' => 70,
            'questions' => [
                $q('Organel yang menjadi tempat respirasi sel dan menghasilkan energi adalah ...', ['ribosom', 'mitokondria', 'lisosom', 'badan Golgi'], 'B', 'Mitokondria menghasilkan ATP melalui respirasi sel.'),
                $q('Fotosintesis pada tumbuhan berlangsung di ...', ['vakuola', 'kloroplas', 'nukleus', 'retikulum endoplasma'], 'B', 'Kloroplas berisi klorofil yang menangkap energi cahaya.'),
                $q('Sel prokariotik tidak memiliki ...', ['ribosom', 'membran sel', 'membran inti', 'DNA'], 'C', 'Materi genetik prokariota tidak dibungkus membran inti.'),
                $q('Sintesis protein terjadi di ...', ['ribosom', 'lisosom', 'sentriol', 'vakuola'], 'A', 'Ribosom menerjemahkan mRNA menjadi rantai asam amino.'),
                $q('Pembelahan sel yang menghasilkan sel kelamin (gamet) adalah ...', ['mitosis', 'meiosis', 'amitosis', 'fragmentasi'], 'B', 'Meiosis menghasilkan sel dengan setengah jumlah kromosom induknya.'),
                $q('Persilangan Aa × Aa dengan sifat dominan penuh menghasilkan perbandingan fenotipe ...', ['1 : 1', '1 : 2 : 1', '3 : 1', '9 : 3 : 3 : 1'], 'C', 'Genotipenya AA : Aa : aa = 1 : 2 : 1. AA dan Aa tampak sama, jadi fenotipenya 3 : 1.'),
                $q('Pada DNA, basa adenin berpasangan dengan ...', ['guanin', 'sitosin', 'timin', 'urasil'], 'C', 'Pada DNA, A berpasangan dengan T dan G dengan C. Urasil hanya ada pada RNA.'),
                $q('Jumlah kromosom pada sel tubuh manusia normal adalah ...', ['23', '44', '46', '48'], 'C', 'Sel tubuh manusia berisi 23 pasang atau 46 kromosom.'),
                $q('Genotipe berikut yang heterozigot adalah ...', ['BB', 'bb', 'Bb', 'B'], 'C', 'Heterozigot berarti kedua alelnya berbeda, misalnya Bb.'),
                $q('Fungsi utama membran sel adalah ...', ['mengatur keluar masuknya zat', 'menyimpan materi genetik', 'menghasilkan protein', 'mencerna sisa makanan'], 'A', 'Membran sel bersifat selektif permeabel, sehingga mengatur zat yang masuk dan keluar.'),
            ],
        ],
    ],
    [
        'title' => 'Bahasa Inggris UTBK: Reading dan Grammar',
        'description' => 'Tenses, conditional, passive voice, dan strategi membaca teks pendek untuk persiapan UTBK.',
        'price' => 120000,
        'status' => 'published',
        'materials' => [
            ['title' => 'Tenses yang paling sering keluar', 'type' => 'pdf', 'url' => 'https://example.com/classhub/inggris/tenses.pdf'],
            ['title' => 'Conditional sentences dan passive voice', 'type' => 'video', 'url' => 'https://example.com/classhub/inggris/conditional-passive'],
            ['title' => 'Strategi membaca cepat untuk soal reading', 'type' => 'article', 'url' => 'https://example.com/classhub/inggris/strategi-reading'],
        ],
        'tryout' => [
            'title' => 'Tryout Grammar dan Reading 1',
            'duration_minutes' => 15,
            'max_attempts' => 0,
            'pass_score' => 70,
            'questions' => [
                $q('Lengkapi kalimat: "She ___ to school every day."', ['go', 'goes', 'going', 'gone'], 'B', 'Simple present dengan subjek she memakai verb + s/es: goes.'),
                $q('Lengkapi kalimat: "They ___ football when it started to rain."', ['play', 'are playing', 'were playing', 'have played'], 'C', 'Kegiatan yang sedang berlangsung lalu disela kejadian lain memakai past continuous.'),
                $q('Bentuk past participle dari "write" adalah ...', ['wrote', 'written', 'writed', 'writing'], 'B', 'write - wrote - written.'),
                $q('Lengkapi kalimat: "If I ___ rich, I would travel the world."', ['am', 'were', 'will be', 'have been'], 'B', 'Conditional tipe 2 (pengandaian masa kini) memakai were untuk semua subjek.'),
                $q('Sinonim dari kata "rapid" adalah ...', ['slow', 'fast', 'heavy', 'quiet'], 'B', 'Rapid berarti cepat, sama dengan fast.'),
                $q('Lengkapi kalimat: "I have lived here ___ 2015."', ['for', 'since', 'at', 'during'], 'B', 'Since dipakai untuk titik waktu mulai, for untuk lamanya waktu.'),
                $q('Bentuk pasif dari "They built the bridge in 1990" adalah ...', ['The bridge was built in 1990.', 'The bridge is built in 1990.', 'The bridge has built in 1990.', 'The bridge built in 1990.'], 'A', 'Simple past pasif: was/were + past participle.'),
                $q('Bacalah: "Rina wakes up at 5 a.m. She studies for an hour before breakfast, then walks to school." Apa yang Rina lakukan sebelum sarapan?', ['She walks to school.', 'She wakes up her brother.', 'She studies for an hour.', 'She cooks breakfast.'], 'C', 'Teks menyebut ia belajar satu jam sebelum sarapan (before breakfast).'),
                $q('Lengkapi kalimat: "The book is ___ than the film."', ['interesting', 'more interesting', 'most interesting', 'interestinger'], 'B', 'Kata sifat panjang memakai more ... than untuk perbandingan.'),
                $q('Antonim dari kata "ancient" adalah ...', ['old', 'modern', 'huge', 'famous'], 'B', 'Ancient berarti kuno, lawan katanya modern.'),
            ],
        ],
    ],
    [
        // A draft: shows the publishing flow in the admin panel; students do not see it yet.
        'title' => 'Persiapan UTBK: Penalaran Matematika',
        'description' => 'Barisan, persentase, perbandingan, peluang, dan statistika dasar dalam soal cerita UTBK.',
        'price' => 199000,
        'status' => 'draft',
        'materials' => [
            ['title' => 'Pola bilangan dan barisan', 'type' => 'video', 'url' => 'https://example.com/classhub/penalaran/barisan'],
            ['title' => 'Persentase, diskon, dan perbandingan', 'type' => 'article', 'url' => 'https://example.com/classhub/penalaran/persentase'],
            ['title' => 'Peluang dan statistika dasar', 'type' => 'pdf', 'url' => 'https://example.com/classhub/penalaran/peluang-statistika.pdf'],
        ],
        'tryout' => [
            'title' => 'Tryout Penalaran Matematika 1',
            'duration_minutes' => 30,
            'max_attempts' => 2,
            'pass_score' => 75,
            'questions' => [
                $q('Suku ke-10 dari barisan 2, 5, 8, 11, ... adalah ...', ['26', '29', '32', '30'], 'B', 'Un = a + (n - 1)b = 2 + 9 · 3 = 29.'),
                $q('Harga baju Rp200.000 mendapat diskon 25%. Harga yang dibayar adalah ...', ['Rp150.000', 'Rp175.000', 'Rp125.000', 'Rp160.000'], 'A', 'Diskonnya 25% · 200.000 = 50.000, jadi dibayar 150.000.'),
                $q('Rata-rata 4 bilangan adalah 6. Setelah ditambah satu bilangan, rata-ratanya menjadi 7. Bilangan itu adalah ...', ['7', '9', '11', '13'], 'C', 'Jumlah awal 4 · 6 = 24, jumlah baru 5 · 7 = 35, jadi bilangannya 35 - 24 = 11.'),
                $q('Peluang muncul mata dadu genap pada sekali pelemparan adalah ...', ['1/6', '1/3', '1/2', '2/3'], 'C', 'Mata genap ada 3 (2, 4, 6) dari 6 kemungkinan, jadi 3/6 = 1/2.'),
                $q('3 pekerja menyelesaikan pekerjaan dalam 12 hari. Jika dikerjakan 6 pekerja, waktunya ...', ['24 hari', '6 hari', '4 hari', '9 hari'], 'B', 'Perbandingan berbalik nilai: 3 · 12 = 6 · t, jadi t = 6 hari.'),
                $q('Perbandingan umur A dan B adalah 2 : 3, dan jumlah umur mereka 40 tahun. Umur A adalah ...', ['16 tahun', '24 tahun', '20 tahun', '12 tahun'], 'A', 'Umur A = 2/5 · 40 = 16 tahun.'),
                $q('15% dari 240 adalah ...', ['24', '30', '36', '40'], 'C', '0,15 · 240 = 36.'),
                $q('Mobil melaju 60 km/jam selama 2,5 jam. Jarak yang ditempuh adalah ...', ['120 km', '140 km', '150 km', '160 km'], 'C', 's = v · t = 60 · 2,5 = 150 km.'),
                $q('Suku berikutnya dari pola 1, 4, 9, 16, ... adalah ...', ['20', '24', '25', '36'], 'C', 'Polanya bilangan kuadrat: 1², 2², 3², 4², lalu 5² = 25.'),
                $q('Median dari data 3, 7, 5, 9, 1 adalah ...', ['3', '5', '7', '9'], 'B', 'Data diurutkan menjadi 1, 3, 5, 7, 9. Nilai tengahnya 5.'),
            ],
        ],
    ],
];
