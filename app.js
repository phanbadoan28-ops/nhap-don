/******************************************************************
 * 1_Text.gs: xử lý chữ (bỏ dấu, viết tắt) và tìm tên địa danh trong câu
 ******************************************************************/

// Bỏ dấu, chữ thường, ký tự lạ -> khoảng trắng (giữ chữ và số)
function normKeep(s) {
  if (!s) return '';
  s = String(s).toLowerCase().replace(/[\uD800-\uDFFF]/g, ' ');
  s = s.normalize('NFD').replace(/[̀-ͯ]/g, '').replace(/đ/g, 'd').replace(/Đ/g, 'd');
  return s.replace(/[^\p{L}\p{N}]/gu, ' ');
}
function norm(s) { return normKeep(s).replace(/\s+/g, ' ').trim(); }

// Mở rộng chữ viết tắt địa chỉ (trên chuỗi đã bỏ dấu)
function expandAbbr(n) {
  var t = ' ' + n + ' ';
  var rules = [
    [/ tp /g, ' thanh pho '], [/ tt /g, ' thi tran '], [/ tx /g, ' thi xa '],
    [/ h /g, ' huyen '], [/ x /g, ' xa '], [/ ph /g, ' phuong '],
    [/ q (\d+) /g, ' quan $1 '], [/ p (\d+) /g, ' phuong $1 '],
    [/ q(\d+) /g, ' quan $1 '], [/ p(\d+) /g, ' phuong $1 '],
    [/ (tphcm|tp hcm|hcm|sg|sai gon|saigon|tp ho chi minh) /g, ' ho chi minh '],
    [/ (tphn|tp hn) /g, ' ha noi '],
    [/ gv /g, ' go vap '], [/ pn /g, ' phu nhuan '], [/ (bth|bthanh) /g, ' binh thanh '],
    [/ btan /g, ' binh tan '], [/ cg /g, ' cau giay '], [/ hbt /g, ' hai ba trung '],
    [/ hk /g, ' hoan kiem '], [/ hn /g, ' ha noi '],
    // Quận 2, Quận 9 (HCM) đã gộp thành TP Thủ Đức từ 2021
    [/ quan (2|9) /g, ' thu duc ']
  ];
  for (var i = 0; i < rules.length; i++) {
    // chạy 2 lần để bắt các từ viết tắt đứng sát nhau
    t = t.replace(rules[i][0], rules[i][1]).replace(rules[i][0], rules[i][1]);
  }
  return t;
}
function textOf(addr) { return expandAbbr(normKeep(addr).replace(/\s+/g, ' ').trim()); }

var PREFIXES = 'tinh|thanh pho|tp|huyen|quan|thi xa|xa|phuong|thi tran|dac khu';
var PREFIX_RE = new RegExp('^(' + PREFIXES + ') ');
function baseName(name) { return norm(name).replace(PREFIX_RE, '').trim(); }
function isNum(s) { return /^\d+$/.test(s); }

// ---- Chỉ mục tên -> danh sách địa danh, để tìm nhanh (không phải dò từng địa danh) ----
var _IDX_CACHE = {};
function nameIndex(items, cacheKey) {
  if (cacheKey && _IDX_CACHE[cacheKey]) return _IDX_CACHE[cacheKey];
  var idx = { base: {}, full: {}, maxWords: 1 };
  (items || []).forEach(function (it) {
    var b = baseName(it.name), f = norm(it.name);
    if (b) { (idx.base[b] = idx.base[b] || []).push(it); idx.maxWords = Math.max(idx.maxWords, b.split(' ').length); }
    if (f) { (idx.full[f] = idx.full[f] || []).push(it); idx.maxWords = Math.max(idx.maxWords, f.split(' ').length); }
  });
  if (cacheKey) _IDX_CACHE[cacheKey] = idx;
  return idx;
}
// Các cụm từ (1..n từ) trong câu, kèm vị trí ký tự trong chuỗi " a b c "
function ngrams(text, maxN) {
  var words = text.trim().split(' ').filter(function (w) { return w; });
  var pos = [], p = 0, t = ' ' + words.join(' ') + ' ';
  for (var i = 0; i < words.length; i++) { pos.push(p); p += words[i].length + 1; }
  var out = [];
  for (var i = 0; i < words.length; i++) {
    for (var n = 1; n <= maxN && i + n <= words.length; n++) {
      out.push({ s: words.slice(i, i + n).join(' '), pos: pos[i], i: i, n: n, words: words });
    }
  }
  return out;
}
function prefixBefore(g, prefixRe) {
  // có chữ tiền tố (xã/phường/huyện...) đứng ngay trước cụm từ không?
  var before = g.words.slice(Math.max(0, g.i - 2), g.i).join(' ');
  var re = new RegExp('(^| )(' + prefixRe + ')$');
  return re.test(before);
}

// Tìm TẤT CẢ địa danh khớp trong câu. Có kết quả kèm tiền tố thì chỉ giữ các kết quả đó.
function matchAll(text, items, prefixRe, parent, cacheKey) {
  var idx = nameIndex(items, cacheKey);
  var pre = [], bare = [], seen = {};
  ngrams(text, idx.maxWords + 2).forEach(function (g) {
    // Quận 7 / Phường 12: phải có cả chữ + số
    var fullHits = idx.full[g.s] || [];
    fullHits.forEach(function (it) {
      if (isNum(baseName(it.name)) && !seen['p' + it.id]) { seen['p' + it.id] = 1; pre.push({ item: it, pos: g.pos, parent: parent, prefixed: true }); }
    });
    var hits = idx.base[g.s] || [];
    hits.forEach(function (it) {
      var b = baseName(it.name);
      if (isNum(b)) return;
      if (prefixBefore(g, prefixRe)) {
        if (!seen['p' + it.id]) { seen['p' + it.id] = 1; pre.push({ item: it, pos: g.pos, parent: parent, prefixed: true }); }
      } else if (b.indexOf(' ') > 0 && b.length >= 5) {
        var before = g.words.slice(Math.max(0, g.i - 1), g.i).join(' ');
        if (!/^(duong|pho|ngo|hem|kiet|d)$/.test(before) && !seen['b' + it.id]) { seen['b' + it.id] = 1; bare.push({ item: it, pos: g.pos, parent: parent, prefixed: false }); }
      }
    });
  });
  return pre.length ? pre : bare;
}

// Tìm 1 địa danh: ưu tiên vị trí xuất hiện SAU CÙNG, rồi tên dài nhất
function findInText(text, items, cacheKey) {
  var idx = nameIndex(items, cacheKey), best = null;
  ngrams(text, idx.maxWords).forEach(function (g) {
    var cands = [];
    (idx.base[g.s] || []).forEach(function (it) { var b = baseName(it.name); if (!isNum(b) && b.length >= 2) cands.push(it); });
    (idx.full[g.s] || []).forEach(function (it) { cands.push(it); });
    cands.forEach(function (it) {
      if (!best || g.pos > best.pos || (g.pos === best.pos && g.s.length > best.len)) best = { item: it, pos: g.pos, len: g.s.length };
    });
  });
  return best;
}
function findPrefixed(text, items, prefixRe, cacheKey) {
  var idx = nameIndex(items, cacheKey), best = null;
  ngrams(text, idx.maxWords).forEach(function (g) {
    (idx.base[g.s] || []).forEach(function (it) {
      if (!prefixBefore(g, prefixRe)) return;
      if (!best || g.pos > best.pos || (g.pos === best.pos && g.s.length > best.len)) best = { item: it, pos: g.pos, len: g.s.length, prefixed: true };
    });
  });
  return best;
}
function findPlace(text, items, prefixRe, cacheKey) {
  var r = findPrefixed(text, items, prefixRe, cacheKey);
  if (r) return r;
  r = findInText(text, items, cacheKey);
  if (r) r.prefixed = false;
  return r;
}
// So khớp theo tên (vd tên AI trả về, tên trên bản đồ)
function findByName(name, items) {
  if (!name) return null;
  var want = baseName(name);
  if (!want) return null;
  for (var i = 0; i < items.length; i++) if (baseName(items[i].name) === want) return items[i];
  for (var i = 0; i < items.length; i++) {
    var b = baseName(items[i].name);
    if (b.length >= 3 && (want.indexOf(b) >= 0 || b.indexOf(want) >= 0)) return items[i];
  }
  return null;
}

// Ranh giới từ cho tiếng Việt (\b của JS không hiểu chữ có dấu)
function W(src, flags) {
  return new RegExp('(?<![\\p{L}\\p{N}])(?:' + src + ')(?![\\p{L}\\p{N}])', (flags || '') + 'u');
}
function trimPunct(s) { return String(s || '').replace(/^[\s,.\-:]+|[\s,.\-:]+$/g, ''); }


/******************************************************************
 * Danh sách tỉnh / huyện / xã: nạp từ file geo.json đi kèm trang
 ******************************************************************/
var GEO = null;
function geo() { return GEO || { provinces: [], districts: {}, communes: {}, newProvinces: [], newCommunes: {} }; }
function getProvinces() { return geo().provinces; }
function getDistricts(pid) { return geo().districts[String(pid)] || []; }
function getCommunes(pid, did) { return geo().communes[String(did)] || []; }
function getNewProvinces() { return geo().newProvinces || []; }
function getNewCommunes(npid) { return (geo().newCommunes || {})[String(npid)] || []; }
function geoReady() { var g = geo(); return g.provinces.length > 0 && Object.keys(g.communes).length > 600; }
async function loadGeo() {
  if (GEO) return;
  var r = await fetch('geo.json', { cache: 'force-cache' });
  GEO = await r.json();
}
var _ALL_DIST = null, _ALL_COMM = null, _ALL_NEWCOMM = null;
function allDistricts() {
  if (_ALL_DIST) return _ALL_DIST;
  _ALL_DIST = [];
  getProvinces().forEach(function (p) { getDistricts(p.id).forEach(function (d) { _ALL_DIST.push({ id: d.id, name: d.name, _p: p }); }); });
  return _ALL_DIST;
}
function allCommunes() {
  if (_ALL_COMM) return _ALL_COMM;
  _ALL_COMM = [];
  getProvinces().forEach(function (p) {
    getDistricts(p.id).forEach(function (d) { getCommunes(p.id, d.id).forEach(function (c) { _ALL_COMM.push({ id: c.id, name: c.name, _p: p, _d: d }); }); });
  });
  return _ALL_COMM;
}
function allNewCommunes() {
  if (_ALL_NEWCOMM) return _ALL_NEWCOMM;
  _ALL_NEWCOMM = [];
  getNewProvinces().forEach(function (p) { getNewCommunes(p.id).forEach(function (c) { _ALL_NEWCOMM.push({ id: c.id, name: c.name, _p: p }); }); });
  return _ALL_NEWCOMM;
}
function plain(x) { return x ? { id: x.id, name: x.name, region_type: x.region_type, new_id: x.new_id } : null; }

/******************************************************************
 * 3_Address.gs: tách địa chỉ khách ghi -> tỉnh / huyện / xã (cũ) hoặc tỉnh / phường-xã (mới)
 ******************************************************************/

