// Oyunun sabit verileri: birlikler, beylikler, şehirler, teçhizat, yapılar. Bütün adlar kurgudur.
import { W_BOW, W_LANCE, W_SPEAR, W_SWORD } from './rig.js';

// ---------------------------------------------------------------- birlikler
const ROLE = { //      hp  zırh  hasar hız  beceri kademe ücret bedel
  acemi: { k: 0, hp: 62, arm: .06, dmg: 21, sk: .22, t: 1, w: 1, c: 12, wpn: W_SPEAR, up: ['mizrak', 'avci'] },
  mizrak: { k: 0, hp: 78, arm: .20, dmg: 27, sk: .42, t: 2, w: 2, c: 34, wpn: W_SPEAR, sh: 1, up: ['kilic', 'akinci'] },
  kilic: { k: 0, hp: 98, arm: .42, dmg: 34, sk: .66, t: 3, w: 4, c: 82, wpn: W_SWORD, sh: 1, up: [] },
  avci: { k: 1, hp: 56, arm: .04, dmg: 20, sk: .34, t: 1, w: 1, c: 18, wpn: W_BOW, up: ['okcu', 'atliok'] },
  okcu: { k: 1, hp: 68, arm: .14, dmg: 27, sk: .72, t: 3, w: 4, c: 78, wpn: W_BOW, up: [] },
  akinci: { k: 2, hp: 76, arm: .16, dmg: 29, sk: .48, t: 2, w: 4, c: 70, wpn: W_SWORD, sh: 1, horse: 'at', hhp: 95, up: ['agir'] },
  atliok: { k: 2, hp: 72, arm: .16, dmg: 23, sk: .64, t: 3, w: 6, c: 112, wpn: W_BOW, horse: 'at', hhp: 95, up: [] },
  agir: { k: 2, hp: 104, arm: .46, dmg: 40, sk: .70, t: 4, w: 9, c: 190, wpn: W_LANCE, sh: 1, horse: 'at', hhp: 125, up: ['hassa'] },
  hassa: { k: 2, hp: 128, arm: .56, dmg: 46, sk: .86, t: 5, w: 14, c: 330, wpn: W_LANCE, sh: 1, horse: 'atzirh', hhp: 180, up: [] },
};
const CUL = {
  uc: { ad: 'Uç', n: ['Azap', 'Mızraklı Yaya', 'Zırhlı Alp', 'Avcı', 'Kemankeş', 'Akıncı', 'Atlı Okçu', 'Sipahi', 'Hassa Alpı'], m: ['azap', 'azap', 'sipahi', 'okcu', 'okcu', 'azap', 'okcu', 'sipahi', 'bey'], sh: 'kalkan', sw: 'kilic', st: 'kiremit' },
  kuzey: { ad: 'Kuzeyli', n: ['Oba Eri', 'Kargıcı', 'Demir Yaya', 'Orman Avcısı', 'Uzun Yaycı', 'Ulak Süvarisi', 'Sınır Yaycısı', 'Zırhlı Süvari', 'Ak Muhafız'], m: ['haydut', 'bizans', 'bizans', 'haydut', 'azap', 'bizans', 'mogol', 'bizans', 'bizans'], sh: 'kalkanuzun', sw: 'kilicduz', st: 'kiremit' },
  bozkir: { ad: 'Bozkırlı', n: ['Çoban', 'Sürek Eri', 'Nöker', 'Genç Yaycı', 'Merkit Yaycı', 'Çapulcu', 'Ok Süvarisi', 'Kargılı Nöker', 'Börü Muhafızı'], m: ['haydut', 'mogol', 'mogol', 'mogol', 'mogol', 'mogol', 'mogol', 'mogol', 'mogol'], sh: 'kalkan', sw: 'kilic', st: 'bozkir' },
  col: { ad: 'Çöllü', n: ['Vaha Eri', 'Kervan Koruması', 'Kum Kılıcı', 'Kuş Avcısı', 'Kum Kemankeşi', 'Cemmaz Atlısı', 'Rüzgâr Atlısı', 'Zırhlı Fâris', 'Saray Fârisi'], m: ['azap', 'azap', 'sipahi', 'okcu', 'okcu', 'azap', 'azap', 'sipahi', 'bey'], sh: 'kalkan', sw: 'kilic', st: 'col' },
  haydut: { ad: 'Eşkıya', n: ['Yol Kesen', 'Eşkıya', 'Eşkıya Başı', 'Pusucu', 'Pusucu', 'Atlı Haydut', 'Atlı Haydut', 'Atlı Haydut', 'Haydut Reisi'], m: ['haydut', 'haydut', 'haydut', 'haydut', 'haydut', 'haydut', 'haydut', 'haydut', 'haydut'], sh: 'kalkan', sw: 'balta', st: 'kiremit' },
};
export const CULTURE = CUL;
export const ROLES = Object.keys(ROLE);
export const TROOP = {};
for (const c in CUL) ROLES.forEach((r, i) => { const R = ROLE[r]; TROOP[c + '_' + r] = { ...R, id: c + '_' + r, cul: c, role: r, ad: CUL[c].n[i], mesh: CUL[c].m[i], shield: R.sh ? CUL[c].sh : null, sword: CUL[c].sw, up: R.up.map(u => c + '_' + u) }; });
export const GRUP = ['Piyade', 'Okçu', 'Süvari'];
export const strength = l => l.reduce((s, t) => s + t.n * TPOW(t.id), 0);
export const TPOW = id => { const t = TROOP[id]; return (t.hp / 70) * (1 + t.arm) * (t.dmg / 26) * (.6 + t.sk) * (t.horse ? 1.65 : 1) * (t.k === 1 ? 1.12 : 1); };
export const count = l => l.reduce((s, t) => s + t.n, 0);
/** Kültür + nitelik için ordu karışımı üretir */
export function mix(cul, n, q = .4, rnd = Math.random) {
  const w = { acemi: 1.6 - q * 1.7, mizrak: 1.0, kilic: q * 1.3, avci: .9 - q * .8, okcu: .1 + q * .9, akinci: .55, atliok: .15 + q * .4, agir: q * .75, hassa: q > .55 ? (q - .45) * .9 : 0 };
  if (cul === 'bozkir') { w.atliok = 1.1 + q; w.akinci = 1.0; w.kilic *= .4; w.mizrak *= .5; } if (cul === 'kuzey') { w.kilic *= 1.5; w.agir *= 1.3; w.atliok *= .2; } if (cul === 'haydut') { w.atliok = 0; w.agir = 0; w.hassa = 0; w.kilic = .3; w.okcu = 0; }
  const k = Object.keys(w), v = k.map(r => Math.max(0, w[r]) * (.7 + rnd() * .6)), s = v.reduce((a, b) => a + b, 0), out = []; let left = n; k.forEach((r, i) => { const c = i === k.length - 1 ? 0 : Math.min(left, Math.round(n * v[i] / s)); if (c > 0) { out.push({ id: cul + '_' + r, n: c }); left -= c; } }); if (left > 0) { const id = cul + '_' + (q > .5 ? 'mizrak' : 'acemi'), e = out.find(t => t.id === id); e ? e.n += left : out.push({ id, n: left }); } return out;
}
export function addTroop(l, id, n) { const e = l.find(t => t.id === id); if (e) e.n += n; else if (n > 0) l.push({ id, n }); for (let i = l.length - 1; i >= 0; i--) if (l[i].n <= 0) l.splice(i, 1); }

