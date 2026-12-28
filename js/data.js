/* ŞANTİYE — Yapı Ustası | Oyun verileri */
(function () {
  'use strict';

  const MATERIALS = [
    { id: 'beton', name: 'Beton', long: 'Hazır Beton', unit: 'torba', base: 1000, color: '#8e999e', light: '#c7cfd2' },
    { id: 'demir', name: 'Demir', long: 'İnşaat Demiri', unit: 'bağ', base: 2200, color: '#c46a3e', light: '#f1a77d' },
    { id: 'tugla', name: 'Tuğla', long: 'Duvar Tuğlası', unit: 'palet', base: 800, color: '#c4543f', light: '#ef9480' },
    { id: 'cephe', name: 'Cephe', long: 'Cephe & Cam', unit: 'paket', base: 1900, color: '#3e8da3', light: '#83c9da' }
  ];

  const STAGE_BASE = [
    {
      id: 'temel', name: 'Hafriyat & Temel', short: 'Temel', work: 6,
      req: { beton: 10, demir: 4 },
      desc: 'Saha düzleştirilir, hafriyat alınır ve radye temel dökülür. Her yapı burada başlar.',
      done: 'Temel atıldı! Zemin artık yükü taşımaya hazır.'
    },
    {
      id: 'kolon', name: 'Kolon & Perde', short: 'Kolon', work: 9,
      req: { beton: 12, demir: 10 },
      desc: 'Donatı kafesleri bağlanır, kalıplar kurulur ve ilk katların kolonları dökülür.',
      done: 'Kolonlar ayakta! Yapının iskeleti yükselmeye başladı.'
    },
    {
      id: 'karkas', name: 'Karkas & Döşeme', short: 'Karkas', work: 11,
      req: { beton: 14, demir: 9, tugla: 3 },
      desc: 'Kat döşemeleri ve üst kat kolonları tamamlanır. Bina artık gerçek siluetine kavuşur.',
      done: 'Karkas tamamlandı! Tüm katlar yerli yerinde.'
    },
    {
      id: 'duvar', name: 'Duvar & Çatı', short: 'Duvar', work: 10,
      req: { beton: 4, tugla: 14, demir: 3 },
      desc: 'Duvarlar örülür, çatı konstrüksiyonu kapatılır. Yağmura karşı korunma zamanı.',
      done: 'Duvarlar ve çatı tamam! Bina artık kapalı bir kabuk.'
    },
    {
      id: 'cephe', name: 'Cephe & Doğrama', short: 'Cephe', work: 8,
      req: { tugla: 4, cephe: 11 },
      desc: 'Dış cephe kaplaması yapılır, pencere ve kapı doğramaları takılır.',
      done: 'Cephe ışıl ışıl! Bina dışarıdan görünmeye başladı.'
    },
    {
      id: 'ince', name: 'İnce İşler & Teslim', short: 'Teslim', work: 6,
      req: { cephe: 8, tugla: 2 },
      desc: 'Boya, zemin, çevre düzenlemesi ve son rötuşlar yapılır. Anahtar teslime hazırlanır.',
      done: 'Son rötuşlar tamam! Anahtarlar teslim edilmeye hazır.'
    }
  ];

  const PROJECT_TEMPLATES = [
    {
      id: 'villa',
      name: 'Zeytin Villa',
      client: 'Aydın Ailesi',
      location: 'Çeşme · İzmir',
      blurb: 'Ege esintili, iki katlı bahçe villası. İlk şantiyen; temeli sağlam at.',
      floors: 2,
      factor: 1,
      reward: 320000,
      deadlineDays: 22,
      targetProfit: 118000,
      badge: 'BAŞLANGIÇ',
      style: {
        wall: '#f1e4cd', wallAlt: '#e8d8bd', trim: '#fbf4e6', accent: '#c9793e',
        roofColor: '#c45f3e', roofDark: '#9e472d', glass: '#6b9eac', frame: '#fbf5e9',
        door: '#35544c', base: '#b9ad9b', finish: '#d8c7a6', roofType: 'hip', bayX: 3, bayY: 2,
        floorH: 40, roofH: 36, paved: '#dbc9aa'
      },
      forecast: ['sunny', 'cloudy', 'sunny']
    },
    {
      id: 'apartman',
      name: 'Panorama Apartmanı',
      client: 'Deniz Yapı Koop.',
      location: 'Bornova · İzmir',
      blurb: 'Beş katlı, geniş balkonlu aile apartmanı. Ekip ve malzeme planı öne çıkar.',
      floors: 5,
      factor: 2,
      reward: 575000,
      deadlineDays: 31,
      targetProfit: 168000,
      badge: 'ORTA ÖLÇEK',
      style: {
        wall: '#eadbc4', wallAlt: '#dfceb4', trim: '#f9f2e5', accent: '#dc6a3f',
        roofColor: '#d0c7b7', roofDark: '#aba191', glass: '#5d90a3', frame: '#f8f2e6',
        door: '#2f4b4a', base: '#a99d8b', finish: '#d6c4a5', roofType: 'flat', bayX: 4, bayY: 3,
        floorH: 37, roofH: 16, paved: '#d4c3a5', balconies: true
      },
      forecast: ['cloudy', 'sunny', 'wind']
    },
    {
      id: 'rezidans',
      name: 'Liman Rezidansı',
      client: 'Ege Turizm A.Ş.',
      location: 'Alsancak · İzmir',
      blurb: 'Sekiz katlı, cam cepheli prestij projesi. Kariyerinin zirvesi için son sınav.',
      floors: 8,
      factor: 2.8,
      reward: 840000,
      deadlineDays: 37,
      targetProfit: 238000,
      badge: 'BÜYÜK PROJE',
      style: {
        wall: '#e7e6df', wallAlt: '#d9d8d0', trim: '#ffffff', accent: '#2c7773',
        roofColor: '#31504e', roofDark: '#223b3a', glass: '#4d91a8', frame: '#f7faf8',
        door: '#203c3e', base: '#9c9a92', finish: '#cfc6b4', roofType: 'flat', bayX: 5, bayY: 4,
        floorH: 35, roofH: 18, paved: '#d7d1c4', balconies: true, modern: true
      },
      forecast: ['sunny', 'cloudy', 'hot']
    }
  ];

  function buildStages(tpl) {
    return STAGE_BASE.map((s) => {
      const req = {};
      Object.keys(s.req).forEach((k) => { req[k] = Math.max(1, Math.round(s.req[k] * tpl.factor)); });
      return Object.assign({}, s, { req, work: Math.round(s.work * tpl.factor) });
    });
  }

  const PROJECTS = PROJECT_TEMPLATES.map((tpl) => Object.assign({}, tpl, { stages: buildStages(tpl) }));

  const WEATHER = {
    sunny: { id: 'sunny', name: 'Güneşli', eff: 1.04, icon: 'sun', note: 'Açık hava, tam verim' },
    cloudy: { id: 'cloudy', name: 'Parçalı Bulutlu', eff: 1.0, icon: 'cloud', note: 'İdeal çalışma havası' },
    rain: { id: 'rain', name: 'Yağmurlu', eff: 0.8, icon: 'rain', note: 'Çamur ve ıslak zemin: verim düşer' },
    hot: { id: 'hot', name: 'Sıcak', eff: 0.88, icon: 'heat', note: 'Öğle sıcağı ekibi yavaşlatır' },
    wind: { id: 'wind', name: 'Rüzgârlı', eff: 0.94, icon: 'wind', note: 'Vinç ve kalıp işleri yavaşlar' }
  };

  const WEATHER_POOL = ['sunny', 'sunny', 'sunny', 'cloudy', 'cloudy', 'rain', 'rain', 'hot', 'wind'];
  const WEATHER_AFTER = {
    sunny: ['sunny', 'sunny', 'cloudy', 'cloudy', 'hot', 'wind'],
    cloudy: ['sunny', 'cloudy', 'rain', 'rain', 'wind'],
    rain: ['rain', 'cloudy', 'cloudy', 'sunny', 'wind'],
    hot: ['hot', 'sunny', 'sunny', 'cloudy', 'wind'],
    wind: ['wind', 'cloudy', 'sunny', 'sunny', 'rain']
  };

  function priceOfStockOffer(matId, qty, discount, state) {
    const m = MATERIALS.find((x) => x.id === matId);
    return Math.round(state.prices[matId] * qty * (1 - discount));
  }

  const EVENTS = [
    {
      id: 'mikser', tag: 'TEDARİK', icon: 'truck', title: 'Mikser yolda kaldı',
      text: 'Beton mikseri trafikte kaldı; teslimat üç saat gecikecek. Ekip sahada boş bekliyor.',
      options: [
        { label: 'Ekspres teslimat iste', effects: { money: -4500 }, result: 'Mikser ekspresle geldi, iş akışı hiç kesilmedi.', tone: 'good' },
        { label: 'Bekle, boşluğu kapat', effects: { progressLoss: 0.1 }, result: 'Ekip üç saat boş kaldı; aktif aşamada %10 ilerleme kaybedildi.', tone: 'bad' }
      ]
    },
    {
      id: 'denetim', tag: 'MEVZUAT', icon: 'shield', title: 'İş güvenliği denetimi',
      text: 'Müfettişler şantiyede. İki çalışanın baretsiz olduğu ve korkulukların eksik kaldığı rapor edildi.',
      options: [
        { label: 'Eksikleri hemen gider', effects: { money: -5500, reputation: 4, morale: 3 }, result: 'Denetim temiz geçti; güvenlik sicilin güçlendi.', tone: 'good' },
        { label: 'Tutanağı imzala, devam et', effects: { reputation: -6 }, result: 'İtibar zedelendi; ekip morali de bundan etkilendi.', tone: 'bad' }
      ]
    },
    {
      id: 'zam', tag: 'EKİP', icon: 'users', title: 'Ekip zam istiyor',
      text: 'Ustalar artan iş temposu nedeniyle günlük yevmiyeye zam istiyor. Önlerinde yoğun bir dönem var.',
      options: [
        { label: 'Zammı kabul et', effects: { wageRaise: 100, morale: 14 }, result: 'Yevmiyeye kişi başı ₺100 eklendi; ekip morali yükseldi.', tone: 'neutral' },
        { label: 'Prim ver, konuyu kapat', effects: { money: -3500, morale: 9 }, result: 'Ekip primle motive oldu, zam ertelendi.', tone: 'good' },
        { label: 'Reddet', effects: { morale: -16 }, result: 'Ekip morali belirgin şekilde düştü.', tone: 'bad' }
      ]
    },
    {
      id: 'demir_firsat', tag: 'PİYASA', icon: 'tag', title: 'Fırsatçı tedarikçi',
      text: 'Bir tedarikçi elinde kalan demirleri piyasa fiyatının %15 altına bırakıyor. Kontenjan sınırlı.',
      options: [
        { label: '10 bağ demiri kap', cost: (s) => priceOfStockOffer('demir', 10, 0.15, s), effects: { stock: { demir: 10 } }, result: '10 bağ demir indirimle depoya girdi.', tone: 'good' },
        { label: 'İlgilenmiyorum', effects: {}, result: 'Fırsat kaçtı; ekip işe devam etti.', tone: 'neutral' }
      ]
    },
    {
      id: 'komsu', tag: 'ÇEVRE', icon: 'megaphone', title: 'Komşu gürültüden şikâyetçi',
      text: 'Karşı binanın sakinleri sabah erken başlayan çalışmadan rahatsız. Muhtar bir uzlaşma bekliyor.',
      options: [
        { label: 'Gürültü tazminatı öde', effects: { money: -3200, reputation: 3 }, result: 'Komşularla uzlaşıldı; şantiye itibarı korundu.', tone: 'good' },
        { label: 'Çalışmaya devam et', effects: { reputation: -5, morale: -3 }, result: 'Şikâyet kayda geçti; itibar düştü.', tone: 'bad' }
      ]
    },
    {
      id: 'taseron', tag: 'HIZ', icon: 'bolt', title: 'Taşeron destek teklifi',
      text: 'Çevre şantiyeden boşta kalan bir kalıp ekibi, bugün için destek verebileceğini söylüyor.',
      options: [
        { label: 'Destek ekibini kirala', effects: { money: -7500, progressBoost: 0.18, morale: 2 }, result: 'Taşeron ekibi aktif aşamayı ileri taşıdı (+%18).', tone: 'good' },
        { label: 'Kendi ekibimizle devam', effects: { morale: 2 }, result: 'Ekip kendi işini kendi bitirmeye kararlı.', tone: 'neutral' }
      ]
    },
    {
      id: 'ruhsat', tag: 'RESMÎ', icon: 'file', title: 'Belediye ek harç talebi',
      text: 'Belediye, yeni yönetmelik gereği çevre düzenlemesi için ek harç talep ediyor.',
      options: [
        { label: 'Harcı öde', effects: { money: -4200, reputation: 2 }, result: 'Harç yatırıldı, ruhsat dosyası güncellendi.', tone: 'good' },
        { label: 'Süreç itirazı başlat', effects: { progressLoss: 0.12, reputation: -2 }, result: 'İtiraz süreci bir günlük gecikmeye yol açtı.', tone: 'bad' }
      ]
    },
    {
      id: 'cay', tag: 'EKİP', icon: 'tea', title: 'Ekip çay molası istiyor',
      text: 'Öğle sıcağında ekip kısa bir mola ve sıcak çay istiyor. Moraller biraz düşük görünüyor.',
      options: [
        { label: 'Simit ve çay ısmarla', effects: { money: -1600, morale: 11, reputation: 1 }, result: 'Kısa mola ekip morallerini yükseltti.', tone: 'good' },
        { label: 'Mesaiye devam', effects: { morale: -5, progressBoost: 0.04 }, result: 'Mola verilmedi; iş biraz hızlandı ama moral düştü.', tone: 'neutral' }
      ]
    },
    {
      id: 'saganak', tag: 'HAVA', icon: 'rain', title: 'Ani sağanak uyarısı',
      text: 'Meteoroloji öğleden sonra ani sağanak uyarısı verdi. Açık alandaki işler risk altında.',
      options: [
        { label: 'Branda ve pompa kirala', effects: { money: -2800 }, result: 'Sağanak hazırlıksız yakalanılmadı; iş akışı korundu.', tone: 'good' },
        { label: 'Riski al, devam et', effects: { progressLoss: 0.13 }, result: 'Sağanak ekibe iki saat kaybettirdi.', tone: 'bad' }
      ]
    },
    {
      id: 'tugla_firsat', tag: 'PİYASA', icon: 'bricks', title: 'Tuğla fazlası satılık',
      text: 'Yakındaki bir şantiyeden 10 palet sağlam tuğla uygun fiyata satılık. Depoda yer var.',
      options: [
        { label: '10 palet tuğlayı al', cost: (s) => priceOfStockOffer('tugla', 10, 0.2, s), effects: { stock: { tugla: 10 } }, result: '10 palet tuğla indirimle depoya indi.', tone: 'good' },
        { label: 'Alma', effects: {}, result: 'Teklif geri çevrildi.', tone: 'neutral' }
      ]
    },
    {
      id: 'cephe_firsat', tag: 'PİYASA', icon: 'window', title: 'Cephe paketi fırsatı',
      text: 'Bir üretici sezon sonu kampanyasıyla cephe ve cam paketlerini %15 indirimle veriyor.',
      options: [
        { label: '10 paket cepheyi al', cost: (s) => priceOfStockOffer('cephe', 10, 0.15, s), effects: { stock: { cephe: 10 } }, result: '10 paket cephe indirimle depoya girdi.', tone: 'good' },
        { label: 'Kampanyayı kaçır', effects: {}, result: 'Kampanya kaçtı; işe devam edildi.', tone: 'neutral' }
      ]
    }
  ];

  const HOURS_PER_SECOND = 2; // 1x hızda 1 oyun günü = 12 saniye
  const WORK_START = 6;
  const WORK_END = 22;
  const EVENT_HOUR = 10;

  function fmtMoney(n) {
    const v = Math.round(n);
    const sign = v < 0 ? '−' : '';
    return sign + '₺' + Math.abs(v).toLocaleString('tr-TR');
  }
  function fmtNum(n, digits) {
    return Number(n).toLocaleString('tr-TR', { minimumFractionDigits: digits || 0, maximumFractionDigits: digits == null ? 1 : digits });
  }
  function fmtPct(n, digits) {
    return '%' + Math.round((n || 0) * 100).toLocaleString('tr-TR');
  }
  function fmtClock(hour) {
    const h = Math.floor(hour) % 24;
    const m = Math.floor((hour - Math.floor(hour)) * 60);
    return String(h).padStart(2, '0') + ':' + String(m).padStart(2, '0');
  }
  function clamp(v, lo, hi) { return Math.max(lo, Math.min(hi, v)); }
  function esc(s) {
    return String(s == null ? '' : s).replace(/[&<>"']/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));
  }
  function lerp(a, b, t) { return a + (b - a) * t; }
  function smooth(t) { t = clamp(t, 0, 1); return t * t * (3 - 2 * t); }

  window.SantiyeData = {
    MATERIALS, STAGE_BASE, PROJECTS, WEATHER, WEATHER_POOL, WEATHER_AFTER, EVENTS,
    HOURS_PER_SECOND, WORK_START, WORK_END, EVENT_HOUR,
    fmtMoney, fmtNum, fmtPct, fmtClock, clamp, esc, lerp, smooth
  };
})();