var PROV_ALIAS = [
  ['tphcm', 'ho chi minh'], ['tp hcm', 'ho chi minh'], ['hcm', 'ho chi minh'], ['sg', 'ho chi minh'], ['sai gon', 'ho chi minh'],
  ['saigon', 'ho chi minh'], ['hochiminh', 'ho chi minh'], ['thu duc', 'ho chi minh'],
  ['tphn', 'ha noi'], ['tp hn', 'ha noi'], ['hn', 'ha noi'], ['hanoi', 'ha noi'],
  ['tt hue', 'thua thien hue'], ['tthue', 'thua thien hue'], ['tth', 'thua thien hue'], ['hue', 'thua thien hue'],
  ['brvt', 'ba ria vung tau'], ['vung tau', 'ba ria vung tau'], ['ba ria', 'ba ria vung tau'], ['vt', 'ba ria vung tau'],
  ['bd', 'binh duong'], ['binhduong', 'binh duong'], ['thu dau mot', 'binh duong'],
  ['bp', 'binh phuoc'], ['hp', 'hai phong'], ['haiphong', 'hai phong'], ['ct', 'can tho'], ['cantho', 'can tho'],
  ['nha trang', 'khanh hoa'], ['cam ranh', 'khanh hoa'], ['da lat', 'lam dong'], ['dalat', 'lam dong'], ['bao loc', 'lam dong'],
  ['daklak', 'dak lak'], ['dak lac', 'dak lak'], ['daklac', 'dak lak'], ['bmt', 'dak lak'], ['buon ma thuot', 'dak lak'], ['buon me thuot', 'dak lak'],
  ['daknong', 'dak nong'], ['dac nong', 'dak nong'], ['danang', 'da nang'], ['tpdn', 'da nang'],
  ['pleiku', 'gia lai'], ['quy nhon', 'binh dinh'], ['ha long', 'quang ninh'], ['phan thiet', 'binh thuan'], ['bien hoa', 'dong nai'],
  ['dongnai', 'dong nai'], ['longan', 'long an'], ['tiengiang', 'tien giang'], ['kiengiang', 'kien giang'],
  ['phu quoc', 'kien giang'], ['rach gia', 'kien giang'], ['my tho', 'tien giang']
];
var OLD_TO_NEW_PROV = {
  'ha giang': 'tuyen quang', 'yen bai': 'lao cai', 'bac kan': 'thai nguyen', 'vinh phuc': 'phu tho', 'hoa binh': 'phu tho',
  'bac giang': 'bac ninh', 'thai binh': 'hung yen', 'hai duong': 'hai phong', 'ha nam': 'ninh binh', 'nam dinh': 'ninh binh',
  'quang binh': 'quang tri', 'quang nam': 'da nang', 'kon tum': 'quang ngai', 'binh dinh': 'gia lai', 'ninh thuan': 'khanh hoa',
  'dak nong': 'lam dong', 'binh thuan': 'lam dong', 'phu yen': 'dak lak', 'binh duong': 'ho chi minh', 'ba ria vung tau': 'ho chi minh',
  'binh phuoc': 'dong nai', 'long an': 'tay ninh', 'soc trang': 'can tho', 'hau giang': 'can tho', 'ben tre': 'vinh long',
  'tra vinh': 'vinh long', 'tien giang': 'dong thap', 'bac lieu': 'ca mau', 'kien giang': 'an giang', 'thua thien hue': 'hue'
};

function findProvinceAlias(txt, provs) {
  var best = null, bestPos = -1;
  PROV_ALIAS.forEach(function (a) {
    var pos = txt.lastIndexOf(' ' + a[0] + ' ');
    if (pos > bestPos) {
      var p = provs.filter(function (x) { return baseName(x.name) === a[1]; })[0];
      if (p) { best = p; bestPos = pos; }
    }
  });
  return best ? { item: best, pos: bestPos, len: 1, prefixed: false } : null;
}
function uniqueItems(list) {
  var seen = {}, out = [];
  list.forEach(function (m) { var k = String(m.item.id); if (!seen[k]) { seen[k] = 1; out.push(m); } });
  return out;
}

// Địa chỉ kiểu CŨ (có huyện). Trả về {p,d,c,sure,note,cands,candList,wide}
function resolveAddressCore(txt) {
  var r = { p: null, d: null, c: null, sure: true, note: '', cands: '', candList: [], wide: false };
  var provs = getProvinces();
  var pm = findPlace(txt, provs, 'tinh|thanh pho', 'P');
  if (!pm) pm = findProvinceAlias(txt, provs);

  var distCands = [];
  if (pm) {
    r.p = pm.item;
    distCands = matchAll(txt, getDistricts(pm.item.id), 'huyen|quan|thi xa|thanh pho', pm.item, 'D:' + pm.item.id);
    if (!distCands.length) {
      var dm = findInText(txt, getDistricts(pm.item.id), 'D:' + pm.item.id);
      if (dm) distCands.push({ item: dm.item, pos: dm.pos, parent: pm.item, prefixed: false });
    }
  } else {
    distCands = matchAll(txt, allDistricts(), 'huyen|quan|thi xa|thanh pho', null, 'ALLD').map(function (m) {
      return { item: m.item, pos: m.pos, parent: m.item._p, prefixed: m.prefixed };
    });
    var pref = distCands.filter(function (x) { return x.prefixed; });
    if (pref.length) distCands = pref;
  }
  distCands = uniqueItems(distCands);

  var hits = [];
  distCands.forEach(function (dc) {
    var comms = getCommunes(dc.parent.id, dc.item.id);
    var cm = findPlace(txt, comms, 'xa|phuong|thi tran', 'C:' + dc.item.id);
    if (cm && !cm.prefixed && baseName(cm.item.name) === baseName(dc.item.name) && cm.pos >= dc.pos && cm.pos <= dc.pos + 40) cm = null;
    if (cm) hits.push({ p: dc.parent, d: dc.item, c: cm.item, prefixed: cm.prefixed, dpre: dc.prefixed });
  });
  if (hits.length === 1) {
    var h = hits[0]; r.p = h.p; r.d = h.d; r.c = h.c;
    if (!h.prefixed) r.note = 'Khach khong ghi chu xa/phuong - tool chon ' + h.c.name + ' (duy nhat trong ' + h.d.name + ')';
    if (!pm) {
      r.note = [r.note, 'Tool tu bo sung tinh: ' + h.p.name].filter(Boolean).join('; ');
      if (!h.dpre) r.sure = false;
    }
    return r;
  }
  if (hits.length > 1) {
    r.sure = false;
    r.cands = hits.slice(0, 3).map(function (x) { return x.c.name + ', ' + x.d.name + ', ' + x.p.name; }).join(' | ');
    r.candList = hits;
    return r;
  }
  // chưa có huyện nào khớp xã -> tìm xã trên cả tỉnh (nếu biết tỉnh) hoặc cả nước
  var commHits = [];
  if (pm) {
    getDistricts(pm.item.id).forEach(function (d) {
      matchAll(txt, getCommunes(pm.item.id, d.id), 'xa|phuong|thi tran', null, 'C:' + d.id).forEach(function (m) {
        commHits.push({ p: pm.item, d: d, c: m.item, prefixed: m.prefixed });
      });
    });
  } else {
    matchAll(txt, allCommunes(), 'xa|phuong|thi tran', null, 'ALLC').forEach(function (m) {
      commHits.push({ p: m.item._p, d: m.item._d, c: m.item, prefixed: m.prefixed });
    });
  }
  // 'Thanh Xuân, Hà Nội' = Quận Thanh Xuân, không phải Xã Thanh Xuân (Sóc Sơn): bỏ xã trùng tên với huyện đã thấy
  if (distCands.length) {
    var dNames = distCands.map(function (x) { return baseName(x.item.name); });
    commHits = commHits.filter(function (x) { return x.prefixed || dNames.indexOf(baseName(x.c.name)) < 0; });
  }
  var prefC = commHits.filter(function (x) { return x.prefixed; });
  if (prefC.length) commHits = prefC;
  if (commHits.length === 1) {
    var h2 = commHits[0]; r.p = h2.p; r.d = h2.d; r.c = h2.c; r.wide = true;
    r.note = 'Tool tu bo sung: ' + h2.d.name + (pm ? '' : ', ' + h2.p.name);
    if (!h2.prefixed) {
      r.note += ' (khach khong ghi chu xa/phuong)';
      if (!pm) { r.sure = false; r.note = 'Chua chac: ' + r.note; }
    }
    return r;
  }
  r.sure = false;
  if (commHits.length > 1) {
    r.cands = commHits.slice(0, 5).map(function (x) { return x.c.name + ', ' + x.d.name + ', ' + x.p.name; }).join(' | ');
    r.candList = commHits;
  } else if (distCands.length === 1) {
    r.p = distCands[0].parent; r.d = distCands[0].item;
    r.note = 'Thieu xa/phuong - biet la ' + r.d.name + ', ' + r.p.name;
  }
  return r;
}

// ---- Địa chỉ MỚI (34 tỉnh, không có huyện) ----
function newProvFromOld(oldProv) {
  var nps = getNewProvinces();
  if (oldProv.new_id) { var p = nps.filter(function (x) { return String(x.id) === String(oldProv.new_id); })[0]; if (p) return p; }
  var b = baseName(oldProv.name);
  if (OLD_TO_NEW_PROV[b]) b = OLD_TO_NEW_PROV[b];
  return nps.filter(function (x) { return baseName(x.name) === b; })[0] || null;
}
function findNewProvince(txt) {
  var nps = getNewProvinces();
  if (!nps.length) return null;
  var m = findPlace(txt, nps, 'tinh|thanh pho', 'NP');
  var old = findPlace(txt, getProvinces(), 'tinh|thanh pho', 'P') || findProvinceAlias(txt, getProvinces());
  var cand = [];
  if (m) cand.push({ p: m.item, pos: m.pos });
  if (old) { var np = newProvFromOld(old.item); if (np) cand.push({ p: np, pos: old.pos }); }
  if (!cand.length) return null;
  cand.sort(function (a, b) { return b.pos - a.pos; });
  return cand[0].p;
}
function resolveNew(txt) {
  var nps = getNewProvinces();
  if (!nps.length) return null;
  var np = findNewProvince(txt);
  if (np) {
    var hits = matchAll(txt, getNewCommunes(np.id), 'xa|phuong|dac khu|thi tran', null, 'NC:' + np.id);
    if (hits.length) {
      hits.sort(function (a, b) { return b.pos - a.pos; });
      return { p: np, c: hits[0].item, prefixed: !!hits[0].prefixed };
    }
    return null;
  }
  var all = matchAll(txt, allNewCommunes(), 'xa|phuong|dac khu', null, 'ALLNC').filter(function (m) { return m.prefixed; });
  var uniq = uniqueItems(all);
  if (uniq.length === 1) return { p: uniq[0].item._p, c: uniq[0].item, prefixed: true };
  return null;
}