// ---------------------------------------------------------------- beylikler (0 = oyuncu)
export const FACTIONS = [
  { id: 0, ad: 'Uç Beyliği', bg: '#9c2b20', fg: '#ecd9ab', dam: 0, cul: 'uc', bas: '' },
  { id: 1, ad: 'Karadoğan', bg: '#1f2a3a', fg: '#d9b45a', dam: 2, cul: 'uc', bas: 'Tuğrul Bey' },
  { id: 2, ad: 'Yalgınoğlu', bg: '#23603f', fg: '#ecdcae', dam: 5, cul: 'uc', bas: 'Orhun Bey' },
  { id: 3, ad: 'Demirkapı', bg: '#5a5f66', fg: '#f0e8d4', dam: 4, cul: 'kuzey', bas: 'Voyvoda Radomir' },
  { id: 4, ad: 'Ak Orda', bg: '#dcd3bd', fg: '#8d2a20', dam: 10, cul: 'bozkir', bas: 'Temürboğa Han' },
  { id: 5, ad: 'Sarıkum Emirliği', bg: '#c4902f', fg: '#33241a', dam: 7, cul: 'col', bas: 'Emir Harzem' },
  { id: 6, ad: 'Gökbörü', bg: '#2b6f86', fg: '#efe6cf', dam: 3, cul: 'bozkir', bas: 'Alaca Han' },
  { id: 7, ad: 'Vestmar Krallığı', bg: '#2c3f7d', fg: '#e9dcb5', dam: 11, cul: 'kuzey', bas: 'Kral Aldemar' },
  { id: 8, ad: 'Turnaova', bg: '#6d2f55', fg: '#efd9b0', dam: 13, cul: 'uc', bas: 'Selcen Hatun' },
  { id: 9, ad: 'Kızılkaya', bg: '#7a3a1c', fg: '#f0dfb8', dam: 12, cul: 'col', bas: 'Sultan Rüstem' },
  { id: 10, ad: 'Buzdere', bg: '#8fa6b3', fg: '#1d2c3a', dam: 9, cul: 'kuzey', bas: 'Prens Ivarin' },
  { id: 11, ad: 'Deniz Kapısı', bg: '#14504e', fg: '#e6d8a8', dam: 6, cul: 'col', bas: 'Reis Burak' },
];
export const HAYDUT = { id: -1, ad: 'Eşkıya', bg: '#3b342c', fg: '#b9a98a', dam: 11, cul: 'haydut', bas: '' };

