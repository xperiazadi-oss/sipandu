// Uji integrasi Si PANDU Tahap 1: server PHP + basis data + peramban (3 peran, hak akses, keamanan)
const { chromium } = require('/opt/npm-tools/node_modules/playwright');
const BASE = process.env.BASE || 'http://127.0.0.1:8099';
const TOKEN = process.env.TOKEN || 'TOKEN-UJI-123';
(async () => {
  const browser = await chromium.launch({ executablePath: '/usr/bin/google-chrome', args: ['--no-sandbox'] });
  let fail = 0, n = 0; const ok = (c, m) => { n++; if (!c) { fail++; console.log('GAGAL', m); } else console.log('ok  ', m); };
  const errors = [];
  const newPage = async () => { const ctx = await browser.newContext({ viewport: { width: 1400, height: 1000 } }); const p = await ctx.newPage(); p.on('pageerror', e => errors.push(e.message)); p.on('console', m => { if (m.type() === 'error' && !/fonts\.g|ERR_|Failed to load resource/.test(m.text())) errors.push(m.text()); }); return p; };
  const txt = p => p.evaluate(() => document.body.innerText);
  const go = async (p, h) => { await p.evaluate(h => location.hash = h, h); await p.waitForTimeout(250); };
  const api = (p, a, d) => p.evaluate(([a, d]) => Core.api(a, d).then(r => ({ ok: true, r }), e => ({ ok: false, e: e.message })), [a, d]);

  // ---- Pemasangan
  const dbqE = sql => require('child_process').execFileSync('php', ['-r', '$d=new PDO("sqlite:/tmp/sp/db.sqlite"); echo $d->query($argv[1])->fetchColumn();', sql]).toString().trim();
  const P0 = await newPage();
  await P0.goto(BASE + '/install.php?token=salah'); ok(/tidak valid/.test(await txt(P0)), 'Pemasangan tanpa token benar ditolak');
  await P0.goto(BASE + '/install.php?token=' + TOKEN);
  await P0.fill('[name=p1]', 'pendek1'); await P0.fill('[name=p2]', 'pendek1'); await P0.click('button[type=submit]');
  ok(/Minimal 10 karakter/.test(await txt(P0)), 'Sandi admin lemah ditolak');
  await P0.fill('[name=p1]', 'AdminKuat2026'); await P0.fill('[name=p2]', 'AdminKuat2026'); await P0.click('button[type=submit]');
  ok(/PEMASANGAN SELESAI/.test(await txt(P0)), 'Pemasangan selesai');
  const acc = await P0.evaluate(() => Object.fromEntries([...document.querySelectorAll('#acc tr')].slice(1).map(r => [r.children[2].innerText, r.children[3].innerText])));
  ok(Object.keys(acc).length === 29 && acc.pembina1 && acc.pkm27, 'Akun awal: 2 Pembina + 27 Binaan dengan sandi sementara (' + Object.keys(acc).length + ')');
  await P0.goto(BASE + '/install.php?token=' + TOKEN); ok(/sudah terpasang/.test(await txt(P0)), 'Pemasangan terkunci setelah selesai');

  const login = async (p, u, pw) => { await p.goto(BASE + '/'); await p.fill('[name=username]', u); await p.fill('[name=password]', pw); await p.click('button[type=submit]'); await p.waitForLoadState(); await p.waitForTimeout(200); };
  const firstLogin = async (p, u, pw, npw) => { await login(p, u, pw); ok(/ganti kata sandi sementara/.test(await txt(p)), u + ': wajib ganti sandi saat masuk pertama'); await p.fill('[name=old]', pw); await p.fill('[name=new]', npw); await p.fill('[name=new2]', npw); await p.click('button[type=submit]'); await p.waitForLoadState(); await p.waitForTimeout(400); };

  const apiSetup = (p, tag) => p.evaluate(async tag => {
    const A = (a, d) => Core.api(a, d);
    const blob = await new Promise(r => { const c = document.createElement('canvas'); c.width = 300; c.height = 400; c.getContext('2d').fillRect(0, 0, 300, 400); c.toBlob(r, 'image/jpeg'); });
    const pid = (await A('sdm_add', { name: 'Petugas ' + tag, jabatan: 'ATLM' })).id;
    const fd = new FormData(); fd.append('file', blob, 'f.jpg'); fd.append('id', pid); await Core.api('sdm_foto', null, { form: fd });
    const al = (await A('alat_add', { name: 'Fotometer ' + tag, cat: 'Kimia' })).id;
    const items = [{ text: 'Uji', L: 1, S: 1, control: '', plan: '' }];
    for (const a of ['bahan', 'lingkungan', 'personel']) await A('risk_save', { aspect: a, items });
    await A('risk_save', { aspect: 'alat', alatId: al, items });
    return Core.S.setup;
  }, tag);

  // ---- Lockout
  const PL = await newPage();
  for (let i = 0; i < 5; i++) await login(PL, 'pkm27', 'salah' + i);
  ok(/salah/.test(await txt(PL)), 'Sandi salah ditolak');
  await login(PL, 'pkm27', acc.pkm27);
  ok(/Terlalu banyak percobaan/.test(await txt(PL)), 'Akun terkunci setelah 5 kali gagal (walau sandi benar)');

  // ---- Administrator
  const A = await newPage();
  await login(A, 'admin', 'AdminKuat2026');
  ok(/Beranda Administrator/.test(await txt(A)), 'Admin masuk');
  ok(/1 Administrator · 2 Pembina · 27 Binaan/.test(await txt(A)), 'Komposisi akun awal sesuai');
  await go(A, 'ref-pkm'); await A.fill('#npkm', 'Puskesmas Uji 28'); await A.click('[data-act=pkmAdd]'); await A.waitForTimeout(300);
  ok(/Puskesmas Uji 28/.test(await A.content()), 'Admin menambah Puskesmas baru');
  const pkmId = await A.evaluate(() => Core.S.pkms.find(p => p.name === 'Puskesmas Uji 28').id);
  await go(A, 'pengguna');
  await A.selectOption('#nuRole', 'binaan'); await A.fill('#nuName', 'Lab Puskesmas Uji 28'); await A.fill('#nuUser', 'pkm28'); await A.selectOption('#nuPkm', String(pkmId)); await A.click('[data-act=userAdd]'); await A.waitForTimeout(400);
  const pw28 = await A.evaluate(() => document.querySelector('.modal code:last-of-type') && [...document.querySelectorAll('.modal code')][1].innerText);
  ok(!!pw28 && pw28.length === 10, 'Admin menambah akun Binaan baru → sandi sementara tampil sekali');
  await A.click('.modal [data-close]');
  await A.selectOption('#nuRole', 'pembina'); await A.fill('#nuName', 'Pembina 3'); await A.fill('#nuUser', 'pembina3'); await A.click('[data-act=userAdd]'); await A.waitForTimeout(400);
  ok(await A.evaluate(() => !!document.querySelector('.modal')), 'Admin menambah akun Pembina baru');
  await A.click('.modal [data-close]');
  ok(/1 Administrator · 3 Pembina · 28 Binaan/.test(await (async () => { await go(A, 'beranda'); return txt(A); })()), 'Jumlah akun tidak dibatasi 30 (kini 32)');
  await go(A, 'pengguna'); await A.fill('#nuUser', 'pkm28'); await A.fill('#nuName', 'x'); await A.click('[data-act=userAdd]'); await A.waitForTimeout(300);
  ok(/sudah dipakai/.test(await txt(A)), 'Nama pengguna ganda ditolak');
  // opsi "Lainnya": laboratorium baru otomatis masuk Referensi
  await go(A, 'pengguna'); ok(/Nama Laboratorium/.test(await txt(A)) && !(await A.isVisible('#nuPkmLain')), 'Label kolom: Nama Laboratorium; isian Lainnya tersembunyi');
  await A.selectOption('#nuPkm', 'lain'); ok(await A.isVisible('#nuPkmLain'), 'Pilih Lainnya → isian nama laboratorium muncul');
  await A.selectOption('#nuRole', 'binaan'); await A.fill('#nuName', 'Admin Klinik Uji'); await A.fill('#nuUser', 'klinik1'); await A.fill('#nuPkmLain', '');
  await A.click('[data-act=userAdd]'); await A.waitForTimeout(300); ok(/Isi nama laboratorium/.test(await txt(A)), 'Lainnya tanpa nama ditolak');
  ok(/sudah ada di daftar/.test((await api(A, 'user_add', { role: 'binaan', name: 'x', username: 'klinik0', pkmId: 0, pkmNew: '  puskesmas   uji 28 ' })).e), 'Nama laboratorium yang sudah ada ditolak (abaikan huruf besar/spasi)');
  await A.fill('#nuPkmLain', 'Laboratorium Klinik  Uji'); await A.click('[data-act=userAdd]'); await A.waitForTimeout(400);
  ok(await A.evaluate(() => !!document.querySelector('.modal')), 'Akun dengan laboratorium Lainnya dibuat');
  await A.click('.modal [data-close]');
  const lk = await A.evaluate(() => { const p = Core.S.pkms.find(x => x.name === 'Laboratorium Klinik Uji'); const u = Core.S.users.find(x => x.username === 'klinik1'); return p && u && u.pkmId === p.id && /^P\d+$/.test(p.code || p.kode || 'P'); });
  ok(lk, 'Laboratorium baru masuk Referensi (kode baru) dan tertaut ke akun');
  ok(await A.evaluate(() => [...document.querySelectorAll('td, option')].some(e => e.textContent.trim() === 'Laboratorium Binaan')), 'Nama peran tampil: Laboratorium Binaan');
  // alat: Admin hanya melihat
  const aAl = await api(A, 'alat_add', { name: 'X', cat: 'Kimia', pkmId: 1 }); ok(!aAl.ok, 'Admin tidak bisa menambah alat (' + aAl.e + ')');
  await go(A, 'ref-alat'); ok(/hanya untuk melihat/.test(await txt(A)) && !(await A.locator('#naN').count()), 'Referensi Alat untuk Admin: tampilan saja');
  // spesifikasi TEa glukosa (id 1) → VB CVI 5 CVG 8 Desirable
  await go(A, 'ref-param');
  await A.selectOption('[data-par="1"][data-k=specSrc]', 'bv'); await A.waitForTimeout(300);
  await A.fill('[data-par="1"][data-k=cvi]', '5'); await A.press('[data-par="1"][data-k=cvi]', 'Tab'); await A.waitForTimeout(300);
  await A.fill('[data-par="1"][data-k=cvg]', '8'); await A.press('[data-par="1"][data-k=cvg]', 'Tab'); await A.waitForTimeout(300);
  const tea = await A.evaluate(() => Core.S.params.find(p => p.id === 1).spec.tea);
  ok(Math.abs(tea - (1.65 * 2.5 + 0.25 * Math.sqrt(89))) < 1e-9, 'Spesifikasi TEa VB dihitung di server: ' + tea.toFixed(4));
  // reset sandi pkm02
  await go(A, 'pengguna'); const uid2 = await A.evaluate(() => Core.S.users.find(u => u.username === 'pkm02').id);
  await A.click(`[data-act=resetPw][data-id="${uid2}"]`); await A.click('#rpOK'); await A.waitForTimeout(400);
  const pw2 = await A.evaluate(() => [...document.querySelectorAll('.modal code')][1].innerText); await A.click('.modal [data-close]');
  ok(pw2 && pw2 !== acc.pkm02, 'Admin reset sandi → sandi sementara baru');
  // nonaktifkan pkm26
  const uid26 = await A.evaluate(() => Core.S.users.find(u => u.username === 'pkm26').id);
  await A.click(`[data-act=userActive][data-id="${uid26}"]`); await A.waitForTimeout(300);
  const PD = await newPage(); await login(PD, 'pkm26', acc.pkm26); ok(/salah/.test(await txt(PD)), 'Akun nonaktif tidak bisa masuk');

  // ---- Binaan pkm01
  const B = await newPage();
  await firstLogin(B, 'pkm01', acc.pkm01, 'Puskesmas01Baru');
  ok(/Lengkapi data awal/.test(await txt(B)) && !/Beranda · Puskesmas Baru Ilir/.test(await txt(B)), 'Binaan setelah ganti sandi: wajib isi data awal (beranda terkunci)');
  await go(B, 'qc'); ok(/Lengkapi data awal/.test(await txt(B)) && !(await B.locator('#nsParam').count()), 'Menu QC terkunci sebelum data awal lengkap');
  ok(await B.locator('.nav a.lock').count() >= 3 && (await B.locator('.nav a[href="' + (process.env.BL_URL || 'http://127.0.0.1:8098/') + '"]:not(.lock)').count()) === 1 && (await B.locator('.nav a.dev').count()) >= 4 && !(await B.locator('.nav a.lock[href="#sd-sdm"]').count()) && !(await B.locator('.nav a.lock[href="#risiko"]').count()) && !(await B.locator('.nav a.lock[href="#kop"]').count()), 'Menu terbuka: Sumber Daya, Manajemen Risiko, Kop; lainnya terkunci');
  const g1 = await api(B, 'sheet_create', { paramId: 1, alatId: 1, levels: ['Level 1', 'Level 2'] }); ok(!g1.ok && /Lengkapi dulu/.test(g1.e), 'Server menolak aksi QC sebelum data awal lengkap');
  // SDM + foto
  await go(B, 'sd-sdm'); await B.fill('#nsdN', 'Ani ATLM'); await B.fill('#nsdJ', 'Penanggung jawab lab'); await B.click('[data-act=sdmAdd]'); await B.waitForTimeout(500);
  ok(!(await B.locator('.modal').count()), 'Personel disimpan tanpa sub-akun (pembelajaran memakai akun subdomain sendiri)');
  const perId = await B.evaluate(() => location.hash.slice(8)); ok(/Ani ATLM/.test(await txt(B)) && /belum berfoto/.test(await txt(B)), 'Personel ditambahkan oleh Binaan (belum berfoto)');
  ok(!(await B.evaluate(() => Core.S.setup.sdm)), 'Langkah SDM belum selesai tanpa foto');
  await go(B, 'beranda'); ok(/belum berfoto: Ani ATLM/.test(await txt(B)), 'Kartu SDM menyebut nama personel yang belum berfoto'); await go(B, 'sd-sdm-' + perId);
  await B.fill('[data-k=strNo]', 'STR-123'); await B.press('[data-k=strNo]', 'Tab'); await B.waitForTimeout(300);
  await B.setInputFiles('#sdmFoto', '/tmp/sp_foto.png'); await B.waitForTimeout(900);
  const fdim = await B.evaluate(() => new Promise(r => { const i = document.querySelector('img[src^="foto.php"]'); if (!i) return r(null); const f = () => r([i.naturalWidth, i.naturalHeight]); i.complete ? f() : i.onload = f; }));
  ok(fdim && fdim[0] === 600 && fdim[1] === 800, 'Foto 1200×900 disesuaikan server ke 600×800 (tanpa potong)');
  ok(await B.evaluate(() => Core.S.setup.sdm && Core.byId(Core.S.personel, location.hash.slice(8)).strNo === 'STR-123'), 'Data personel tersimpan; langkah SDM selesai');
  await B.fill('#trN', 'Pelatihan PMI'); await B.fill('#trB', 'Labkesmas'); await B.fill('#trT', '2025'); await B.click('[data-act=trainAdd]'); await B.waitForTimeout(400);
  ok(/Pelatihan PMI/.test(await txt(B)), 'Riwayat pelatihan ditambahkan');
  // Peralatan
  await go(B, 'sd-alat');
  for (const [nm, cat] of [['Fotometer A', 'Kimia'], ['Hematology analyzer B', 'Hematologi']]) { await B.fill('#naN', nm); await B.selectOption('#naC', cat); await B.click('[data-act=alatAdd]'); await B.waitForTimeout(400); }
  ok((await B.evaluate(() => Core.S.alats.length)) === 2 && await B.evaluate(() => Core.S.setup.alat), 'Binaan mendaftarkan alat sendiri; langkah Peralatan selesai');
  const alK = await B.evaluate(() => Core.S.alats.find(a => a.cat === 'Kimia').id);
  await B.fill(`[data-alat="${alK}"][data-k=noSeri]`, 'SN-77'); await B.press(`[data-alat="${alK}"][data-k=noSeri]`, 'Tab'); await B.waitForTimeout(300);
  ok((await B.evaluate(id => Core.byId(Core.S.alats, id).noSeri, alK)) === 'SN-77', 'Spesifikasi alat tersimpan');
  ok(await B.evaluate(() => !Core.S.setup.done), 'Belum akses penuh sebelum Manajemen Risiko diisi');
  // Bahan Habis Pakai
  await go(B, 'sd-bhp');
  const addB = async (j, n, c, lv, lot) => { await B.selectOption('#nbJ', j); await B.fill('#nbN', n); await B.selectOption('#nbC', c); await B.fill('#nbL', lv); await B.fill('#nbLot', lot); await B.fill('#nbE', '2027-06-30'); await B.fill('#nbS', '2–8 °C'); await B.click('[data-act=bhpAdd]'); await B.waitForTimeout(400); };
  await addB('kontrol', 'Kontrol Kimia N', 'Kimia', 'Level 1', 'GLU-1'); await addB('kontrol', 'Kontrol Kimia P', 'Kimia', 'Level 2', 'GLU-2'); await addB('reagen', 'Reagen Glukosa', 'Kimia', '', 'RG-1');
  await addB('kontrol', 'Kontrol Hema Low', 'Hematologi', 'Low', 'HL-1'); await addB('reagen', 'Diluent Hema', 'Hematologi', '', 'HR-1');
  ok((await B.evaluate(() => Core.S.bhp.length)) === 5, 'Binaan mengisi daftar bahan kontrol & reagensia');
  const dupB = await api(B, 'bhp_add', { jenis: 'kontrol', name: 'Kontrol Kimia N', cat: 'Kimia', lot: 'GLU-1' }); ok(!dupB.ok, 'LOT ganda pada produk yang sama ditolak');
  // LOT baru menyalin spesifikasi
  const rg1 = await B.evaluate(() => Core.S.bhp.find(b => b.lot === 'RG-1').id);
  await B.click(`[data-act=bhpNewLot][data-id="${rg1}"]`); await B.fill('#mbL', 'RG-NEW'); await B.fill('#mbE', '2027-12-31'); await B.click('#mbOK'); await B.waitForTimeout(500);
  const rgn = await B.evaluate(() => Core.S.bhp.find(b => b.lot === 'RG-NEW'));
  ok(rgn && rgn.name === 'Reagen Glukosa' && rgn.suhu === '2–8 °C' && rgn.cat === 'Kimia' && rgn.prevId === rg1, 'Tombol LOT baru menyalin spesifikasi dari LOT sebelumnya');
  // Manajemen Risiko → akses penuh
  for (const a of ['bahan', 'lingkungan', 'personel']) { await go(B, 'risiko-' + a); await B.click('[data-act=riskSave]'); await B.waitForTimeout(400); }
  const alH = await B.evaluate(() => Core.S.alats.find(a => a.cat === 'Hematologi').id);
  await go(B, 'risiko-alat-' + alK); await B.click('[data-act=riskSave]'); await B.waitForTimeout(400);
  ok(await B.evaluate(() => !Core.S.setup.done && Core.S.setup.alatRiskMissing.length === 1), 'Setiap alat dipakai wajib dinilai sebelum akses penuh');
  await go(B, 'risiko-alat-' + alH); await B.click('[data-act=riskSave]'); await B.waitForTimeout(400);
  ok(await B.evaluate(() => Core.S.setup.done), 'Akses penuh setelah SDM, Alat, dan Manajemen Risiko lengkap');
  await go(B, 'beranda'); ok(/Beranda · Puskesmas Baru Ilir/.test(await txt(B)) && !(await B.locator('.nav a.lock').count()), 'Beranda & semua menu terbuka');
  // pembina pilihan (maks. 2)
  ok(/Belum ada pembina yang dipilih\. Lembar kerja belum dapat dipantau pembina\./.test(await txt(B)) && /Pembina saya/.test(await txt(B)) && /Pilih paling banyak 2 pembina/.test(await txt(B)), 'Beranda binaan: kartu Pembina saya + pengingat belum memilih');
  const pb1 = await B.evaluate(() => Core.S.pembinaOpsi.find(x => x.name === 'Pembina 1').id), pb2 = await B.evaluate(() => Core.S.pembinaOpsi.find(x => x.name === 'Pembina 2').id);
  const nPbAktif = +dbqE(`SELECT COUNT(*) FROM users WHERE role='pembina' AND aktif=1`);
  ok((await B.locator('[data-pbpkm][data-slot="1"] option').count()) === 1 + nPbAktif && nPbAktif >= 3, 'Pilihan pembina: "belum dipilih" + semua pembina aktif (' + nPbAktif + ')');
  await B.selectOption('[data-pbpkm][data-slot="1"]', String(pb1)); await B.waitForTimeout(500);
  await B.selectOption('[data-pbpkm][data-slot="2"]', String(pb1)); await B.waitForTimeout(500);
  ok(/Pembina 1 dan Pembina 2 tidak boleh sama\./.test(await B.evaluate(() => [...document.querySelectorAll('.toast')].map(x => x.textContent).join(' '))) && JSON.stringify(await B.evaluate(() => Core.pkm(Core.me().pkmId).pembina)) === JSON.stringify([pb1, null]), 'Pembina 1 dan 2 tidak boleh sama; pilihan pertama tersimpan');
  ok(!/Belum ada pembina yang dipilih/.test(await txt(B)), 'Pengingat hilang setelah memilih pembina');
  await api(B, 'pembina_set', { pkmId: 2, p1: pb1 });
  ok(dbqE(`SELECT COUNT(*) FROM pembina_pilih WHERE puskesmas_id=2`) === '0' && dbqE(`SELECT user_id FROM pembina_pilih WHERE puskesmas_id=1 AND slot=1`) === String(pb1), 'Binaan tidak bisa mengatur pembina laboratorium lain (pkmId diabaikan)');
  // alat baru tanpa penilaian risiko: akun tidak dikunci, alat belum bisa untuk QC
  const alX = (await api(B, 'alat_add', { name: 'Fotometer Cadangan', cat: 'Kimia' })).r.id;
  ok(await B.evaluate(() => Core.S.setup.done), 'Alat baru tanpa penilaian tidak mengunci akun kembali');
  // ---- PIN personel & sesi petugas (Lembar kerja QC & Kasus)
  const np = await api(B, 'sheet_create', { paramId: 1, alatId: alK, levels: ['Level 1', 'Level 2'] }); ok(!np.ok && /Masukkan PIN petugas/.test(np.e), 'Isian Lembar kerja tanpa sesi petugas ditolak');
  await go(B, 'qc'); ok(/Masukkan PIN petugas untuk mengisi/.test(await txt(B)) && /berakhir setelah 30 menit/.test(await txt(B)), 'Bilah petugas tampil di halaman Lembar kerja');
  await B.click('[data-act=petugasMasuk]'); ok(/Belum ada personel aktif yang ber-PIN/.test(await B.evaluate(() => [...document.querySelectorAll('.toast')].map(x => x.textContent).join(' '))), 'Tanpa personel ber-PIN: pesan arahan ke SDM');
  await go(B, 'sd-sdm-' + perId); ok(/PIN belum diatur/.test(await txt(B)), 'Detail personel: PIN belum diatur');
  ok(/PIN harus 6 angka/.test((await api(B, 'sdm_pin', { id: +perId, pin: '12a456', pin2: '12a456' })).e) && /PIN tidak sama/.test((await api(B, 'sdm_pin', { id: +perId, pin: '123456', pin2: '123457' })).e), 'Validasi PIN: 6 angka & harus sama');
  await B.click('[data-act=sdmPin]'); await B.fill('#pn1', '246810'); await B.fill('#pn2', '246810'); await B.click('#pnOK'); await B.waitForTimeout(400);
  ok(/PIN sudah diatur/.test(await txt(B)) && /Ganti PIN/.test(await txt(B)), 'PIN tersimpan lewat detail personel');
  ok(!(await B.evaluate(() => JSON.stringify(Core.S.personel))).includes('pin_hash') && (await B.evaluate(id => Core.byId(Core.S.personel, id).hasPin, perId)), 'Hash PIN tidak dikirim ke klien');
  ok(/PIN salah/.test((await api(B, 'petugas_masuk', { personelId: +perId, pin: '000000' })).e), 'PIN salah ditolak');
  await go(B, 'qc'); await B.click('[data-act=petugasMasuk]'); await B.fill('#ptPin', '246810'); await B.click('#ptOK'); await B.waitForTimeout(400);
  ok(/Petugas: Ani ATLM/.test(await txt(B)) && (await B.evaluate(() => Core.S.petugas.name)) === 'Ani ATLM', 'Masuk petugas dengan PIN');
  // kunci setelah 5x salah (personel cadangan)
  const pc = (await api(B, 'sdm_add', { name: 'Cadangan PIN', jabatan: 'ATLM' })).r.id;
  await api(B, 'sdm_pin', { id: pc, pin: '135790', pin2: '135790' });
  for (let i = 0; i < 4; i++) await api(B, 'petugas_masuk', { personelId: pc, pin: '99999' + i });
  ok(/Terlalu banyak percobaan/.test((await api(B, 'petugas_masuk', { personelId: pc, pin: '999995' })).e) && /Terlalu banyak percobaan/.test((await api(B, 'petugas_masuk', { personelId: pc, pin: '135790' })).e), '5x PIN salah: personel dikunci 15 menit');
  ok((await B.evaluate(() => Core.S.petugas && Core.S.petugas.name)) === 'Ani ATLM', 'Percobaan gagal personel lain tidak mengganti petugas aktif');
  await api(B, 'sdm_update', { id: pc, k: 'active', v: false });
  await api(B, 'sdm_pin', { id: +perId, pin: '864200', pin2: '864200' });
  const ex = await api(B, 'sheet_create', { paramId: 1, alatId: alK, levels: ['Level 1', 'Level 2'] });
  ok(!ex.ok && /Masukkan PIN petugas/.test(ex.e) && !(await B.evaluate(() => Core.S.petugas)), 'PIN diganti: sesi petugas berakhir, bilah ikut kosong');
  ok((await api(B, 'petugas_masuk', { personelId: +perId, pin: '864200' })).ok, 'Masuk lagi dengan PIN baru');
  const nx = await api(B, 'sheet_create', { paramId: 1, alatId: alX, levels: ['Level 1', 'Level 2'] }); ok(!nx.ok && /belum dinilai/.test(nx.e), 'Alat belum dinilai risikonya tidak bisa dipakai untuk lembar QC');
  await go(B, 'qc'); ok(/belum dinilai risikonya/.test(await txt(B)) && !(await B.locator(`#nsAlat option[value="${alX}"]`).count()), 'Halaman QC memberi peringatan alat belum dinilai');
  await api(B, 'alat_active', { id: alX, v: false });
  await go(B, 'qc');
  await B.selectOption('#nsParam', '1'); await B.selectOption('#nsAlat', String(alK)); await B.waitForTimeout(200);
  ok((await B.evaluate(() => [...document.querySelectorAll('[data-nslv]')].map(x => x.dataset.nslv).join('|'))) === 'Level 1|Level 2', 'Pilihan level = teks Level bahan kontrol kategori yang sesuai di Sumber Daya BHP');
  await B.click('[data-act=newSheet]'); await B.waitForTimeout(400); ok(/Pilih minimal satu level kontrol/.test(await B.evaluate(() => [...document.querySelectorAll('.toast')].map(x => x.textContent).join(' '))), 'Tanpa level dicentang ditolak');
  ok(!(await api(B, 'sheet_create', { paramId: 1, alatId: alK, levels: ['Low'] })).ok, 'Level yang tidak ada di BHP kategori ini ditolak server');
  await B.check('[data-nslv="Level 1"]'); await B.check('[data-nslv="Level 2"]');
  await B.click('[data-act=newSheet]'); await B.waitForTimeout(500);
  const sid = await B.evaluate(() => location.hash.slice(8));
  ok(/Kontrol presisi/.test(await txt(B)) && sid && /Tgl Buka/.test(await txt(B)) && !/ED buka/.test(await txt(B)), 'Lembar Glukosa dibuat; kolom "Tgl Buka"');
  ok(await B.evaluate(id => { const s = Core.byId(Core.S.sheets, id); return s.maxLevels === 2 && s.levels.map(l => l.name).join('|') === 'Level 1|Level 2' && s.levels[0].lot === 'GLU-1' && s.levels[1].lot === 'GLU-2'; }, sid), 'Level lembar = teks yang dicentang; bahan kontrol tunggal langsung terpasang');
  const idN = await B.evaluate(() => Core.S.bhp.find(b => b.lot === 'GLU-1').id), idP = await B.evaluate(() => Core.S.bhp.find(b => b.lot === 'GLU-2').id);
  ok(!(await B.locator(`[data-lvbhp="0"] option[value="${await B.evaluate(() => Core.S.bhp.find(b => b.lot === 'HL-1').id)}"]`).count()), 'Pilihan bahan kontrol hanya kategori yang sesuai');
  await B.selectOption('[data-lvbhp="0"]', String(idN)); await B.waitForTimeout(400); await B.selectOption('[data-lvbhp="1"]', String(idP)); await B.waitForTimeout(400);
  await B.selectOption('[data-reagenpick]', { label: 'Reagen Glukosa · LOT RG-1 · ED 2027-06-30' }); await B.waitForTimeout(400);
  const lv0 = await B.evaluate(id => Core.byId(Core.S.sheets, id), sid);
  ok(lv0.levels[0].lot === 'GLU-1' && lv0.levels[0].edPabrik === '2027-06-30' && lv0.levels[0].control === 'Kontrol Kimia N' && lv0.reagenLot === 'RG-1', 'Nama kontrol, LOT, ED pabrik, reagen terisi dari daftar Bahan Habis Pakai');
  for (const [i, k, v] of [[0, 'mean', '95'], [0, 'sd', '3'], [1, 'mean', '250'], [1, 'sd', '7'], [0, 'edBuka', '2026-10-30']]) { await B.fill(`[data-lv="${i}"][data-k=${k}]`, v); await B.press(`[data-lv="${i}"][data-k=${k}]`, 'Tab'); await B.waitForTimeout(250); }
  const oldK = await api(B, 'sheet_level', { sheetId: +sid, i: 0, k: 'lot', v: 'X' }); ok(!oldK.ok, 'LOT kontrol tidak bisa diketik bebas di lembar');
  // 20 run normal via API (server)
  const base = new Date('2026-09-01');
  for (let r = 0; r < 20; r++) { const d = new Date(base.getTime() + r * 86400000).toISOString().slice(0, 10); const z1 = [0.3, -0.5, 0.8, -0.2, 0.1][r % 5], z2 = [-0.4, 0.6, -0.1, 0.2, -0.7][r % 5]; const res = await api(B, 'run_add', { sheetId: +sid, date: d, values: [95 + 3 * z1, 250 + 7 * z2] }); if (!res.ok) console.log(res.e); }
  await B.evaluate(id => Core.invalidate(id), sid); await go(B, 'qc'); await go(B, 'lembar-' + sid); await B.waitForTimeout(500);
  ok(await B.locator('svg.lj').count() === 2, 'Grafik Levey-Jennings tampil untuk 2 level');
  const idN2 = (await api(B, 'bhp_add', { jenis: 'kontrol', name: 'Kontrol Kimia N', cat: 'Kimia', lot: 'GLU-1B' })).r.id;
  const lc = await api(B, 'level_bhp', { sheetId: +sid, i: 0, bhpId: idN2 }); ok(!lc.ok && /lembar baru/.test(lc.e), 'Setelah ada hasil, LOT kontrol berbeda ditolak (wajib lembar baru)');
  const rp = await api(B, 'reagen_pick', { sheetId: +sid, bhpId: rgn.id }); ok(!rp.ok, 'Setelah ada hasil, ganti reagen wajib lewat "Catat ganti LOT reagen"');
  const dl1 = await api(B, 'bhp_del', { id: idN }); ok(!dl1.ok && /tidak dapat dihapus/.test(dl1.e), 'Bahan yang dipakai di QC tidak dapat dihapus');
  const ul1 = await api(B, 'bhp_update', { id: idN, k: 'lot', v: 'ZZZ' }); ok(!ul1.ok, 'LOT bahan yang dipakai di QC terkunci');
  const ul2 = await api(B, 'bhp_update', { id: idN, k: 'suhu', v: '2–8 °C, gelap' }); ok(ul2.ok, 'Suhu simpan bahan yang dipakai tetap dapat diubah');
  const dl2 = await api(B, 'bhp_del', { id: idN2 }); ok(dl2.ok && !(await B.evaluate(id => Core.byId(Core.S.bhp, id), idN2)), 'Bahan yang belum dipakai dapat dihapus');
  // run tertolak via UI: level 1 > 3SD
  await B.fill('#runDate', '2026-10-01'); await B.fill('#runV0', '106'); await B.fill('#runV1', '251'); await B.click('[data-act=addRun]'); await B.waitForTimeout(700);
  let st = await B.evaluate(() => Core.S.cases.slice(-1)[0]);
  ok(st && st.type === 'Tertolak' && st.indication === 'Acak' && st.state === 'Terbuka', 'Run >3SD → kasus Tertolak, indikasi Acak (server)');
  ok((await B.evaluate(id => Core.cachedSheet(id).runs.slice(-1)[0].by, sid)) === 'Ani ATLM', 'Run tercatat atas nama personel (petugas)');
  ok(/Notifikasi pelanggaran aturan Westgard/.test(await txt(B)), 'Notifikasi tampil di lembar kerja');
  const cid = st.id;
  // server vs klien: status run identik
  const same = await B.evaluate(async id => { const sh = Core.cachedSheet(id); const ev = Core.evalSheet(sh); return ev.length; }, sid);
  ok(same === 21, 'Klien menerima 21 run dari server');
  // alur kasus mandiri
  await go(B, 'kasus-' + cid); await B.waitForTimeout(500);
  ok(/Saran prioritas investigasi/.test(await txt(B)), 'Halaman kasus: prioritas investigasi');
  await B.click('[data-act=caseMode][data-v=mandiri]'); await B.waitForTimeout(500);
  await B.check('[data-find="personel:0"]'); await B.check('[data-find="bahan:3"]'); await B.click('[data-act=saveFind]'); await B.waitForTimeout(500);
  ok(/Latih ulang teknik pemipetan/.test(await txt(B)), 'Saran tindakan koreksi muncul dari temuan');
  ok((await B.evaluate(id => Core.byId(Core.S.cases, id).log.slice(-1)[0].by, cid)) === 'Ani ATLM', 'Log kasus tercatat atas nama personel (petugas)');
  await B.check('[data-corr="0"]'); await B.click('[data-act=saveCorr][data-finish="1"]'); await B.waitForTimeout(500);
  ok(/Belum ada run diterima/.test(await txt(B)), 'Verifikasi menunggu QC ulang');
  await api(B, 'run_add', { sheetId: +sid, date: '2026-10-01', values: [95.5, 249] });
  await B.evaluate(id => Core.invalidate(id), sid); await go(B, 'beranda'); await go(B, 'kasus-' + cid); await B.waitForTimeout(600);
  await B.click('[data-act=closeCase]'); await B.waitForTimeout(500);
  ok((await B.evaluate(id => Core.byId(Core.S.cases, id).state, cid)) === 'Ditutup', 'Kasus ditutup setelah verifikasi');
  // kasus kedua: 2-2s antar level → konsultasi
  await api(B, 'run_add', { sheetId: +sid, date: '2026-10-02', values: [101.6, 265.5] });
  const c2 = await B.evaluate(() => Core.S.cases.slice(-1)[0]);
  ok(c2.indication === 'Sistematik' && c2.violations.includes('2_2s'), 'Kedua level >+2SD → 2-2s, Sistematik');
  await go(B, 'kasus-' + c2.id); await B.waitForTimeout(500); await B.click('[data-act=caseMode][data-v=konsultasi]'); await B.waitForTimeout(400);
  // risiko
  await go(B, 'risiko-lingkungan'); await B.selectOption('[data-risk="0"][data-k=L]', '5'); await B.selectOption('[data-risk="0"][data-k=S]', '5'); await B.click('[data-act=riskSave]'); await B.waitForTimeout(500);
  ok((await B.evaluate(() => Core.riskMax(Core.latestRisk(Core.me().pkmId, 'lingkungan')))) === 25, 'Penilaian risiko tersimpan di server');
  const alatK = alK;
  await go(B, 'risiko-alat-' + alatK); ok(/Fotometer A/.test(await txt(B)), 'Lembar risiko per alat');
  // kop
  await go(B, 'kop'); await B.setInputFiles('#kopFile', '/home/claude/sipandu-proto/test/kop_800x300.png'); await B.waitForTimeout(800);
  const kopDim = await B.evaluate(() => new Promise(r => { const i = document.querySelector('.card img'); if (!i) return r(null); const f = () => r([i.naturalWidth, i.naturalHeight]); i.complete ? f() : i.onload = f; }));
  ok(kopDim && kopDim[0] === 2008 && kopDim[1] === 413, 'Kop diunggah & disesuaikan server ke 2008×413');
  // komentar binaan
  await go(B, 'lembar-' + sid); await B.waitForTimeout(400); await B.fill('#cmt', 'Mohon arahan.'); await B.click('[data-act=sheetCmt]'); await B.waitForTimeout(500);
  // reagen lot + level lock + ganti LOT kontrol
  ok(await B.locator('[data-act=lvActive][disabled]').count() === 2, 'Level aktif terkunci setelah ada hasil');
  await B.click('[data-act=reagenLot]'); await B.fill('#mrD', '2026-09-10'); await B.selectOption('#mrL', String(rgn.id)); await B.click('#mrOK'); await B.waitForTimeout(600);
  ok(/LOT reagen RG-NEW/.test(await B.content()) && (await B.evaluate(id => Core.byId(Core.S.sheets, id).reagenLot, sid)) === 'RG-NEW', 'Ganti LOT reagen dipilih dari daftar & ditandai di grafik');
  // lembar kedua: Hemoglobin 1 level → kondisi tidak ideal
  await go(B, 'qc'); await B.selectOption('#nsParam', { label: 'Hemoglobin (Hematologi)' }); await B.selectOption('#nsAlat', { index: 1 }); await B.waitForTimeout(200); await B.check('[data-nslv="Low"]'); await B.click('[data-act=newSheet]'); await B.waitForTimeout(600);
  const hbSid = await B.evaluate(() => location.hash.slice(8));
  ok(/Level kontrol aktif 1 dari 3/.test(await txt(B)) && /tidak dapat dinilai/.test(await txt(B)), 'Lembar 1 level: kondisi tidak ideal + aturan tidak dapat dinilai');
  // ganti LOT kontrol pada lembar glukosa
  await go(B, 'lembar-' + sid); await B.waitForTimeout(400); await B.click('[data-act=newLot]'); await B.click('#mlOK'); await B.waitForTimeout(800);
  const newSid = await B.evaluate(() => location.hash.slice(8));
  ok(newSid !== sid && (await B.evaluate(id => Core.byId(Core.S.sheets, id).status, sid)) === 'ditutup', 'Ganti LOT kontrol: lembar lama ditutup, lembar baru dibuka');
  ok(await B.evaluate(id => Core.byId(Core.S.sheets, id).levels.every(l => !l.bhpId && !l.lot && l.mean == null), newSid), 'Lembar baru: bahan kontrol dipilih ulang, mean/SD kosong');
  // hapus lembar kerja (permanen): bulan berjalan ATAU belum berganti lot; PIN + alasan
  const dbq = sql => require('child_process').execFileSync('php', ['-r', '$d=new PDO("sqlite:/tmp/sp/db.sqlite"); echo $d->query($argv[1])->fetchColumn();', sql]).toString().trim();
  await go(B, 'lembar-' + hbSid); await B.waitForTimeout(500);
  await B.click('[data-act=sheetDelete]'); ok(/Hemoglobin · Hematology analyzer B beserta 0 hasil harian/.test(await txt(B)), 'Dialog hapus menyebut lembar & jumlah hasil');
  await B.fill('#shDelWhy', 'pendek'); ok(await B.isDisabled('#shDelOK'), 'Alasan hapus minimal 10 karakter');
  await B.fill('#shDelWhy', 'Salah pilih level kontrol.'); await B.click('#shDelOK'); await B.waitForTimeout(700);
  ok(/Lembar kerja dihapus\./.test(await B.evaluate(() => [...document.querySelectorAll('.toast')].map(x => x.textContent).join(' '))) && !(await B.evaluate(id => Core.byId(Core.S.sheets, id), hbSid)) && dbq(`SELECT COUNT(*) FROM sheets WHERE id=${hbSid}`) === '0', 'Lembar dihapus permanen');
  ok(/Salah pilih level kontrol/.test(dbq(`SELECT detail FROM audit_log WHERE action='sheet_delete' ORDER BY id DESC LIMIT 1`)) && /Ani ATLM/.test(dbq(`SELECT detail FROM audit_log WHERE action='sheet_delete' ORDER BY id DESC LIMIT 1`)), 'Penghapusan tercatat di audit (alasan & personel)');
  dbq(`UPDATE sheets SET created_at='2026-01-15' WHERE id=${sid}`);
  const dLama = await api(B, 'sheet_delete', { sheetId: +sid, alasan: 'Uji lembar lama berganti lot.' });
  ok(!dLama.ok && /sudah berganti lot/.test(dLama.e), 'Lembar bulan lalu yang sudah berganti lot tidak dapat dihapus');
  await B.reload(); await B.waitForTimeout(500); await go(B, 'lembar-' + sid); await B.waitForTimeout(400); ok(!(await B.locator('[data-act=sheetDelete]').count()), 'Tombol hapus tidak tampil untuk lembar tersebut');
  dbq(`UPDATE sheets SET created_at='2026-01-15' WHERE id=${newSid}`);
  await B.reload(); await B.waitForTimeout(500); await go(B, 'lembar-' + newSid); await B.waitForTimeout(400); ok((await B.locator('[data-act=sheetDelete]').count()) === 1, 'Lembar bulan lalu yang belum berganti lot tetap dapat dihapus');
  dbq(`UPDATE sheets SET created_at=date('now') WHERE id IN (${sid},${newSid})`);

  // ---- Pembina
  const P = await newPage();
  await firstLogin(P, 'pembina1', acc.pembina1, 'Pembina1Baru');
  ok(/Beranda Pembina/.test(await txt(P)), 'Pembina masuk');
  const nn = await P.evaluate(() => Core.S.notifs.map(n => n.text));
  ok(nn.some(x => /^Tertolak – Glukosa/.test(x)) && nn.some(x => /Kasus #\d+ \(Puskesmas Baru Ilir\): Binaan memilih investigasi mandiri/.test(x)), 'Pembina menerima notifikasi pelanggaran & tiap langkah kasus');
  ok(nn.some(x => /menanggapi di lembar/.test(x)) && nn.some(x => /mengganti LOT kontrol/.test(x)), 'Pembina menerima notifikasi komentar & ganti LOT');
  ok(nn.some(x => x === 'Puskesmas Baru Ilir memilih Anda sebagai pembina.'), 'Pembina menerima notifikasi saat dipilih');
  await go(P, 'pantau'); ok(/Puskesmas Baru Ilir/.test(await txt(P)) && !/Puskesmas Uji 28/.test(await txt(P)) && !/Puskesmas Baru Tengah/.test(await txt(P)), 'Pantauan Binaan hanya memuat laboratorium yang memilih pembina ini');
  await go(P, 'beranda'); ok(/1\s*Laboratorium binaan/.test(await txt(P)), 'Beranda Pembina: jumlah Laboratorium binaan = yang memilihnya');
  const stP = await P.evaluate(() => ({ pk: Core.S.pkms.map(x => x.id), sh: Core.S.sheets.every(x => x.pkmId === 1), cs: Core.S.cases.every(x => x.pkmId === 1), rk: Core.S.risks.every(x => x.pkmId === 1), sd: [...Core.S.personel, ...Core.S.alats, ...Core.S.bhp].every(x => x.pkmId === 0 || x.pkmId === 1) }));
  ok(JSON.stringify(stP.pk) === '[1]' && stP.sh && stP.cs && stP.rk && stP.sd, 'Status klien Pembina hanya berisi laboratorium yang memilihnya (+ Sumber Daya Labkesmas)');
  ok((await P.evaluate(async () => (await fetch('kop.php?k=pkm:2')).status)) === 404, 'Pembina tidak bisa melihat kop laboratorium yang tidak memilihnya');
  await go(P, 'lembar-' + sid); await P.waitForTimeout(600);
  ok(/Mohon arahan/.test(await txt(P)) && !(await P.locator('#runV0').count()), 'Pembina melihat lembar binaan (baca saja) + komentar binaan');
  await P.fill('#cmt', 'Periksa kalibrasi.'); await P.click('[data-act=sheetCmt]'); await P.waitForTimeout(500);
  await go(P, 'kasus'); await P.click('[data-act=caseFilter][data-v=kons]'); await P.waitForTimeout(200); ok(new RegExp('#' + c2.id).test(await txt(P)), 'Daftar konsultasi memuat kasus binaan');
  await go(P, 'kasus-' + c2.id); await P.waitForTimeout(700); await P.fill('#caseCmt', 'Cek suhu ruang.'); await P.click('[data-act=caseCmt]'); await P.waitForTimeout(600);
  const pr = await P.evaluate(() => [...document.querySelectorAll('.prio li b')].filter((_, i) => i % 1 === 0).map(b => b.textContent));
  ok(pr[0] === 'Lingkungan' && pr[1] === 'Peralatan/Instrumen', 'Prioritas memakai skor risiko binaan (lingkungan 20+25 > alat 40+0): ' + pr.filter(x => /[a-z]/.test(x)).join(' > '));
  const pRes = await api(P, 'run_add', { sheetId: +newSid, date: '2026-10-05', values: [1, 2] });
  ok(!pRes.ok, 'Pembina tidak bisa mengubah data QC binaan (' + pRes.e + ')');
  const kopP = await P.evaluate(async () => (await fetch('kop.php?k=pkm:1')).status); ok(kopP === 200, 'Pembina dapat melihat kop binaan');
  ok(!(await P.locator('.nav a.lock').count()), 'Pembina tidak dikunci alur data awal');
  await go(P, 'sd-sdm'); await P.selectOption('[data-sdowner]', '1'); await P.waitForTimeout(300);
  ok(/Ani ATLM/.test(await txt(P)) && /Hanya melihat/.test(await txt(P)) && !(await P.locator('#nsdN').count()), 'Pembina melihat Data Personel binaan (baca saja)');
  const fid = await P.evaluate(() => Core.S.personel.find(x => x.name === 'Ani ATLM').fotoId);
  ok((await P.evaluate(async f => (await fetch('foto.php?f=' + f)).status, fid)) === 200, 'Pembina dapat melihat foto personel binaan');
  const pu = await api(P, 'sdm_update', { id: +perId, k: 'name', v: 'X' }); ok(!pu.ok, 'Pembina tidak bisa mengubah data personel binaan');
  ok(!(await api(P, 'sdm_pin', { id: +perId, pin: '111111', pin2: '111111' })).ok, 'Pembina tidak bisa mengatur PIN personel binaan');
  await P.selectOption('[data-sdowner]', '0'); await P.waitForTimeout(300); await P.fill('#nsdN', 'Budi Pembina'); await P.click('[data-act=sdmAdd]'); await P.waitForTimeout(500);
  ok(/Budi Pembina/.test(await txt(P)) && (await P.evaluate(() => Core.S.personel.find(x => x.name === 'Budi Pembina').pkmId)) === 0, 'Pembina mengisi Sumber Daya Labkesmas sendiri');
  await go(P, 'sd-bhp'); await P.selectOption('[data-sdowner]', '1'); await P.waitForTimeout(300); ok(/GLU-1/.test(await P.content()) && !(await P.locator('#nbN').count()), 'Pembina melihat Bahan Habis Pakai binaan (baca saja)');
  // Admin melihat Sumber Daya
  await A.reload(); await A.waitForTimeout(300); await go(A, 'sd-sdm'); await A.selectOption('[data-sdowner]', '1'); await A.waitForTimeout(300); ok(/Ani ATLM/.test(await txt(A)) && !(await A.locator('#nsdN').count()), 'Admin melihat Sumber Daya (baca saja)');
  const as = await api(A, 'sdm_add', { name: 'X' }); ok(!as.ok, 'Admin tidak bisa menambah data Sumber Daya');

  // ---- Binaan lain: hak akses silang
  const B2 = await newPage();
  await firstLogin(B2, 'pkm02', pw2, 'Puskesmas02Baru');
  const su2 = await apiSetup(B2, 'P02'); ok(su2 && su2.done, 'Binaan lain menyelesaikan data awal (foto, alat, risiko)');
  const x1 = await api(B2, 'sheet_get', { id: +sid }); ok(!x1.ok, 'Binaan lain tidak bisa membuka lembar Puskesmas 01 (' + x1.e + ')');
  const x2 = await api(B2, 'case_mode', { id: c2.id, v: 'mandiri' }); ok(!x2.ok, 'Binaan lain tidak bisa mengubah kasus Puskesmas 01');
  const x3 = await api(B2, 'user_add', { role: 'binaan', name: 'x', username: 'hack1', pkmId: 1 }); ok(!x3.ok, 'Binaan tidak bisa memakai aksi Administrator');
  const x4 = await B2.evaluate(async () => (await fetch('kop.php?k=pkm:1')).status); ok(x4 === 404, 'Binaan lain tidak bisa melihat kop Puskesmas 01');
  const x5 = await B2.evaluate(async f => (await fetch('foto.php?f=' + f)).status, fid); ok(x5 === 404, 'Binaan lain tidak bisa melihat foto personel Puskesmas 01');
  const x6 = await api(B2, 'sdm_update', { id: +perId, k: 'name', v: 'X' }); ok(!x6.ok, 'Binaan lain tidak bisa mengubah personel Puskesmas 01');
  const x7 = await api(B2, 'bhp_newlot', { id: idP, lot: 'HACK', ed: '' }); ok(!x7.ok, 'Binaan lain tidak bisa memakai bahan Puskesmas 01');
  const st2 = await B2.evaluate(() => { const me = Core.me().pkmId, own = l => (l || []).every(x => x.pkmId === me); return { sheets: Core.S.sheets.length, cases: Core.S.cases.length, own: own(Core.S.risks) && own(Core.S.personel) && own(Core.S.bhp) && own(Core.S.alats), pkms: Core.S.pkms.length }; });
  ok(st2.sheets === 0 && st2.cases === 0 && st2.own && st2.pkms === 1, 'Status klien Binaan hanya berisi data Puskesmasnya sendiri');
  const csrf = await B2.evaluate(async () => (await fetch('api.php', { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ a: 'state' }) })).status);
  ok(csrf === 403, 'Permintaan tanpa token CSRF ditolak (403)');
  // Admin mengatur pembina laboratorium lewat kolom Pembina di Pengguna & Akses
  await A.reload(); await A.waitForTimeout(300); await go(A, 'pengguna');
  ok(await A.evaluate(() => [...document.querySelectorAll('th')].some(th => th.textContent === 'Pembina')) && (await A.locator('tr:has(input[value="pkm02"]) [data-pbpkm][data-slot]').count()) === 2, 'Pengguna & Akses: kolom Pembina (2 pilihan) pada akun Binaan');
  ok((await A.inputValue('tr:has(input[value="pkm01"]) [data-pbpkm][data-slot="1"]')) === String(pb1), 'Admin melihat pembina pilihan laboratorium');
  await A.selectOption('tr:has(input[value="pkm02"]) [data-pbpkm][data-slot="2"]', String(pb2)); await A.waitForTimeout(600);
  ok(dbqE(`SELECT user_id FROM pembina_pilih WHERE puskesmas_id=2 AND slot=2`) === String(pb2) && dbqE(`SELECT COUNT(*) FROM notifs WHERE to_key='u:${pb2}' AND body='Puskesmas Baru Tengah memilih Anda sebagai pembina.'`) === '1', 'Admin mengubah pembina laboratorium; pembina terpilih mendapat notifikasi');
  ok(!(await api(B2, 'pembina_set', { p1: 999 })).ok && !(await api(P, 'pembina_set', { pkmId: 2, p1: pb1 })).ok, 'Pembina/akun tidak sah ditolak; Pembina tidak bisa mengatur pilihan');
  await P.reload(); await P.waitForTimeout(400);
  ok(!(await P.evaluate(() => Core.S.pkms.some(x => x.id === 2))), 'Pembina 1 tidak melihat laboratorium yang memilih Pembina 2');
  // ganti pembina: pembina lama langsung kehilangan akses; riwayat komentar tetap
  const nKom = await P.evaluate(() => Core.S.notifs.filter(n => /Puskesmas Baru Ilir/.test(n.text) || /^Tertolak/.test(n.text)).length);
  await go(B, 'beranda'); await B.reload(); await B.waitForTimeout(500);
  await B.selectOption('[data-pbpkm][data-slot="1"]', String(pb2)); await B.waitForTimeout(600);
  const gP = await api(P, 'sheet_get', { id: +sid }); await P.reload(); await P.waitForTimeout(400);
  ok(!gP.ok && !(await P.evaluate(() => Core.S.pkms.length)) && !(await P.evaluate(() => Core.S.notifs.some(n => /Puskesmas Baru Ilir|^Tertolak/.test(n.text)))) && nKom > 0, 'Setelah diganti: pembina lama tidak bisa membuka lembar, data, dan notifikasi laboratorium itu');
  const cP = await api(P, 'sheet_comment', { sheetId: +sid, text: 'Masih bisa?' }), kP = await api(P, 'case_comment', { id: c2.id, text: 'Masih bisa?' });
  ok(!cP.ok && !kP.ok, 'Pembina lama tidak bisa berkomentar/konsultasi');
  ok((await P.evaluate(async () => (await fetch('kop.php?k=pkm:1')).status)) === 404 && (await P.evaluate(async f => (await fetch('foto.php?f=' + f)).status, fid)) === 404, 'Pembina lama tidak bisa melihat kop & foto personel laboratorium itu');
  await B.selectOption('[data-pbpkm][data-slot="2"]', String(pb1)); await B.waitForTimeout(600);
  const gP2 = await api(P, 'sheet_get', { id: +sid });
  ok(gP2.ok && gP2.r.comments.some(c => c.text === 'Periksa kalibrasi.') && gP2.r.comments.some(c => /Mohon arahan/.test(c.text)), 'Dipilih kembali: akses pulih, riwayat komentar tetap');
  const n0 = dbqE(`SELECT COUNT(*) FROM notifs WHERE to_key IN ('u:${pb1}','u:${pb2}') AND link='lembar-${sid}'`);
  await go(B, 'lembar-' + sid); await B.waitForTimeout(500); await B.fill('#cmt', 'Tanggapan untuk kedua pembina.'); await B.click('[data-act=sheetCmt]'); await B.waitForTimeout(500);
  ok(+dbqE(`SELECT COUNT(*) FROM notifs WHERE to_key IN ('u:${pb1}','u:${pb2}') AND link='lembar-${sid}'`) === +n0 + 2 && dbqE(`SELECT COUNT(*) FROM notifs WHERE to_key='pembina' AND id > (SELECT MAX(id)-5 FROM notifs)`) === '0', 'Komentar binaan hanya dikirim ke kedua pembina pilihannya');
  await go(B, 'beranda'); await B.waitForTimeout(300);
  await B.selectOption('[data-pbpkm][data-slot="2"]', ''); await B.waitForTimeout(500); await B.selectOption('[data-pbpkm][data-slot="1"]', String(pb1)); await B.waitForTimeout(600);
  ok(JSON.stringify(await B.evaluate(() => Core.pkm(Core.me().pkmId).pembina)) === JSON.stringify([pb1, null]), 'Pilihan pembina dapat dikosongkan/diganti kapan saja');
  // binaan pkm01 melihat komentar & saran pembina + notifikasi
  await go(B, 'beranda'); await B.reload(); await B.waitForTimeout(500);
  const nb = await B.evaluate(() => Core.S.notifs.map(n => n.text));
  ok(nb.some(x => /Komentar Pembina pada lembar/.test(x)) && nb.some(x => /Saran Pembina pada kasus/.test(x)), 'Binaan menerima notifikasi komentar & saran Pembina');
  // pkm28 baru
  const B28 = await newPage(); await firstLogin(B28, 'pkm28', pw28, 'Puskesmas28Baru'); ok(/Puskesmas Uji 28/.test(await txt(B28)), 'Akun Binaan baru (Puskesmas tambahan) dapat dipakai');
  // menu tahap berikut
  await go(B, 'dokkm'); ok(/tahap berikutnya \(Tahap 2\)/.test(await txt(B)), 'Menu Tahap 2 menampilkan keterangan tahap berikutnya');
  // logout
  await B.click('a[href^="logout.php"]'); await B.waitForTimeout(400); ok(/Nama pengguna/.test(await txt(B)), 'Keluar mengembalikan ke halaman masuk');
  // reset semua sandi sementara + CSV
  await A.reload(); await A.waitForTimeout(300); await go(A, 'pengguna');
  const before = await A.evaluate(() => Core.S.users.filter(x => x.role !== 'admin' && x.mustChange && x.active).map(x => x.username));
  ok(before.includes('pkm03') && !before.includes('pkm01') && !before.includes('pkm02'), 'Sasaran reset massal: hanya akun yang belum ganti sandi');
  await A.click('[data-act=userResetAll]'); ok((await txt(A)).includes(before.length + ' akun aktif'), 'Konfirmasi reset massal menyebut jumlah akun');
  const [dl] = await Promise.all([A.waitForEvent('download', { timeout: 15000 }).catch(() => null), (async () => { await A.click('#raOK'); await A.waitForSelector('#raCsv'); await A.click('#raCsv'); })()]);
  const csvTxt = dl ? require('fs').readFileSync(await dl.path(), 'utf8') : '';
  const rows = csvTxt.trim().split(/\r\n/).slice(1).map(l => l.split(',').map(c => c.replace(/^"|"$/g, '')));
  ok(dl && dl.suggestedFilename() === 'akun-sipandu.csv' && rows.length === before.length && rows.every(r => r.length === 4 && r[3].length >= 8), 'CSV terunduh berisi ' + before.length + ' akun dengan sandi sementara baru');
  const r3 = rows.find(r => r[2] === 'pkm03');
  ok(r3 && (await txt(A)).includes(r3[3]), 'Daftar di layar sama dengan isi CSV');
  const X = await newPage(); await login(X, 'pkm03', r3[3]); ok(/ganti kata sandi sementara/.test(await txt(X)), 'Sandi sementara baru dari CSV dapat dipakai masuk');
  const Y = await newPage(); await login(Y, 'pkm01', 'Puskesmas01Baru'); ok(!/salah/.test(await txt(Y)), 'Akun yang sudah ganti sandi tidak ikut direset');
  const nbr = await api(Y, 'user_reset_all', {}); ok(!nbr.ok, 'Selain Admin tidak bisa reset massal');
  // selftest
  const S = await newPage(); await S.goto(BASE + '/selftest.php?token=salah'); ok((await txt(S)).trim() === '403', 'Uji mandiri tanpa token ditolak');
  await S.goto(BASE + '/selftest.php?token=SELF-UJI-456'); const stt = await txt(S);
  ok(/mesin Westgard: setara Excel \+ skenario paper\s+OK/.test(stt) && /tabel lengkap\s+OK/.test(stt), 'Uji mandiri: mesin & tabel OK');
  await A.screenshot({ path: '/tmp/sp/admin.png', fullPage: true });
  await go(P, 'lembar-' + sid); await P.waitForTimeout(500); await P.screenshot({ path: '/tmp/sp/pembina_lembar.png', fullPage: true });
  // hapus lembar berisi hasil, kasus & komentar: semuanya ikut terhapus, tautan lot berikutnya dilepas
  const nRun = dbq(`SELECT COUNT(*) FROM runs WHERE sheet_id=${sid}`), nCase = dbq(`SELECT COUNT(*) FROM cases WHERE sheet_id=${sid}`);
  await api(Y, 'petugas_masuk', { personelId: +perId, pin: '864200' });
  const dAll = await api(Y, 'sheet_delete', { sheetId: +sid, alasan: 'Uji hapus lembar berisi hasil.' });
  ok(dAll.ok && +nRun > 0 && +nCase > 0 && dbq(`SELECT COUNT(*) FROM runs WHERE sheet_id=${sid}`) === '0' && dbq(`SELECT COUNT(*) FROM cases WHERE sheet_id=${sid}`) === '0' && dbq(`SELECT COUNT(*) FROM comments WHERE target='sheet' AND target_id=${sid}`) === '0' && dbq(`SELECT COUNT(*) FROM notifs WHERE link='lembar-${sid}'`) === '0' && dbq(`SELECT prev_id IS NULL FROM sheets WHERE id=${newSid}`) === '1', 'Hapus lembar: hasil, kasus, komentar, notifikasi ikut terhapus; lembar lanjutan tetap ada');
  ok(!(await api(P, 'sheet_delete', { sheetId: +newSid, alasan: 'Pembina mencoba hapus.' })).ok, 'Pembina tidak dapat menghapus lembar');
  console.log(errors.length ? 'GALAT JS:\n' + errors.join('\n') : 'Tanpa galat JavaScript');
  console.log(`pemeriksaan: ${n}, gagal: ${fail}`);
  await browser.close();
  process.exit(fail || errors.length ? 1 : 0);
})();