// ---- Bản đồ OpenStreetMap: tìm phường/xã từ tên đường, thôn, ấp ----
var OSM_CACHE = {}, OSM_LAST = 0, OSM_BUDGET = 25;   // tối đa 25 lần tra bản đồ / lần chạy
// Bản đồ chỉ cho tra 1 lần/giây: các trang quét cùng lúc phải xếp hàng
var OSM_QUEUE = Promise.resolve();
function osmSearch(q) {
  var job = OSM_QUEUE.then(function () { return osmSearchNow(q); });
  OSM_QUEUE = job.catch(function () {});
  return job;
}
async function osmSearchNow(q) {
  if (OSM_CACHE[q]) return OSM_CACHE[q];
  if (OSM_BUDGET <= 0) return [];
  OSM_BUDGET--;
  var wait = 1100 - (Date.now() - OSM_LAST);
  if (wait > 0) await sleepMs(wait);
  OSM_LAST = Date.now();
  var res = [];
  try {
    var url = 'https://nominatim.openstreetmap.org/search?format=jsonv2&addressdetails=1&limit=5&countrycodes=vn&accept-language=vi&q=' + encodeURIComponent(q);
    res = (await httpJson(url)) || [];
    if (!Array.isArray(res)) res = [];
  } catch (e) { res = []; }
  OSM_CACHE[q] = res;
  return res;
}
function expandStreetAbbr(t) {
  t = ' ' + t + ' ';
  t = t.replace(/\s(đ|d)\.\s?/gi, ' đường ');
  t = t.replace(/\sng\.?\s(?=v[aă]n|th|h|đ|t|c|k|q|tr|b)/gi, ' Nguyễn ');
  t = t.replace(/\str\.\s/gi, ' Trần ').replace(/\sh\.\s/gi, ' huyện ').replace(/\sx\.\s/gi, ' xã ');
  t = t.replace(/\sp\.\s/gi, ' phường ').replace(/\sq\.\s/gi, ' quận ').replace(/\stt\.?\s/gi, ' thị trấn ');
  t = t.replace(/\skp\.?\s/gi, ' khu phố ').replace(/\stdp\.?\s/gi, ' tổ dân phố ');
  return t.trim();
}
function streetQuery(addr) {
  if (!addr) return '';
  var t = expandStreetAbbr(String(addr).replace(/[\uD800-\uDFFF]/g, ' '));
  var stop = /^(phường|phuong|xã|xa|quận|quan|huyện|huyen|tỉnh|tinh|thành|thanh|tp|thị|thi|tx|tt|q|p|h|x)$/i;
  var m = t.match(W('(đường|duong|phố|pho|đại lộ|dai lo|quốc lộ|ql|tỉnh lộ|tl)', 'i'));
  if (m) {
    var rest = t.slice(m.index + m[0].length).replace(/^\s+/, '').split(/[,;.\n]/)[0];
    var keep = [];
    rest.split(/\s+/).filter(Boolean).some(function (x) { if (stop.test(x)) return true; keep.push(x); return keep.length >= 5; });
    if (/^(quốc lộ|ql|tỉnh lộ|tl)$/i.test(m[0])) return (m[0] + ' ' + keep.join(' ')).trim();
    if (keep.length) return keep.join(' ');
  }
  m = t.match(W('(thôn|thon|xóm|xom|ấp|ap|tổ dân phố|khu phố|khu|bản|ban|làng|lang|khóm|khom)', 'i'));
  if (m) {
    var rest2 = t.slice(m.index + m[0].length).replace(/^\s+/, '').split(/[,;.\n]/)[0];
    var keep2 = [];
    rest2.split(/\s+/).filter(Boolean).some(function (x) { if (stop.test(x)) return true; keep2.push(x); return keep2.length >= 4; });
    if (keep2.length) return m[0] + ' ' + keep2.join(' ');
  }
  var segs = t.split(/[,;.]/).map(function (s) {
    return s.split(/\s+/).filter(function (w) { return w && !/\d/.test(w) && !/^(số|so|sn|nhà|nha|ngõ|ngo|ngách|hẻm|hem|kiệt|kiet|lô|lo)$/i.test(w); }).join(' ').trim();
  }).filter(function (s) { return s.length >= 3; });
  return segs.length ? segs[0] : '';
}
function osmPickNew(results, npHint) {
  var nps = getNewProvinces();
  if (!nps.length) return null;
  var votes = {};
  (results || []).forEach(function (x) {
    var a = x.address; if (!a) return;
    var p = npHint;
    if (!p) [a.state, a.city, a.province].some(function (f) { if (f) p = findByName(f, nps); return !!p; });
    if (!p) return;
    var cl = getNewCommunes(p.id), c = null;
    [a.suburb, a.quarter, a.village, a.town, a.city_district, a.hamlet].some(function (f) { if (f) c = findByName(f, cl); return !!c; });
    if (c) { var k = String(c.id); votes[k] = votes[k] || { p: p, c: c, n: 0 }; votes[k].n++; }
  });
  var vs = Object.keys(votes).map(function (k) { return votes[k]; }).sort(function (a, b) { return b.n - a.n; });
  return vs[0] || null;
}
function osmPick(results, pHint, dHint) {
  var provs = getProvinces(), votes = {};
  (results || []).forEach(function (x) {
    var a = x.address; if (!a) return;
    var p = pHint;
    if (!p) [a.state, a.city, a.province].some(function (f) { if (f) p = findByName(f, provs); return !!p; });
    if (!p) return;
    var d = dHint;
    if (!d) { var dl = getDistricts(p.id); [a.city_district, a.county, a.city, a.town, a.district, a.municipality].some(function (f) { if (f) d = findByName(f, dl); return !!d; }); }
    if (!d) return;
    var cl = getCommunes(p.id, d.id), c = null;
    [a.suburb, a.quarter, a.village, a.town, a.hamlet, a.neighbourhood, a.city_district].some(function (f) { if (f) c = findByName(f, cl); return !!c; });
    if (c) { var k = String(c.id); votes[k] = votes[k] || { p: p, d: d, c: c, n: 0 }; votes[k].n++; }
  });
  var vs = Object.keys(votes).map(function (k) { return votes[k]; }).sort(function (a, b) { return b.n - a.n; });
  return vs[0] || null;
}

// Giải 1 địa chỉ đầy đủ: cũ -> mới -> bản đồ -> chọn nơi hợp lý nhất
// Tên xã viết sai cách/dấu (vd 'da mrong' = Xã Đạ M'Rông): so tên bỏ hết khoảng trắng trong huyện đã biết
function fuzzyCommune(txt, p, d) {
  var sq = txt.replace(/\s+/g, ''), dsq = baseName(d.name).replace(/\s+/g, ''), hits = [];
  getCommunes(p.id, d.id).forEach(function (c) {
    var b = baseName(c.name).replace(/\s+/g, '');
    if (b.length < 5) return;
    var cnt = sq.split(b).length - 1;
    if (cnt >= (b === dsq ? 2 : 1)) hits.push(c);
  });
  return hits.length === 1 ? hits[0] : null;
}
async function resolveAddress(txt, addr) {
  var r = resolveAddressCore(txt);
  // Ghi tỉnh MỚI (sau sáp nhập) với xã/huyện CŨ, vd 'Gành Dầu, Phú Quốc, An Giang' (cũ là Kiên Giang) -> thử các tỉnh cũ cùng gộp
  if (!r.c && !r.d && r.p && r.p.new_id) {
    var pb = baseName(r.p.name);
    var sis = getProvinces().filter(function (x) { return x.new_id === r.p.new_id && String(x.id) !== String(r.p.id); });
    for (var si = 0; si < sis.length; si++) {
      var txt2 = (' ' + txt + ' ').replace(' ' + pb + ' ', ' ' + baseName(sis[si].name) + ' ');
      var r2 = resolveAddressCore(txt2);
      if (r2.c && String(r2.p.id) === String(sis[si].id)) {
        r2.note = ['Khach ghi tinh moi ' + r.p.name + ' - tool tim theo tinh cu ' + sis[si].name, r2.note].filter(Boolean).join('; ');
        return r2;
      }
    }
  }
  if (r.c && r.wide) {
    var nr0 = null; try { nr0 = resolveNew(txt); } catch (e) {}
    if (nr0 && nr0.c && nr0.prefixed) { r.p = nr0.p; r.d = null; r.c = nr0.c; r.isNew = true; r.sure = true; r.note = 'Dia chi kieu MOI: ' + nr0.c.name + ', ' + nr0.p.name; }
    return r;
  }
  if (r.c) return r;
  var nr = null, nrWeak = null; try { nr = resolveNew(txt); } catch (e) {}
  if (nr && nr.c) {
    // tên phường mới không kèm chữ 'phường/xã' mà trùng tên quận/huyện cũ đã thấy -> tra bản đồ theo tên đường trước
    if (!nr.prefixed && r.d) nrWeak = nr;
    else {
      r.p = nr.p; r.d = null; r.c = nr.c; r.isNew = true; r.sure = true;
      r.note = 'Dia chi kieu MOI: ' + nr.c.name + ', ' + nr.p.name + (nr.prefixed ? '' : ' (khach khong ghi chu xa/phuong)');
      return r;
    }
  }
  if (r.d && !r.c) {
    var fc = fuzzyCommune(txt, r.p, r.d);
    if (fc) { r.c = fc; r.sure = true; r.note = 'Tool doan ten xa gan dung: ' + fc.name; return r; }
  }
  var street = streetQuery(addr), sn = ' ' + expandAbbr(norm(street)) + ' ';
  var isAlias = PROV_ALIAS.some(function (a) { return a[0] === norm(street); });
  if (norm(street).length < 4 || /^ (ho chi minh|ha noi|quan \d+|phuong \d+|tp|thanh pho) $/.test(sn) || isAlias) street = '';

  // 1) Nhiều nơi trùng tên -> chọn nơi hợp lý nhất
  if (r.candList.length > 1) {
    var south = / (ap|khom) /.test(txt), north = / (thon|xom) /.test(txt);
    var osmProv = {};
    var q = String(addr).replace(/[\uD800-\uDFFF]/g, ' ').split(/\s+/).filter(function (w) { return !/\d/.test(w); }).join(' ');
    var qs = [q + ', Việt Nam'];
    var re = new RegExp('(?<![\\p{L}])(xã|phường|thị trấn)\\s+(\\S+\\s+\\S+)', 'giu'), mm;
    while ((mm = re.exec(addr)) && qs.length < 3) qs.push(mm[0] + ', Việt Nam');
    for (var qi = 0; qi < qs.length; qi++) { (await osmSearch(qs[qi])).forEach(function (x) { if (x.address) [x.address.state, x.address.city].forEach(function (f) { if (f) osmProv[baseName(f)] = 1; }); }); }
    var best = null, bestScore = -1;
    for (var i = 0; i < r.candList.length; i++) {
      var h = r.candList[i];
      var score = 0;
      if (street && (await osmSearch(street + ', ' + h.c.name + ', ' + h.p.name)).length) score += 3;
      if (osmProv[baseName(h.p.name)]) score += 4;
      var rg = h.p.region_type || '';
      if (south && rg === 'south') score += 2;
      if (north && rg && rg !== 'south') score += 2;
      score -= i * 0.01;
      if (score > bestScore) { best = h; bestScore = score; }
    }
    if (best) {
      r.p = best.p; r.d = best.d; r.c = best.c; r.sure = true;
      r.note = 'Co nhieu noi trung ten (' + r.cands + ') - tool chon hop ly nhat: ' + best.c.name + ', ' + best.d.name + ', ' + best.p.name;
      return r;
    }
  }
  // 2a) Tra tên đường trên bản đồ -> phường/xã theo tên MỚI
  if (street) {
    var np = findNewProvince(txt);
    if (np) {
      var pick = osmPickNew(await osmSearch(street + ', ' + np.name + ', Việt Nam'), np);
      if (pick) { r.p = pick.p; r.d = null; r.c = pick.c; r.isNew = true; r.sure = true; r.note = "Tool tra ban do theo '" + street + "' -> " + pick.c.name + ', ' + pick.p.name + ' (dia chi moi)'; return r; }
    }
  }
  // 2) Biết huyện, thiếu xã -> tra bản đồ
  if (r.d && street) {
    var res = await osmSearch(street + ', ' + r.d.name + ', ' + r.p.name + ', Việt Nam');
    if (!res.length) res = await osmSearch(street + ', ' + r.p.name + ', Việt Nam');
    var pk = osmPick(res, r.p, r.d);
    if (pk) { r.c = pk.c; r.sure = true; r.note = "Tool tra ban do theo '" + street + "' -> " + pk.c.name; return r; }
  }
  // 3) Chỉ có tên đường/thôn -> tra cả câu trên bản đồ
  if (!r.d && street) {
    var q3 = String(addr).replace(/[\uD800-\uDFFF]/g, ' ').split(/\s+/).filter(function (w) { return !/\d/.test(w); }).join(' ');
    var pk3 = osmPick(await osmSearch(q3 + ', Việt Nam'), r.p, null);
    if (pk3) { r.p = pk3.p; r.d = pk3.d; r.c = pk3.c; r.sure = true; r.note = 'Tool tra ban do -> ' + pk3.c.name + ', ' + pk3.d.name + ', ' + pk3.p.name; return r; }
  }
  // 4) Huyện có thị trấn cùng tên -> chọn thị trấn (trung tâm huyện)
  if (r.d && !r.c) {
    var tt = getCommunes(r.p.id, r.d.id).filter(function (c) { return norm(c.name).indexOf('thi tran ') === 0 && baseName(c.name) === baseName(r.d.name); })[0];
    if (tt) { r.c = tt; r.sure = true; r.note = 'Khach khong ghi xa/phuong - tool chon trung tam huyen: ' + tt.name; return r; }
  }
  if (!r.c && nrWeak) {
    r.p = nrWeak.p; r.d = null; r.c = nrWeak.c; r.isNew = true; r.sure = true;
    r.note = 'Dia chi kieu MOI: ' + nrWeak.c.name + ', ' + nrWeak.p.name + ' (khach khong ghi chu xa/phuong, ban do khong tra duoc)';
  }
  return r;
}