// ad, x, y (harita birimi; 1 = 100 km), beylik, tür (2 şehir, 1 kale), önem
export const PLACES = [
  ['Uçkale', 12.95, 6.35, 0, 1, 1], ['Yelpınar', 13.55, 7.55, 1, 2, 2], ['Karageçit', 14.65, 7.75, 1, 1, 1], ['Doğanlı', 14.85, 6.55, 1, 2, 3], ['Tuzgöz', 12.1, 7.3, 1, 1, 1],
  ['Yalgın', 16.9, 6.2, 2, 2, 3], ['Kavaklı', 17.8, 7.3, 2, 2, 2], ['Selvice', 16.45, 5.35, 2, 1, 1], ['Yosunlu', 18.3, 5.9, 2, 1, 1],
  ['Demirkapı', 14.4, 9.35, 3, 2, 3], ['Kurtboğazı', 12.65, 8.95, 3, 1, 2], ['Taşhisar', 15.85, 8.05, 3, 1, 1],
  ['Aktepe', 10.3, 6.6, 4, 2, 3], ['Sungur', 9.1, 7.75, 4, 1, 2], ['Kımızlı', 10.95, 7.85, 4, 2, 2], ['Ulubel', 9.5, 5.75, 4, 1, 1],
  ['Sarıkum', 5.1, 3.55, 5, 2, 3], ['Hurmalık', 3.5, 2.75, 5, 2, 2], ['Ay Kuyusu', 6.6, 3.75, 5, 1, 1], ['Serapkale', 1.7, 2.7, 5, 1, 2],
  ['Gökbörü', 5.4, 6.45, 6, 2, 3], ['Bozçadır', 6.9, 5.45, 6, 2, 2], ['Yankı', 4.6, 5.25, 6, 1, 1], ['Göl Hisarı', 2.65, 6.2, 6, 1, 2],
  ['Vestmar', 17.1, 9.35, 7, 2, 3], ['Morfjell', 17.35, 8.1, 7, 1, 2], ['Kargaburnu', 15.75, 9.95, 7, 2, 2],
  ['Turna', 13.25, 4.35, 8, 2, 3], ['Bağlıtepe', 12.05, 5.35, 8, 1, 1], ['Narlıbel', 14.45, 5.0, 8, 2, 2], ['Kızhisarı', 11.25, 3.7, 8, 1, 2],
  ['Kızılkaya', 2.4, 4.55, 9, 2, 3], ['Yarhisar', 1.1, 5.3, 9, 1, 2], ['Kükürt', 3.6, 4.35, 9, 1, 1],
  ['Buzdere', 3.4, 8.95, 10, 2, 3], ['Kırağı', 5.3, 9.1, 10, 1, 1], ['Ayaz', 1.65, 8.35, 10, 2, 2], ['Akdişler', 7.4, 8.35, 10, 1, 2],
  ['Deniz Kapısı', 7.7, 3.25, 11, 2, 3], ['Mercan', 7.05, 1.95, 11, 2, 2], ['Fenerburnu', 10.8, 2.75, 11, 1, 1], ['İncirlik Burnu', 15.65, 3.35, 11, 2, 2], ['Zeytinli', 17, 4.3, 11, 1, 1],
];
export const VNAMES = 'Akpınar Karaağaç Yenice Söğütlü Çayırova Beşkavak Kuzgun Güllüce Taşağıl Ortaköy Dargeçit Önüaçık Bozburunlu Sazlık Gelincik Arpalı Keklik Sarnıç Üçkuyu Armutlu Çamlıbel Dereiçi Kartalkaya Pınarbaşı Yaylacık Kovanlık Değirmen Saklı Ceviz Karacaören Ilıca Tekke Alıç Dikmen Yazır Kınık Bayat Afşar Salur Çepni Eymir Kargın Yıva Dodurga Bostan Harman Kızılcık Badem Sumak Çiğdem Ahlatlı Kuşlu Elmalı Şahin Balık Kervan Köprü Pelit Mersinli Akça Karaca Süğlün Yağmur Tozlu Çakıl Mağara Turunç Hisarcık Ardıç Gürgen Meşeli Yamaç Oluk Kepezli Tınaz Çardak Kekik Nergis Zambak Boğa Koçlu Sığırtmaç Ebe Tuzla Kiraz Ayva Fındık Susam Kalaycı Demirci Çömlek'.split(' ');
export const LORDS = 'Aydemir Bahadır Çağrı Dündar Ertaş Gündüz Hamza İlbey Kayı Korkut Mengü Osmanşah Pusat Saltuk Sungurtekin Turgut Umur Yağız Yakup Zülfikar Alpagut Balaban Bozan Demirtaş Karahan İnanç Konur Samsa Şahinşah Tarkan'.split(' ');
export const LORDS_K = 'Baldrik Casimir Dragan Edric Feodor Goran Halvard Isembard Jorund Konrad Leofric Miroslav Osric Ragnar Stefan Theodric Ulrik Vladan Wulfgar Yaromir'.split(' ');
export const LORDS_C = 'Abdar Basir Cavit Dâvud Eşref Feyzullah Galip Halid İdris Kemal Lütfi Mansur Nasır Rafi Salim Tarık Vahid Zeyd Yusuf Harun'.split(' ');