// ---- Địa chỉ chi tiết (số nhà, đường, thôn...) ----
function cutDetail(addr, places) {
  addr = String(addr || '');
  var toks = [], re = /[^\s,.\-;:()/]+/g, m;
  while ((m = re.exec(addr))) toks.push({ v: m[0], i: m.index, n: norm(m[0]) });
  var cut = addr.length;
  var prefixWords = ['xa', 'phuong', 'thi', 'tran', 'huyen', 'quan', 'tinh', 'thanh', 'pho', 'tp', 'tt', 'tx', 'p', 'q', 'h', 'x'];
  places.filter(Boolean).forEach(function (pl) {
    var words = baseName(pl.name).split(' ').filter(Boolean);
    if (!words.length) return;
    var found = [];
    for (var i = 0; i + words.length <= toks.length; i++) {
      var ok = true;
      for (var k = 0; k < words.length; k++) if (toks[i + k].n !== words[k]) { ok = false; break; }
      if (ok) {
        var j = i;
        while (j > 0 && prefixWords.indexOf(toks[j - 1].n) >= 0) j--;
        found.push({ start: toks[j].i, pre: j < i });
      }
    }
    if (!found.length) return;
    var pick = found.filter(function (f) { return f.pre; })[0] || found[found.length - 1];
    if (pick.start < cut) cut = pick.start;
  });
  return trimPunct(addr.slice(0, cut));
}
function cleanDetail(d) {
  if (!d) return '';
  d = String(d).replace(/[\uD800-\uDFFF]/g, '');
  var re = W('(tại|tai|về|ve|đến|den|gửi tới|gui toi)\\s+', 'gi'), m, last = null;
  while ((m = re.exec(d))) last = m;
  if (last) d = d.slice(last.index + last[0].length);
  d = trimPunct(d.replace(/\s+/g, ' '));
  var addrKw = W('(số nhà|sn|số|so|thôn|thon|xóm|xom|ấp|ap|tổ|to|khu|kp|ngõ|ngo|ngách|hẻm|hem|kiệt|đường|duong|phố|lô|chung cư|cc|tòa|toa|block|chợ|cho|bản|ban|đội|doi|km)', 'i');
  var mm = d.match(/^([^,.;]+)[,.;]\s*(.+)$/);
  if (mm) {
    var first = mm[1], words = first.trim().split(/\s+/);
    if (!/\d/.test(first) && !addrKw.test(first) && words.length >= 2 && words.length <= 4) d = mm[2].trim();
  }
  var k = d.match(addrKw);
  if (k && k.index > 0) {
    var pre = d.slice(0, k.index);
    if (!/\d/.test(pre) && pre.trim().split(/\s+/).length <= 4) d = d.slice(k.index);
  }
  d = trimPunct(d);
  // còn lại vài chữ nói chuyện ('Tu là', 'cho anh') không phải địa chỉ -> bỏ, tool điền tên xã/phường
  if (!/\d/.test(d) && !addrKw.test(d) && d.split(/\s+/).length <= 3) return '';
  return d;
}
// Khách ghi đủ xã/huyện/tỉnh nhưng không có số nhà, đường... -> địa chỉ chi tiết = tên xã/phường
function fillDetail(res) {
  if (!res.commune) return;
  var n = ' ' + expandAbbr(norm(res.dia_chi || '')) + ' ';
  [res.commune, res.district, res.province].filter(Boolean).forEach(function (pl) {
    var b = baseName(pl.name);
    if (b) n = n.split(' ' + b + ' ').join(' ');
  });
  var re = new RegExp(' (' + PREFIXES + '|tp|tt|tx|q|p|h|x|viet nam|vn)(?= )', 'g');
  n = n.replace(re, ' ').replace(re, ' ');
  if (n.replace(/\s+/g, '').length < 2) res.dia_chi = res.commune.name;
}
function fullAddressText(res) {
  if (!res.commune) return '';
  return [res.dia_chi, res.commune.name, res.district ? res.district.name : null, res.province.name].filter(Boolean).join(', ');
}

/******************************************************************
 * Đơn hàng: đọc tin nhắn, hỏi AI, tạo đề xuất, lưu lên Pancake
 ******************************************************************/
var POS_BASE = 'https://pos.pages.fm/api/v1';
var PAGE_BASE = 'https://pages.fm/api/public_api/v1';

// Danh sách trang KHÔNG nằm trong code: bạn tự nạp (file config.json hoặc dán tay) ở tab Cài đặt,
// lưu trong trình duyệt của từng máy cùng với chìa khóa.
var CFG_KEY = 'nhapdon_cfg_v2';
function loadCfg() { try { return JSON.parse(localStorage.getItem(CFG_KEY) || '{}'); } catch (e) { return {}; } }
function saveCfg(c) { localStorage.setItem(CFG_KEY, JSON.stringify(c)); }
function realKey(v) { v = String(v || '').trim(); return (v && !/^DAN_/.test(v)) ? v : ''; }
function getShops() {
  return (loadCfg().shops || []).filter(function (s) { return s && s.shop_id; }).map(function (s) {
    var keys = Object.keys(s.products || {});
    var tree = s.tree != null ? s.tree : keys.some(function (k) { return parseInt(k, 10) > 4; });
    return {
      name: s.name || ('Shop ' + s.shop_id), shop_id: String(s.shop_id), page_id: String(s.page_id || ''),
      pos: realKey(s.pos), page: realKey(s.page), products: s.products || {},
      tree: !!tree, unit: s.unit || (tree ? 'cây' : 'hũ'), kind: s.kind || null, kindTxt: s.kindTxt || s.name || 'san pham cua shop'
    };
  });
}
function findShop(shopId) { return getShops().filter(function (s) { return s.shop_id === String(shopId); })[0]; }
function comboText(shop) { return 'combo ' + Object.keys(shop.products).join(', ') + ' ' + (shop.tree ? 'cay' : 'hu'); }
function shopKeys(shop) { return { pos: shop.pos, page: shop.page }; }
function deepseekKey() { return realKey(loadCfg().deepseek); }
function shopEnabled(shop) { return !!(shop.pos && shop.page && shop.page_id && Object.keys(shop.products).length); }
// Thêm/sửa 1 trang trong cài đặt (chỉ ghi những ô có giá trị)
function upsertShop(fields) {
  var c = loadCfg(); c.shops = c.shops || [];
  var id = String(fields.shop_id || '').trim(); if (!id) return null;
  var s = c.shops.filter(function (x) { return String(x.shop_id) === id; })[0];
  if (!s) { s = { shop_id: id }; c.shops.push(s); }
  ['name', 'page_id', 'pos', 'page', 'products', 'unit', 'tree', 'kind', 'kindTxt'].forEach(function (k) {
    var v = fields[k]; if (v === undefined || v === null || v === '') return;
    s[k] = typeof v === 'string' ? v.trim() : v;
  });
  saveCfg(c); return s;
}
function removeShop(id) { var c = loadCfg(); c.shops = (c.shops || []).filter(function (x) { return String(x.shop_id) !== String(id); }); saveCfg(c); }
// Nạp từ file config.json của tool trên máy tính: tên trang, mã shop, mã trang, sản phẩm, chìa khóa
function importConfigJson(obj) {
  var c = loadCfg(), n = 0;
  if (realKey(obj.deepseek_api_key)) { c.deepseek = obj.deepseek_api_key.trim(); n++; saveCfg(c); }
  (obj.shops || []).forEach(function (s) {
    if (!s.shop_id) return;
    upsertShop({ shop_id: String(s.shop_id), name: s.name, page_id: s.page_id, pos: realKey(s.pos_api_key), page: realKey(s.page_access_token), products: s.products });
    n++;
  });
  return n;
}
// Đọc danh sách sản phẩm của shop trên Pancake -> combo theo số lượng, đơn vị, loại hàng
function parseQtyUnit(name) {
  var n = ' ' + norm(name) + ' ', m;
  if ((m = n.match(/ (\d{1,2}) ?(hu|cay|lo|hop|goc|chai|goi|bich|tui) /))) return { q: parseInt(m[1], 10), unit: m[2] };
  if ((m = n.match(/ combo (\d{1,2}) /))) return { q: parseInt(m[1], 10), unit: null };
  return null;
}
async function fetchShopProducts(shopId, posKey) {
  var all = [];
  for (var pg = 1; pg <= 20; pg++) {
    var j = await httpJson(POS_BASE + '/shops/' + shopId + '/products/variations?api_key=' + encodeURIComponent(posKey) + '&page_size=100&page=' + pg + '&page_number=' + pg);
    var d = j.data || [];
    all = all.concat(d);
    if (d.length < 100 || (j.total_pages && pg >= j.total_pages)) break;
  }
  var products = {}, units = {}, names = [], skipped = [];
  all.forEach(function (v) {
    var name = (v.product && v.product.name) || v.name || '';
    var full = name + ' ' + ((v.fields || []).map(function (f) { return f.value; }).join(' '));
    var pq = parseQtyUnit(full);
    if (!pq || !v.id || !v.product_id) { skipped.push(name); return; }
    if (products[pq.q]) { skipped.push(name + ' (trùng số lượng ' + pq.q + ')'); return; }
    products[pq.q] = { variation_id: String(v.id), product_id: String(v.product_id) };
    if (pq.unit) units[pq.unit] = (units[pq.unit] || 0) + 1;
    names.push(name);
  });
  var unit = Object.keys(units).sort(function (a, b) { return units[b] - units[a]; })[0] || 'hu';
  var tree = unit === 'cay' || unit === 'goc';
  var core = names.map(function (x) { return norm(x).replace(/\b(combo|\d+|hu|cay|lo|hop|goc|chai|goi|bich|tui)\b/g, ' ').replace(/\s+/g, ' ').trim(); })
    .sort(function (a, b) { return a.length - b.length; })[0] || '';
  var list = tree ? TREE_KINDS : MAM_KINDS, kind = null;
  for (var i = 0; i < list.length; i++) { if ((' ' + core + ' ').indexOf(' ' + list[i] + ' ') >= 0) { kind = list[i]; break; } }
  return { products: products, unit: tree ? 'cây' : ({ hu: 'hũ', lo: 'lọ', hop: 'hộp', chai: 'chai', goi: 'gói', bich: 'bịch', tui: 'túi' }[unit] || unit), tree: tree, kind: kind, kindTxt: core || null, count: Object.keys(products).length, skipped: skipped };
}
async function refreshShop(shopId) {
  var s = findShop(shopId);
  if (!s || !s.pos) throw new Error('Chưa có API key POS');
  var r = await fetchShopProducts(s.shop_id, s.pos);
  if (!r.count) throw new Error('Không đọc được combo nào từ tên sản phẩm' + (r.skipped.length ? ' (' + r.skipped.slice(0, 3).join('; ') + ')' : ''));
  upsertShop({ shop_id: s.shop_id, products: r.products, unit: r.unit, tree: r.tree, kind: r.kind, kindTxt: r.kindTxt });
  return r;
}

// ---------------- gọi mạng ----------------
function sleepMs(ms) { return new Promise(function (r) { setTimeout(r, ms); }); }
async function httpJson(url, opts) {
  var r = await fetch(url, opts || {});
  var txt = await r.text();
  if (!r.ok) throw new Error('HTTP ' + r.status + ': ' + txt.slice(0, 160));
  return JSON.parse(txt);
}
// Chạy nhiều việc cùng lúc (tối đa `limit` việc)
async function pool(items, limit, fn) {
  var out = new Array(items.length), idx = 0;
  async function worker() { while (idx < items.length) { var i = idx++; try { out[i] = await fn(items[i], i); } catch (e) { out[i] = { __err: e }; } } }
  var ws = []; for (var k = 0; k < Math.min(limit, items.length); k++) ws.push(worker());
  await Promise.all(ws);
  return out;
}
function orderUrl(shop, id) { return POS_BASE + '/shops/' + shop.shop_id + '/orders/' + id + '?api_key=' + encodeURIComponent(shopKeys(shop).pos); }

// ---------------- đọc tin nhắn ----------------
function parseTime(t) {
  if (!t) return null;
  var s = String(t);
  if (!/[zZ]|[+\-]\d\d:?\d\d$/.test(s)) s += 'Z';
  var d = new Date(s);
  return isNaN(d.getTime()) ? null : d;
}
function msgText(m) {
  var t = m.original_message || m.message || '';
  return String(t).replace(/<br\s*\/?>/gi, '\n').replace(/<[^>]+>/g, ' ').replace(/\r/g, '')
    .replace(/[ \t\f\v\u00A0]+/g, ' ').replace(/ ?\n ?/g, '\n').replace(/\n{2,}/g, '\n').trim();
}
// Lấy tin khách + tin shop chốt/xác nhận đơn (bỏ tin bảng giá)
function digestMessages(shop, msgs, orderTime) {
  msgs = (msgs || []).slice().sort(function (a, b) { return String(a.inserted_at).localeCompare(String(b.inserted_at)); });
  var ot = parseTime(orderTime) || new Date();
  var cutoff = new Date(ot.getTime() - 48 * 3600 * 1000);
  var recent = msgs.filter(function (m) { var d = parseTime(m.inserted_at); return d && d >= cutoff; });
  if (!recent.length) recent = msgs.slice(-20);
  var isShop = function (m) { return m.from && String(m.from.id) === String(shop.page_id); };
  var all = [];
  recent.forEach(function (m) {
    var t = msgText(m);
    if (!t) return;
    if (!isShop(m)) { all.push(t); return; }
    var n = ' ' + norm(t) + ' ';
    var priceList = (n.match(/\d\s*(hu|cay|c|goc)(?![a-z])/g) || []).length >= 2;
    if (!priceList && / (chot|len don|xac nhan|da len|em len|gui ve|ship ve|giao ve|gui cho|gui anh|gui chi|ship anh|ship chi|don cua|dia chi cua|thong tin nhan|nguoi nhan|tong (tien|cong)|cod|dong goi|em gui) /.test(n)) all.push('[SHOP] ' + t);
  });
  var transcript = recent.slice(-40).map(function (m) {
    var t = msgText(m).replace(/\n/g, ' / '); if (!t) return null;
    if (t.length > 700) t = t.slice(0, 700);
    return (isShop(m) ? 'S' : 'K') + ': ' + t;
  }).filter(Boolean).join('\n');
  return { allMsgs: all, transcript: transcript };
}

// ---------------- đoán số lượng / địa chỉ / loại hàng từ tin nhắn ----------------
var NUM_WORDS = { mot: 1, hai: 2, ba: 3, bon: 4, tu: 4, nam: 5, sau: 6, bay: 7, tam: 8, chin: 9, muoi: 10 };
function lastMatch(re, s) { var m, last = null; re.lastIndex = 0; while ((m = re.exec(s))) last = m; return last; }
function guessQuantity(msgs) {
  var qty = null;
  msgs.forEach(function (m) {
    m = String(m).replace(/^\[SHOP\] /, '');
    var n = ' ' + norm(m) + ' ';
    n = n.replace(/(\+?84|0)\d{8,10}/g, ' ');
    var found = null, x;
    if ((x = lastMatch(/(?<!\d)(\d{1,2})\s*(hu|hux|hui|hup|hop|lo|cay|c|goc|cai)(?![a-z0-9])/g, n))) found = parseInt(x[1], 10);
    if ((x = lastMatch(/(?<![a-z0-9])(mot|hai|ba|bon|nam|sau|bay|tam|chin|muoi)\s*(hu|hop|lo|cay|goc)(?![a-z0-9])/g, n))) found = NUM_WORDS[x[1]];
    if ((x = lastMatch(/(?<![a-z0-9])combo\s*(\d{1,2})(?!\d)/g, n))) found = parseInt(x[1], 10);
    if ((x = lastMatch(/(?<!\d)(\d)\s*thoi(?![a-z0-9])/g, n))) found = parseInt(x[1], 10);
    if (found) qty = found;
  });
  return qty;
}
var ADDR_WORDS = ['xa', 'phuong', 'huyen', 'quan', 'tinh', 'thanh pho', 'thi tran', 'ap', 'thon', 'so nha', 'sn', 'to dan pho', 'duong', 'ngo', 'hem', 'kiet', 'kp', 'khu pho', 'xom', 'tdp', 'kcn', 'chung cu', 'khom'];
function addrScore(s) {
  var n = ' ' + expandAbbr(norm(s)) + ' ', sc = 0;
  ADDR_WORDS.forEach(function (w) { if (n.indexOf(' ' + w + ' ') >= 0) sc++; });
  var t = ' ' + textOf(s) + ' ';
  if (findPlace(t, getProvinces(), 'tinh|thanh pho', 'P') || findProvinceAlias(t, getProvinces())) sc++;
  return sc;
}
// Tin shop CHỐT ĐƠN ("Em xin chốt đơn hàng như sau: - Mắm tôm chua Huế: 99k x 2 hũ ... - Thông tin giao hàng: SĐT.., địa chỉ ...")
// là bản shop đã chốt với khách -> tin cậy nhất cho số lượng và địa chỉ
function isConfirmMsg(m) {
  var n = ' ' + norm(m) + ' ';
  return / (chot don|len don|xac nhan don) /.test(n) && / (thong tin (giao |nhan )?hang|thong tin nguoi nhan|nguoi nhan|dia chi|tong tien|phi ship) /.test(n);
}
var ADDR_HEAD_RE = /^ (thong tin (giao |nhan )?hang|thong tin nguoi nhan|nguoi nhan|dia chi( giao hang| nhan hang| nhan)?|giao (den|toi|ve)) /;
function isProvSeg(sg) { var t = ' ' + textOf(sg) + ' '; return !!(findPlace(t, getProvinces(), 'tinh|thanh pho', 'P') || findProvinceAlias(t, getProvinces())); }
function parseShopConfirm(msgs) {
  var out = { qty: null, addr: null, name: null };
  msgs.forEach(function (m0) {
    if (String(m0).indexOf('[SHOP] ') !== 0) return;
    var m = String(m0).slice(7);
    if (!isConfirmMsg(m)) return;
    var q = null, a = null, nm = null;
    var lines = m.split('\n').map(function (x) { return x.trim(); }).filter(Boolean);
    if (lines.length <= 2) lines = m.split(/\s+-\s+/).map(function (x) { return x.trim(); }).filter(Boolean);
    for (var li = 0; li < lines.length; li++) {
      var l2 = lines[li].replace(/^[\-•*+–\s]+/, '');
      var nl = ' ' + norm(l2) + ' ';
      if (ADDR_HEAD_RE.test(nl)) {
        var v = l2.indexOf(':') >= 0 ? l2.slice(l2.indexOf(':') + 1) : l2;
        // địa chỉ có thể nằm tiếp ở (các) dòng sau -> nối thêm tới dòng 'Cảm ơn' hoặc mục 'Ghi chú:' khác
        var more = [];
        for (var lj = li + 1; lj < lines.length; lj++) {
          if (/ (cam on|chuc|thank) /.test(' ' + norm(lines[lj]) + ' ') || /^[^:\d]{2,25}:/.test(lines[lj].replace(/^[\-•*+–\s]+/, ''))) break;
          more.push(lines[lj].replace(/^[\s\-]+|[\s\-]+$/g, ''));
        }
        if (more.length) v = v + ', ' + more.join(', ');
        v = v.replace(/[()[\]]/g, ', ');
        v = v.replace(W('(s[đd]t|đt|số điện thoại|so dien thoai|điện thoại|dien thoai|zalo)\\s*[:.]?', 'gi'), ' ');
        v = v.replace(/(\+?84|0)[\d.\s]{8,13}\d/g, ' ');
        v = v.replace(W('(địa chỉ|dia chi)\\s*(nhận|nhan|giao)?\\s*(hàng|hang)?\\s*[:.]?', 'gi'), ' , ');
        var keep = [];
        v.split(/\s+-\s+|\s*,\s*/).map(function (x) { return trimPunct(x); }).filter(Boolean).forEach(function (sg) {
          var ns = ' ' + expandAbbr(norm(sg)).trim() + ' ';
          var isAddr = /\d/.test(sg) || addrScore(sg) > 0;
          if (!isAddr && !keep.length && /^ (anh|chi|em|co|chu|bac|ong|ba|a|c|mr|ms) /.test(ns) && ns.trim().split(' ').length <= 5) { nm = sg; return; }
          keep.push(sg);
        });
        // phần ghi thêm sau tên tỉnh (số nhà trong ngoặc) là địa chỉ chi tiết -> đưa lên đầu
        var pi = -1;
        keep.forEach(function (sg, k) { if (isProvSeg(sg)) pi = k; });
        if (pi >= 0 && pi < keep.length - 1) keep = keep.slice(pi + 1).concat(keep.slice(0, pi + 1));
        if (keep.length) a = keep.join(', ');
        continue;
      }
      if (!q && !/ (phi ship|ship|tong|giam gia|thanh toan|coc) /.test(nl)) {
        var mq = nl.match(/ x ?(\d{1,2}) ?(hu|hop|lo|cay|goc|c|combo)? /) || nl.match(/(?<!\d)(\d{1,2}) ?(hu|hop|lo|cay|goc) /) || nl.match(/ combo (\d{1,2}) /);
        if (mq) q = parseInt(mq[1], 10);
      }
    }
    if (q) out.qty = q;
    if (a) { out.addr = a; out.name = nm; }
  });
  return out;
}
function guessAddressText(msgs) {
  var best = null, bestScore = 0;
  msgs.forEach(function (m0) {
    var isShopMsg = String(m0).indexOf('[SHOP] ') === 0;
    var m = String(m0).replace(/^\[SHOP\] /, '');
    if (isShopMsg && isConfirmMsg(m)) return;   // tin chốt đơn đã đọc riêng
    if (isShopMsg && / (xin|cho em|cung cap|gui giup|ghi ro|vui long) /.test(' ' + norm(m) + ' ')) return;   // shop đang HỎI địa chỉ
    var sc = addrScore(m);
    if (isShopMsg && sc < 2) sc = 0;
    if (sc >= bestScore && sc > 0) { best = m; bestScore = sc; }
  });
  if (bestScore < 1) return null;
  var segs = best.split(/[.\n;,]/);
  var chatRe = / (cam on|shop|nhe|nha|da tiep nhan|thong tin|combo|gia \d+|\d+k|mien ship|ship|don hang|tong cong|kiem tra|thanh toan|du kien|chuc|vui ve|cod|san pham) /;
  var isChat = function (sg) {
    if (addrScore(sg) > 0) return false;
    if (W('(đường|duong|sn)', 'i').test(sg)) return false;
    var ns = ' ' + expandAbbr(norm(sg)) + ' ';
    return chatRe.test(ns) || (sg.trim().length > 30 && !/\d/.test(sg));
  };
  var start = 0;
  while (start < segs.length && (!segs[start].trim() || isChat(segs[start]))) start++;
  var keep = [];
  for (var i = start; i < segs.length; i++) {
    var sg = segs[i].trim();
    if (!sg) continue;
    if (isChat(sg) && keep.length) break;
    keep.push(sg);
  }
  if (keep.length) best = keep.join(', ');
  var c = best.replace(/(\+?84|0)[\d.\s]{8,13}/g, ' ');
  c = c.replace(W('(s[đd]t|đt|dt|đc|dc|địa chỉ|dia chi|sdt)\\s*[:.]?', 'gi'), ' ');
  c = c.replace(W('cho\\s+(mình|minh|em|chị|chi|anh|tôi|toi|mk|m|e|c|a)', 'gi'), ' ');
  c = c.replace(W('(lấy|lay|đặt|dat|mua|gửi|gui|ship|giao)(\\s+(về|ve|cho|tới|toi|đến|den))?', 'gi'), ' ');
  c = c.replace(W('(\\d+|một|hai|ba|bốn|năm|tám|mười)\\s*(hũ|hủ|hu|hộp|hop|lọ|lo|combo|cây|cay|gốc|goc)', 'gi'), ' ');
  c = c.replace(W('(nhé shop|shop ơi|shop oi|em ơi|e ơi|nhé|nhe|nha|nhaa|ạ|à|shop|ok|oke|vâng|dạ)', 'gi'), ' ');
  c = c.replace(W('tổ một', 'gi'), 'tổ 1');
  return trimPunct(c.replace(/\s+/g, ' ').replace(/_/g, ' '));
}
var MAM_KINDS = ['ca ro', 'muc', 'ruoc', 'tom chua', 'tom', 'ca com', 'ca linh', 'ca sac', 'ca loc', 'ca thu', 'ca chot', 'ca nuc', 'ca trich', 'ca bo hom', 'nem', 'tep', 'tep chua', 'mam cua', 'oc', 'ca keo', 'ca tra', 'ca da', 'ca me', 'ca bong'];
var TREE_KINDS = ['mit thai', 'mit nghe', 'mit to nu', 'mit da xanh', 'mit changai', 'mit mat', 'mit tiec', 'mit', 'sau rieng', 'bo', 'xoai', 'buoi', 'cam', 'quyt', 'chanh', 'nhan', 'vai', 'chom chom', 'oi', 'mang cau', 'na', 'du du', 'thanh long', 'mac ca', 'ca phe', 'tieu', 'dua', 'khe', 'hong', 'le', 'man', 'dao', 'mang cut', 'vu sua', 'cherry', 'nho', 'sung', 'tao', 'luu', 'chuoi', 'dua luoi', 'sapo', 'hong xiem', 'bon bon', 'dau da'];
function escRe(s) { return s.replace(/[.*+?^${}()|[\]\\]/g, '\\$&'); }
function detectKinds(msgs, shop) {
  var found = {}, many = false, tree = shop && shop.tree;
  msgs.forEach(function (m0) {
    if (String(m0).indexOf('[SHOP] ') === 0) return;
    var n = ' ' + norm(m0) + ' ';
    if (tree) {
      if (/ (moi loai|hai loai|2 loai|3 loai|nhieu loai|them loai|loai khac) /.test(n)) many = true;
      TREE_KINDS.forEach(function (k) {
        var e = escRe(k);
        if (k.length <= 4 && k.indexOf(' ') < 0) {
          if (new RegExp(' (cay|goc|giong) ' + e + '( |$)').test(n)) found[k] = 1;
        } else if (new RegExp(' (cay|goc|giong|cay giong|combo|loai|them|lay|mua|dat)( \\S+){0,2} ' + e + '( |$)').test(n) ||
                   new RegExp(' ' + e + ' (\\d|mot|hai|ba|bon|nam|sau|bay|tam|chin|muoi) ').test(n)) found[k] = 1;
      });
    } else {
      if (/ (moi loai|ca hai loai|ca 2 loai|hai loai|2 loai|3 loai|nhieu loai|mix|tron loai|moi thu) /.test(n)) many = true;
      MAM_KINDS.forEach(function (k) {
        var re1 = new RegExp(' (mam|hu|lo|hop|combo|loai|them)( \\S+){0,2} ' + escRe(k) + '( |$)');
        var re2 = new RegExp(' ' + escRe(k) + ' (\\d|mot|hai|ba|bon) ');
        if (re1.test(n) || re2.test(n)) found[k] = 1;
      });
    }
  });
  if (tree) {
    if (Object.keys(found).some(function (k) { return k.indexOf('mit ') === 0; })) delete found['mit'];
    if (found['dua luoi']) delete found['dua'];
    if (found['hong xiem']) delete found['hong'];
  } else {
    if (found['tom chua']) delete found['tom'];
    if (shop && shop.kind === 'tom chua' && found['tom']) { delete found['tom']; found['tom chua'] = 1; }
    if (found['tep chua']) delete found['tep'];
  }
  return { kinds: Object.keys(found), many: many };
}