// ---------------------------------------------------------------- teçhizat
export const ITEMS = {
  kilic: [{ ad: 'Pala', d: 30, p: 0 }, { ad: 'Çelik Kılıç', d: 37, p: 260 }, { ad: 'Dımışki Kılıç', d: 45, p: 780 }, { ad: 'Yıldırım Kılıcı', d: 55, p: 2200 }],
  yay: [{ ad: 'Av Yayı', d: 30, v: 50, p: 0 }, { ad: 'Kemik Yay', d: 38, v: 56, p: 320 }, { ad: 'Boynuz Yay', d: 47, v: 62, p: 900 }, { ad: 'Tozkoparan', d: 58, v: 70, p: 2500 }],
  mizrak: [{ ad: 'Dişbudak Kargı', d: 34, p: 0 }, { ad: 'Çelik Uçlu Kargı', d: 42, p: 240 }, { ad: 'Sipahi Kargısı', d: 52, p: 820 }, { ad: 'Tuğlu Kargı', d: 64, p: 2100 }],
  zirh: [{ ad: 'Deri Cebe', a: .18, p: 0 }, { ad: 'Zincir Gömlek', a: .32, p: 420 }, { ad: 'Pul Zırh', a: .45, p: 1200 }, { ad: 'Altın Kakma Zırh', a: .58, p: 3400 }],
  at: [{ ad: 'Bozkır Atı', h: 130, s: 11.6, p: 0 }, { ad: 'Doru Küheylan', h: 160, s: 12.4, p: 480 }, { ad: 'Kır Savaş Atı', h: 200, s: 12.8, p: 1350 }, { ad: 'Zırhlı Karayel', h: 270, s: 13.2, p: 3800 }],
};
export const ITEMAD = { kilic: 'Kılıç', yay: 'Yay', mizrak: 'Mızrak', zirh: 'Zırh', at: 'At' };
export const SKILLS = {
  guc: { ad: 'Bilek', d: 'Kılıç ve mızrak hasarı +%7' }, nisan: { ad: 'Nişan', d: 'Ok hasarı +%7, yay daha çabuk gerilir' }, dayanik: { ad: 'Dayanıklılık', d: 'Can +12' },
  binici: { ad: 'Binicilik', d: 'At hızı ve canı +%5' }, onder: { ad: 'Önderlik', d: 'Ordu sınırı +12, moral +3' }, tabip: { ad: 'Tabiplik', d: 'Düşen askerlerin +%6’sı yaralı kurtulur' }, ticaret: { ad: 'Ticaret', d: 'Vergi ve ganimet +%6' }, akil: { ad: 'Töre', d: 'Elçilik ve ikna gücü artar' },
};
export const BUILD = {
  sur: { ad: 'Surlar', d: 'Kapı ve duvarlar sağlamlaşır', c: [600, 1400, 3000] }, kisla: { ad: 'Kışla', d: 'Her gün daha çok ve daha iyi asker toplanır', c: [450, 1100, 2400] },
  pazar: { ad: 'Çarşı', d: 'Günlük vergi artar', c: [500, 1200, 2600] }, ambar: { ad: 'Ambar', d: 'Şehir erzak üretir, kuşatmaya dayanır', c: [350, 900, 1900] }, tekke: { ad: 'Şifahane', d: 'Yaralılar çabuk iyileşir, halk memnun olur', c: [400, 1000, 2200] },
};
export const RANKS = [[0, 'Uç Beyi'], [4, 'Bey'], [9, 'Büyük Bey'], [16, 'Emir'], [26, 'Sultan'], [43, 'Cihan Hükümdarı']];
export const rankOf = n => { let r = RANKS[0][1]; for (const [k, a] of RANKS) if (n >= k) r = a; return r; };