// ---------------- AI (DeepSeek) ----------------
function aiPrompt(transcript, shop) {
  return 'Ban la tro ly nhap don cho shop online. Shop nay CHI ban: ' + shop.kindTxt + ' (' + comboText(shop) + '). so_hu duoi day nghia la SO LUONG khach mua (so hu mam, hoac so cay giong). Doc doan hoi thoai giua khach (K) va shop (S) duoi day va tra ve DUY NHAT mot doi tuong JSON, khong giai thich:\n' +
    '{"so_hu": so nguyen hoac null, "ten_nguoi_nhan": chuoi hoac null, "dia_chi_chi_tiet": "so nha, duong, thon/ap/to..." hoac null, "xa": "ten xa/phuong/thi tran" hoac null, "huyen": "ten quan/huyen/thi xa/thanh pho thuoc tinh" hoac null, "tinh": "ten tinh/thanh pho" hoac null, "dia_chi_moi_2025": true neu khach ghi dia chi theo kieu moi khong co cap huyen, "nhieu_loai_mam": true neu khach mua tu 2 loai san pham tro len (vd mam ca ro va mam muc, hoac mit va sau rieng) hoac "moi loai", "loai_khac": true neu khach mua loai/giong KHAC voi san pham shop dang ban (vd shop ban mit Indo ma khach mua mit Thai, xoai...), "chac_chan": true/false, "ly_do": "neu khong chac thi ghi ngan gon ly do"}\n' +
    'Quy tac:\n' +
    '- Neu khach mua nhieu loai thi nhieu_loai_mam=true, so_hu=null (KHONG cong don so luong cac loai). Neu khach mua loai khac voi san pham shop ban thi loai_khac=true, so_hu=null.\n' +
    '- so_hu: doc CA tin cua khach (K) VA tin cua shop (S) (shop chot don, xac nhan lai so luong). Lay so luong ca hai ben thong nhat o lan chot cuoi; neu khach va shop noi khac nhau ma khong ro ben nao dung, de null va chac_chan=false, ly_do="so luong khong ro". Vi du khach noi 1 hu roi doi sang combo 2 hu thi la 2; khach noi lay 5 cay roi doi 8 cay thi la 8. Neu khach chua noi so luong, hoac gui anh/ghi am ma khong ro, de null.\n' +
    "- Dia chi: chi lay dia chi khach gui (hoac shop nhac lai dung y khach). Sua loi chinh ta, viet tat (tp, tt, q., hcm, hn) thanh ten day du, ghi ro chu Xa/Phuong truoc ten xa. Neu khach ghi theo dia gioi MOI (sau 7/2025, khong co huyen, vd 'Phuong Bay Hien, TP HCM') thi giu nguyen ten moi, huyen = null. Neu khach ghi kieu cu co huyen thi giu kieu cu. Khong chac thi de null.\n" +
    '- KHONG duoc doan. Thieu thong tin thi de null va chac_chan=false.\n' +
    '- Neu hoi thoai cho thay don nay da gui di tu truoc (co ma van don cu, khach chi hoi giao hang) thi chac_chan=false, ly_do="co the trung don cu".\n' +
    'Hoi thoai:\n' + transcript;
}
async function askAI(transcript, shop) {
  var r = await askAIOnce(transcript, shop);
  if (r && r.err) { await sleepMs(800); var r2 = await askAIOnce(transcript, shop); if (r2 && !r2.err) return r2; r.err += ' (da thu 2 lan)'; }
  return r;
}
async function askAIOnce(transcript, shop) {
  var key = deepseekKey();
  if (!key) return null;
  var ctl = new AbortController(), tm = setTimeout(function () { ctl.abort(); }, 60000);
  try {
    var j = await httpJson('https://api.deepseek.com/chat/completions', {
      method: 'POST', signal: ctl.signal,
      headers: { 'Content-Type': 'application/json', Authorization: 'Bearer ' + key },
      body: JSON.stringify({ model: loadCfg().model || 'deepseek-flash', max_tokens: 400, stream: false, thinking: { type: 'disabled' }, temperature: 0,
        messages: [{ role: 'user', content: aiPrompt(transcript, shop) }] })
    });
    var txt = j.choices[0].message.content, m = txt.match(/\{[\s\S]*\}/);
    if (!m) throw new Error('AI khong tra ve JSON');
    return { ai: JSON.parse(m[0]) };
  } catch (e) { return { err: e.name === 'AbortError' ? 'het thoi gian cho' : String(e.message || e) }; }
  finally { clearTimeout(tm); }
}

// ---------------- phân tích 1 đơn ----------------
// Địa chỉ đã lưu nhưng bị dính cả mẫu tin chốt đơn (lỗi bản cũ) -> nhập lại
function badAddress(o) {
  var a = o.shipping_address && o.shipping_address.address;
  return !!a && / (chot don|phi ship|tong tien|thong tin (giao |nhan )?hang|mien phi giao|giam gia) /.test(' ' + norm(a) + ' ');
}
function orderNeeds(o) { return (!o.items || !o.items.length) || (!o.shipping_address || !o.shipping_address.commune_id) || badAddress(o); }
function slimOrder(o) {
  return {
    id: o.id, bill_full_name: o.bill_full_name || '', bill_phone_number: o.bill_phone_number || '', note: o.note || '',
    conversation_id: o.conversation_id || '', inserted_at: o.inserted_at || '',
    items: (o.items || []).map(function (x) { return { product_id: x.product_id, variation_id: x.variation_id, quantity: x.quantity }; }),
    shipping_address: o.shipping_address ? {
      full_name: o.shipping_address.full_name, phone_number: o.shipping_address.phone_number, address: o.shipping_address.address,
      province_id: o.shipping_address.province_id, district_id: o.shipping_address.district_id, commune_id: o.shipping_address.commune_id,
      render_type: o.shipping_address.render_type, full_address: o.shipping_address.full_address
    } : null
  };
}
function newRes(o, shop) {
  return {
    so_hu: null, variation_id: null, product_id: null, dia_chi: null, province: null, district: null, commune: null, ten_nhan: null,
    can_san_pham: !o.items || !o.items.length, can_dia_chi: !o.shipping_address || !o.shipping_address.commune_id || badAddress(o),
    van_de: [], is_new: false, multi: false, unit: shop.unit
  };
}
function setAddress(res, ra, detail) {
  res.province = plain(ra.p); res.district = ra.isNew ? null : plain(ra.d); res.commune = plain(ra.c); res.is_new = !!ra.isNew;
  res.dia_chi = detail;
}
async function analyzeOrder(shop, o, pre) {
  var res = newRes(o, shop);
  if (!res.can_san_pham && !res.can_dia_chi) { res.van_de.push('Don da du thong tin'); return res; }
  if (!o.conversation_id) { res.van_de.push('Khong tim thay hoi thoai cua don'); return res; }
  if (!pre) { res.van_de.push('Khong doc duoc tin nhan'); return res; }
  var allMsgs = pre.allMsgs || [], ai = pre.ai;
  if (pre.err) res.van_de.push('AI loi: ' + pre.err + ' -> dung cach doc thuong');

  var dk = detectKinds(allMsgs, shop);
  var other = dk.kinds.filter(function (k) { return k !== shop.kind; });
  var aiMany = ai && ai.nhieu_loai_mam === true, aiOther = ai && ai.loai_khac === true;
  if (dk.many || dk.kinds.length >= 2 || aiMany || aiOther || (shop.kind && other.length >= 1)) {
    res.multi = true;
    var ds = dk.kinds.length ? ' (' + dk.kinds.join(', ') + ')' : '';
    var why = (dk.many || dk.kinds.length >= 2 || aiMany) ? (shop.tree ? 'Khach mua nhieu loai cay' : 'Khach mua nhieu loai mam') : 'Khach mua loai khac voi san pham cua trang';
    res.van_de.push(why + ds + ' - ban tu xu ly don nay');
  }
  // Đơn để bạn tự xử lý (res.multi) vẫn tách sẵn địa chỉ để bạn chỉ cần sửa số lượng; tool không tự lưu đơn này
  var cf = parseShopConfirm(allMsgs);
  if (res.can_san_pham && !res.multi) {
    var g = guessQuantity(allMsgs);
    var q = ai ? ai.so_hu : g;
    // shop đã chốt đơn ghi rõ 'x N hũ' -> lấy số đó (bản chốt cuối giữa shop và khách)
    if (cf.qty) { g = cf.qty; q = cf.qty; }
    if (shop.tree) {
      // Trang cây: số cây phải CHẮC CHẮN, không thì cả đơn để bạn tự nhập
      var unsure = null;
      if (!q) unsure = 'Chua xac dinh chac chan so cay';
      else if (ai && g && parseInt(g, 10) !== parseInt(q, 10)) unsure = 'Tin nhan ghi ' + g + ' cay nhung AI doc la ' + q + ' cay';
      else if (ai && ai.chac_chan === false && /so luong|so cay|cay|combo|so hu/i.test(String(ai.ly_do || ''))) unsure = 'AI chua chac so cay: ' + ai.ly_do;
      else if (!shop.products[q]) unsure = 'Khach lay ' + q + ' cay - khong co combo tuong ung (' + comboText(shop) + ')';
      if (unsure) { res.multi = true; res.van_de.push(unsure + ' - ban tu nhap don nay'); q = null; }
    }
    if (q) {
      var prod = shop.products[q];
      if (prod) { res.so_hu = parseInt(q, 10); res.variation_id = prod.variation_id; res.product_id = prod.product_id; }
      else res.van_de.push('Khach lay ' + q + ' ' + (shop.tree ? 'cay' : 'hu') + ' - khong co san pham tuong ung, can ban tu chon');
    } else if (!res.multi) res.van_de.push('Chua xac dinh duoc so hu');
  }
  if (res.can_dia_chi) {
    var tries = [];
    if (cf.addr) {
      tries.push({ addr: cf.addr, detail: null });
      if (cf.name && !res.ten_nhan) res.ten_nhan = cf.name.replace(/^(anh|chị|chi|em|cô|co|chú|chu|bác|bac|a|c)\s+/i, '').trim();
    }
    if (ai) {
      if (ai.ten_nguoi_nhan) res.ten_nhan = ai.ten_nguoi_nhan;
      if (ai.chac_chan === false && ai.ly_do) res.van_de.push('AI luu y: ' + ai.ly_do);
      var aiAddr = [ai.dia_chi_chi_tiet, ai.xa, ai.huyen, ai.tinh].filter(Boolean).join(', ');
      if (ai.xa || ai.huyen || ai.tinh) tries.push({ addr: aiAddr, detail: ai.dia_chi_chi_tiet });
    }
    var raw = guessAddressText(allMsgs);
    if (raw) tries.push({ addr: raw, detail: null });
    if (!tries.length) res.van_de.push('Khach chua gui dia chi');
    else {
      var lastNote = null, lastCands = null;
      for (var i = 0; i < tries.length; i++) {
        var t = tries[i];
        var ra = await resolveAddress(textOf(t.addr), t.addr);
        if (ra.c) {
          var det = t.detail ? cleanDetail(t.detail) : cleanDetail(cutDetail(t.addr, [ra.c, ra.d, ra.p]));
          setAddress(res, ra, det);
          if (ra.note) { if (ra.sure) res.ghi_chu = ra.note; else res.van_de.push(ra.note); }
          break;
        }
        if (ra.cands && !lastCands) lastCands = ra.cands;
        if (ra.d && !lastNote) lastNote = ra.note + ". Khach ghi: '" + t.addr + "'";
      }
      if (!res.commune) {
        if (lastCands) res.van_de.push('Co nhieu noi trung ten, ban chon: ' + lastCands);
        else if (lastNote) res.van_de.push(lastNote);
        else res.van_de.push("Khong tu tach duoc tinh/xa tu: '" + tries[0].addr + "'");
      }
    }
  }
  return res;
}

// ---------------- dựng nội dung gửi Pancake ----------------
// Luôn gửi kèm cả sản phẩm và địa chỉ cũ: thiếu phần nào Pancake sẽ xoá phần đó
function addExisting(o, body) {
  if (!body.items && o.items && o.items.length) body.items = o.items.map(function (x) { return { product_id: x.product_id, variation_id: x.variation_id, quantity: x.quantity }; });
  if (!body.shipping_address && o.shipping_address && o.shipping_address.commune_id) {
    var sa = o.shipping_address;
    body.shipping_address = { full_name: sa.full_name, phone_number: sa.phone_number, address: sa.address,
      province_id: String(sa.province_id), district_id: sa.district_id ? String(sa.district_id) : null, commune_id: String(sa.commune_id), country_code: '84' };
    if (sa.render_type) body.shipping_address.render_type = String(sa.render_type);
  }
  return body;
}
function buildBody(o, res) {
  var body = {};
  if (res.multi) return body;
  fillDetail(res);
  if (res.variation_id) body.items = [{ product_id: res.product_id, variation_id: res.variation_id, quantity: 1 }];
  if (res.commune) {
    body.shipping_address = {
      full_name: res.ten_nhan || o.bill_full_name, phone_number: o.bill_phone_number, address: res.dia_chi || '',
      province_id: String(res.province.id), district_id: res.is_new ? null : String(res.district.id), commune_id: String(res.commune.id), country_code: '84'
    };
    if (res.is_new) body.shipping_address.render_type = 'new';
  }
  if (Object.keys(body).length) addExisting(o, body);
  return body;
}
function blockNotes(res) {
  return res.van_de.filter(function (t) {
    if (/^AI loi:/.test(t)) return false;
    if (/^AI luu y:/.test(t) && !/trung|don cu|so luong|so hu|loai/i.test(t)) return false;
    if (/^AI luu y:/.test(t) && !res.can_san_pham && !/trung|don cu/i.test(t)) return false;
    if (/^(Khach khong ghi chu|Dia chi kieu MOI|Tool |Co nhieu noi trung ten \(|Chua chac:|Khach chua gui dia chi)/.test(t)) return false;
    if (res.commune && /^(Chua xac dinh duoc so hu|Khach lay \d+ (hu|cay))/.test(t)) return false;
    return true;
  });
}
function isComplete(res, body) {
  if (!body || !Object.keys(body).length) return false;
  // khách chưa cho địa chỉ nhưng đã chốt số lượng -> vẫn lưu sản phẩm (lưu 1 phần), địa chỉ quét lại sau
  if (res.can_dia_chi && !res.commune && !(res.variation_id && res.van_de.indexOf('Khach chua gui dia chi') >= 0)) return false;
  if (res.can_san_pham && !res.variation_id && !res.commune) return false;
  return true;
}
function soHuText(res) { return res.so_hu ? res.so_hu + ' ' + (res.unit || 'hũ') : (res.can_san_pham ? '?' : '(đã có)'); }
function diaChiText(res, o) {
  if (res.commune) return fullAddressText(res);
  if (res.can_dia_chi) return '?';
  return (o.shipping_address && (o.shipping_address.full_address || o.shipping_address.address)) || '(đã có)';
}
function makeProposal(shop, o, res, extra) {
  var body = res ? buildBody(o, res) : {};
  var block = res ? blockNotes(res) : [];
  var p = {
    key: shop.shop_id + '-' + o.id, shopId: shop.shop_id, shopName: shop.name, don: o.id,
    khach: (res && res.ten_nhan) || o.bill_full_name, sdt: o.bill_phone_number,
    order: o, res: res, body: body,
    soHu: res ? soHuText(res) : '', diaChi: res ? diaChiText(res, o) : '',
    vanDe: res ? res.van_de.join('; ') : '', ghiChu: (res && res.ghi_chu) || '', block: block.join('; '),
    chacChan: !!res && isComplete(res, body) && !block.length,
    partial: !!res && ((res.can_san_pham && !res.variation_id) || (res.can_dia_chi && !res.commune)),
    coTheLuu: Object.keys(body).length > 0, status: ''
  };
  if (extra) Object.keys(extra).forEach(function (k) { p[k] = extra[k]; });
  return p;
}

// Sửa tay 1 ô. field: 'sohu' | 'diachi' | 'khach'
async function applyEdit(p, field, value) {
  value = String(value || '').trim();
  var shop = findShop(p.shopId), o = p.order;
  var res = p.res || newRes(o, shop);
  res.multi = false; res.unit = shop.unit;
  if (field === 'sohu') {
    var m = value.match(/\d+/);
    if (!m) return { ok: false, msg: 'Nhập số ' + shop.unit + ' (' + Object.keys(shop.products).join(', ') + ')' };
    var prod = shop.products[parseInt(m[0], 10)];
    if (!prod) return { ok: false, msg: 'Không có sản phẩm ' + m[0] + ' ' + shop.unit + ' (chỉ có ' + Object.keys(shop.products).join(', ') + ')' };
    res.so_hu = parseInt(m[0], 10); res.variation_id = prod.variation_id; res.product_id = prod.product_id;
    res.can_san_pham = true;
  } else if (field === 'diachi') {
    if (!value) return { ok: false, msg: 'Chưa nhập địa chỉ' };
    OSM_BUDGET = Math.max(OSM_BUDGET, 8);
    var ra = await resolveAddress(textOf(value), value);
    if (!ra.c) return { ok: false, msg: ra.cands ? 'Có nhiều nơi trùng tên: ' + ra.cands + '. Ghi thêm huyện/tỉnh.' : 'Không tìm ra xã/phường. Ghi rõ: số nhà, đường, xã/phường, (huyện), tỉnh.' };
    setAddress(res, ra, cleanDetail(cutDetail(value, [ra.c, ra.d, ra.p])));
    res.can_dia_chi = true;
  } else if (field === 'khach') {
    if (!value) return { ok: false, msg: 'Chưa nhập tên' };
    res.ten_nhan = value;
  } else return { ok: false, msg: 'Ô này không sửa được' };
  res.van_de = [];
  var np = makeProposal(shop, o, res);
  if (field === 'khach' && !np.body.shipping_address) return { ok: false, msg: 'Đơn chưa có địa chỉ - nhập địa chỉ trước rồi mới đổi tên' };
  np.suaTay = true; np.chacChan = np.coTheLuu;
  return { ok: true, p: np };
}

// ---------------- trạng thái + nhật ký (lưu trong trình duyệt) ----------------
var STATE_KEY = 'nhapdon_state_v1', LOG_KEY = 'nhapdon_log_v1';
function loadState() { try { return JSON.parse(localStorage.getItem(STATE_KEY) || '{}'); } catch (e) { return {}; } }
function saveState(st) {
  var now = Date.now(), keep = {};
  Object.keys(st).forEach(function (k) { if (now - (st[k].t || 0) < 14 * 86400000) keep[k] = st[k]; });
  localStorage.setItem(STATE_KEY, JSON.stringify(keep));
}
function nowText() { var d = new Date(); return d.toLocaleDateString('vi-VN') + ' ' + d.toLocaleTimeString('vi-VN', { hour: '2-digit', minute: '2-digit' }); }
function logRows(rows) {
  if (!rows.length) return;
  var log; try { log = JSON.parse(localStorage.getItem(LOG_KEY) || '[]'); } catch (e) { log = []; }
  log = log.concat(rows).slice(-2000);
  try { localStorage.setItem(LOG_KEY, JSON.stringify(log)); } catch (e) {}
}
function getLog() { try { return JSON.parse(localStorage.getItem(LOG_KEY) || '[]'); } catch (e) { return []; } }

// ---------------- QUÉT (tất cả các trang cùng lúc) ----------------
// from, to: 'yyyy-MM-dd'. opts: { shopIds, auto, onProgress(text), onLog(text) }
async function scanOrders(from, to, opts) {
  opts = opts || {};
  var t0 = Date.now();
  await loadGeo();
  OSM_BUDGET = opts.osmBudget || 60;
  var today = ymdLocal(new Date());
  from = from || today; to = to || today;
  if (to < from) { var tmp = from; from = to; to = tmp; }
  var range = {
    start: Math.floor(new Date(from + 'T00:00:00+07:00').getTime() / 1000),
    end: Math.min(Math.floor(new Date(to + 'T23:59:59+07:00').getTime() / 1000), Math.floor(Date.now() / 1000))
  };
  var state = loadState();
  var shops = getShops().filter(function (s) { return !opts.shopIds || opts.shopIds.indexOf(s.shop_id) >= 0; });
  var prog = {};
  var say = function (shop, t) { prog[shop.shop_id] = shop.name + ': ' + t; if (opts.onProgress) opts.onProgress(shops.map(function (s) { return prog[s.shop_id]; }).filter(Boolean).join(' · ')); };
  var parts = await Promise.all(shops.map(function (shop) {
    return scanShop(shop, range, state, opts, function (t) { say(shop, t); }).catch(function (e) {
      return { list: [], info: [shop.name + ': lỗi ' + (e.message || e)], logs: [] };
    });
  }));
  var list = [], info = [], logs = [];
  parts.forEach(function (r) { list = list.concat(r.list); info = info.concat(r.info); logs = logs.concat(r.logs); });
  logRows(logs);
  return { list: list, info: info, seconds: Math.round((Date.now() - t0) / 1000) };
}
async function scanShop(shop, range, state, opts, say) {
  var list = [], info = [], logs = [], keys = shopKeys(shop);
  var log = opts.onLog || function () {};
  if (!shopEnabled(shop)) return { list: [], info: [shop.name + ': chưa đủ mã/chìa khóa/sản phẩm'], logs: [] };
  say('đang lấy danh sách đơn…');
  var base = POS_BASE + '/shops/' + shop.shop_id + '/orders?api_key=' + encodeURIComponent(keys.pos) + '&filter_status%5B%5D=0&updateStatus=inserted_at&startDateTime=' + range.start + '&endDateTime=' + range.end + '&page_size=100';
  var orders = [], seen = {};
  try {
    for (var pg = 1; pg <= 60; pg++) {
      var batch = ((await httpJson(base + '&page_number=' + pg)).data) || [];
      var fresh = batch.filter(function (x) { return !seen[x.id]; });
      fresh.forEach(function (x) { seen[x.id] = 1; orders.push(slimOrder(x)); });
      if (batch.length < 100 || !fresh.length) break;
    }
  } catch (e) { return { list: [], info: [shop.name + ': không lấy được danh sách đơn (' + e.message + ')'], logs: [] }; }
  orders.sort(function (a, b) { return Number(a.id) - Number(b.id); });

  var seenPhones = {};
  orders.forEach(function (o) { if (o.bill_phone_number && !orderNeeds(o) && !seenPhones[o.bill_phone_number]) seenPhones[o.bill_phone_number] = o.id; });
  var skip = function (o) {
    if (opts.ignoreState || badAddress(o)) return false;
    var s = state[shop.shop_id + '-' + o.id];
    if (!s) return false;
    if (s.s === 'can-xem' || s.s === 'mot-phan') return opts.auto && (Date.now() - s.t) < 30 * 60000;
    return true;
  };
  var todo = orders.filter(function (o) { return o.bill_phone_number && orderNeeds(o) && !skip(o); });
  info.push(shop.name + ': ' + orders.length + ' đơn Mới, ' + todo.length + ' cần điền');
  log(shop.name + ': ' + orders.length + ' đơn Mới, ' + todo.length + ' đơn cần điền');

  // đọc tin nhắn + hỏi AI, 12 đơn cùng lúc mỗi trang
  var pre = {}, done = 0;
  var withConv = todo.filter(function (o) { return o.conversation_id; });
  await pool(withConv, 12, async function (o) {
    var j = await httpJson(PAGE_BASE + '/pages/' + shop.page_id + '/conversations/' + encodeURIComponent(o.conversation_id) + '/messages?page_access_token=' + encodeURIComponent(keys.page));
    var d = digestMessages(shop, j.messages, o.inserted_at);
    var a = await askAI(d.transcript, shop);
    if (a) { d.ai = a.ai || null; d.err = a.err || null; }
    pre[o.id] = d;
    done++; say('đọc tin nhắn ' + done + '/' + withConv.length);
  });

  var notes = [];
  for (var oi = 0; oi < orders.length; oi++) {
    var o = orders[oi];
    if (!o.bill_phone_number || !orderNeeds(o) || skip(o)) continue;
    if (seenPhones[o.bill_phone_number] && String(seenPhones[o.bill_phone_number]) !== String(o.id)) {
      list.push(makeProposal(shop, o, null, { vanDe: 'Có thể trùng với đơn #' + seenPhones[o.bill_phone_number] + ' (cùng SĐT)', block: 'trùng SĐT' }));
      continue;
    }
    seenPhones[o.bill_phone_number] = o.id;
    say('tách địa chỉ đơn #' + o.id);
    var res;
    try { res = await analyzeOrder(shop, o, pre[o.id]); } catch (e) { info.push('#' + o.id + ': lỗi ' + e.message); continue; }
    var p = makeProposal(shop, o, res);
    if (res.van_de.indexOf('Khach chua gui dia chi') >= 0 && !/chưa cho địa chỉ/.test(o.note || '')) notes.push(p);
    list.push(p);
  }
  // ghi note "Khách chưa cho địa chỉ"
  await pool(notes, 10, async function (p) {
    var nb = JSON.parse(JSON.stringify(p.body || {}));
    addExisting(p.order, nb);
    nb.note = p.order.note ? p.order.note + ' | Khách chưa cho địa chỉ' : 'Khách chưa cho địa chỉ';
    var r = await fetch(orderUrl(shop, p.don), { method: 'PUT', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify(nb) });
    if (r.ok) { p.order.note = nb.note; logs.push([nowText(), shop.name, '#' + p.don, p.sdt, 'GHI NOTE', 'Khách chưa cho địa chỉ']); log(shop.name + ' #' + p.don + ': ghi note "Khách chưa cho địa chỉ"'); }
  });
  say('xong');
  return { list: list, info: info, logs: logs };
}
function ymdLocal(d) { return d.getFullYear() + '-' + ('0' + (d.getMonth() + 1)).slice(-2) + '-' + ('0' + d.getDate()).slice(-2); }

// ---------------- LƯU nhiều đơn cùng lúc (25 đơn) ----------------
async function saveProposals(ps, onProgress) {
  var say = onProgress || function () {};
  var state = loadState(), now = Date.now(), results = {}, logs = [];
  var todo = ps.filter(function (p) { return p.body && Object.keys(p.body).length; });
  ps.forEach(function (p) {
    if (!p.body || !Object.keys(p.body).length) { results[p.key] = 'CẦN XEM'; state[p.key] = { s: 'can-xem', t: now }; }
  });
  var pending = todo.slice(), done = 0;
  for (var attempt = 1; attempt <= 4 && pending.length; attempt++) {
    var retry = [];
    await pool(pending, 25, async function (p) {
      var shop = findShop(p.shopId);
      var r = await fetch(orderUrl(shop, p.don), { method: 'PUT', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify(p.body) });
      if (!r.ok) {
        if (r.status === 429 || r.status >= 500) { retry.push(p); return; }
        results[p.key] = 'LỖI: HTTP ' + r.status + ' ' + (await r.text()).slice(0, 120);
        logs.push([nowText(), p.shopName, '#' + p.don, p.sdt, 'LOI', results[p.key]]);
        return;
      }
      // đọc lại để chắc chắn đã lưu
      var g = await httpJson(orderUrl(shop, p.don)), chk = g ? (g.data || g) : null;
      var ok = !!chk && (!p.body.items || (chk.items && chk.items.length)) && (!p.body.shipping_address || (chk.shipping_address && chk.shipping_address.commune_id));
      if (!ok) { results[p.key] = 'LỖI: đọc lại không thấy thay đổi'; logs.push([nowText(), p.shopName, '#' + p.don, p.sdt, 'LOI', 'doc lai khong thay doi']); return; }
      if (p.block || p.partial) { results[p.key] = 'LƯU 1 PHẦN'; state[p.key] = { s: 'mot-phan', t: now }; logs.push([nowText(), p.shopName, '#' + p.don, p.sdt, 'LUU 1 PHAN', p.soHu + ' | ' + p.diaChi + ' | ' + p.vanDe]); }
      else { results[p.key] = 'ĐÃ LƯU'; state[p.key] = { s: 'xong', t: now }; logs.push([nowText(), p.shopName, '#' + p.don, p.sdt, 'DA LUU', p.soHu + ' | ' + p.diaChi]); }
      done++; say('Đã lưu ' + done + '/' + todo.length + ' đơn…');
    });
    pending = retry;
    if (pending.length) await sleepMs(1500 * attempt);
  }
  pending.forEach(function (p) { results[p.key] = 'LỖI: Pancake bận, thử lại sau'; });
  saveState(state); logRows(logs);
  return results;
}
// Kiểm tra chìa khóa
async function testKeys() {
  var out = [];
  var SH = getShops();
  if (!SH.length) out.push('Chưa có trang nào.');
  for (var i = 0; i < SH.length; i++) {
    var s = SH[i], k = shopKeys(s);
    if (!k.pos) { out.push(s.name + ' – POS: chưa có'); }
    else { try { await httpJson(POS_BASE + '/shops/' + s.shop_id + '/orders?api_key=' + encodeURIComponent(k.pos) + '&page_size=1'); out.push(s.name + ' – POS: OK'); } catch (e) { out.push(s.name + ' – POS: LỖI (' + e.message.slice(0, 60) + ')'); } }
    if (!k.page) { out.push(s.name + ' – Token trang: chưa có'); }
    else {
      try { var j = await httpJson(PAGE_BASE + '/pages/' + s.page_id + '/conversations?page_access_token=' + encodeURIComponent(k.page)); out.push(s.name + ' – Token trang: ' + (j.success === false ? 'LỖI (' + (j.message || '') + ')' : 'OK')); }
      catch (e) { out.push(s.name + ' – Token trang: LỖI (' + e.message.slice(0, 60) + ')'); }
    }
  }
  if (deepseekKey()) { var a = await askAI('K: lay 2 hu', SH[0] || { kindTxt: 'mam', products: { 1: 1, 2: 1 }, tree: false }); out.push('DeepSeek: ' + (a && a.ai ? 'OK' : 'LỖI (' + (a && a.err) + ')')); }
  else out.push('DeepSeek: chưa có (tool vẫn chạy, đọc tin nhắn kém hơn)');
  return out;
}
