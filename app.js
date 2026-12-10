(function () {
  const STORAGE_KEY = 'b66_stock_state_v3';
  const CATALOG_KEY = 'b66_custom_catalog_v2';
  const API_KEY_STORAGE = 'b66_gemini_api_key';

  let catalog = [...(window.INITIAL_CATALOG || [])];
  try {
    const savedCustom = JSON.parse(localStorage.getItem(CATALOG_KEY) || '[]');
    if (Array.isArray(savedCustom) && savedCustom.length) {
      for (const c of savedCustom) {
        const idx = catalog.findIndex(x => x.name.toLowerCase() === c.name.toLowerCase() && x.volume === c.volume);
        if (idx >= 0) {
          catalog[idx] = { ...catalog[idx], ...c };
        } else {
          catalog.push(c);
        }
      }
    }
  } catch (e) {}

  let state = {
    stockMap: {},
    selectedIds: [],
    otherStock: [],
    salesRows: [],
    lastUpdated: ''
  };

  try {
    const saved = JSON.parse(localStorage.getItem(STORAGE_KEY) || 'null');
    if (saved) state = { ...state, ...saved };
  } catch (e) {}

  if (!Array.isArray(state.selectedIds)) state.selectedIds = [];
  if (!Array.isArray(state.otherStock)) state.otherStock = [];
  const selectedSet = new Set(state.selectedIds);

  function saveState() {
    state.selectedIds = Array.from(selectedSet);
    localStorage.setItem(STORAGE_KEY, JSON.stringify(state));
  }

  function showToast(msg) {
    const el = document.getElementById('toast');
    el.textContent = msg;
    el.classList.add('show');
    setTimeout(() => el.classList.remove('show'), 3200);
  }

  function formatQty(val) {
    const n = Number(val) || 0;
    return Math.round(n * 100) / 100;
  }

  function isConsumableOrOther(rawName) {
    const s = String(rawName || '').toLowerCase();
    return /(кришк|крышк|стакан|соломк|углекислот|вуглекислот|пакет|ценник|цінник|подставк|підставк)/.test(s);
  }

  function normalizeStr(str) {
    return String(str || '')
      .toLowerCase()
      .replace(/,/g, '.')
      .replace(/['’`]/g, '')
      .replace(/бьорн|берн/g, 'burn')
      .replace(/монстер|монстр/g, 'monster')
      .replace(/кока[\s-]*кола/g, 'cocacola')
      .replace(/фанта/g, 'fanta')
      .replace(/спрайт/g, 'sprite')
      .replace(/швепс/g, 'schweppes')
      .replace(/фьюз[\s-]*ті|фьюзти|фюзти|фюз[\s-]*ті|фюз|fuzetea/g, 'fuzetea')
      .replace(/бонаква/g, 'bonaqua')
      .replace(/дорна/g, 'dorna')
      .replace(/нектар\s+cappy|cappy/g, 'cappy')
      .replace(/танджерін|танжерін|танжерин/g, 'мандарин')
      .replace(/махіто|мохито/g, 'мохіто')
      .replace(/індіан\s*тоник|индиан\s*тоник/g, 'індіан тонік')
      .replace(/біттер\s*лемон|битер\s*лемон|бітер\s*лемон|юітер\s*лимон/g, 'бітер лимон')
      .replace(/бітер\s*лимон/g, 'лимон')
      .replace(/лемонграсс|лемонграс/g, 'лимон')
      .replace(/гібіскус/g, '')
      .replace(/оригінальний|оригінал/g, 'original')
      .replace(/негаз/g, 'still')
      .replace(/(^|\s)газ(\s|$)/g, ' sparkling ')
      .replace(/стекло|скло/g, 'glass')
      .replace(/ж\/б|жб/g, 'can')
      .replace(/энедж|энердж|енерд|энерджи|енерджі|energy/g, 'energy')
      .replace(/ультра|ultra/g, 'ultra')
      .replace(/пэт|pet|нов|new|ро|ром|рум|пл|бг|угор|ua|2025|\(\d+\)/g, ' ')
      .replace(/[^a-zа-яіїєґ0-9.]+/g, ' ')
      .trim();
  }

  function extractVolume(str) {
    const s = String(str || '').replace(/,/g, '.').toLowerCase();
    const m = s.match(/(?:^|[^0-9.])(0\.25|0\.330|0\.33|0\.35|0\.5|0\.75|1\.25|1\.5|1\.75|2\.0|1\s*л|2\s*л|1(?=\s*\()|1$)(?:[^0-9.]|$)/);
    if (!m) return '';
    let v = m[1].replace(/\s*л/, '').trim();
    if (v === '0.330') v = '0.33';
    if (v === '1.0') v = '1';
    if (v === '2.0') v = '2';
    return v;
  }

  function matchCatalogProduct(rawName) {
    if (isConsumableOrOther(rawName)) return null;

    const normRaw = normalizeStr(rawName);
    const volRaw = extractVolume(rawName);
    const isRawZero = /зеро|zero/.test(normRaw);
    const isRawGlass = /glass/.test(normRaw);
    const isRawCan = /can/.test(normRaw);

    let best = null;
    let bestScore = 0;

    for (const item of catalog) {
      const normItem = normalizeStr(item.name);
      const volItem = extractVolume(item.volume);

      if (volRaw && volItem && volRaw !== volItem) continue;

      const isItemZero = /зеро|zero/.test(normItem);
      if (isRawZero !== isItemZero) continue;

      const isItemGlass = /glass/.test(normItem);
      if (isRawGlass !== isItemGlass) continue;

      const isItemCan = /can/.test(normItem);
      if (isRawCan !== isItemCan && (item.id === 'prod_49' || item.id === 'prod_50' || item.id === 'prod_51' || item.id === 'prod_52' || item.id === 'prod_22' || item.id === 'prod_25' || item.id === 'prod_36' || item.id === 'prod_42')) {
        continue;
      }

      const tokensItem = normItem.split(' ').filter(Boolean);
      const tokensRaw = normRaw.split(' ').filter(Boolean);

      let overlap = 0;
      for (const t of tokensItem) {
        if (tokensRaw.includes(t)) overlap++;
      }
      const recall = tokensItem.length ? overlap / tokensItem.length : 0;
      const precision = tokensRaw.length ? overlap / tokensRaw.length : 0;
      const score = recall * 0.75 + precision * 0.25;

      if (recall >= 0.65 && score > bestScore) {
        bestScore = score;
        best = item;
      }
    }
    return best;
  }

  function applyIncomingStock(items, mode = 'replace', sourceLabel = 'СОХ') {
    if (mode === 'replace') {
      state.stockMap = {};
      state.otherStock = [];
      selectedSet.clear();
    }

    let matchedCount = 0;
    for (const entry of items) {
      const qty = formatQty(entry.qty);
      if (qty <= 0) continue;

      const found = matchCatalogProduct(entry.name);
      if (found) {
        const prev = state.stockMap[found.id]?.qty || 0;
        const nextQty = formatQty(mode === 'append' ? prev + qty : qty);
        state.stockMap[found.id] = {
          qty: nextQty,
          source: sourceLabel,
          rawName: entry.name
        };
        if (nextQty > 0) {
          selectedSet.add(found.id);
        }
        matchedCount++;
      } else {
        const existingIdx = state.otherStock.findIndex(u => normalizeStr(u.name) === normalizeStr(entry.name));
        if (existingIdx >= 0 && mode === 'append') {
          state.otherStock[existingIdx].qty = formatQty(state.otherStock[existingIdx].qty + qty);
        } else if (existingIdx >= 0) {
          state.otherStock[existingIdx].qty = qty;
        } else {
          state.otherStock.push({
            id: 'other_' + Date.now() + '_' + Math.random().toString(36).slice(2, 6),
            category: 'Інше',
            name: entry.name,
            volume: extractVolume(entry.name) || '',
            qty,
            source: sourceLabel
          });
        }
      }
    }

    state.lastUpdated = new Date().toLocaleString('uk-UA');
    saveState();
    renderAll();
    showToast(`Оновлено (${sourceLabel}): зіставлено ${matchedCount} карток`);
  }

  document.getElementById('excelInput').addEventListener('change', async (e) => {
    const file = e.target.files[0];
    if (!file) return;
    const data = await file.arrayBuffer();
    const wb = XLSX.read(data, { type: 'array' });

    let stockItems = [];
    let foundSOH = false;

    const sohSheetName = wb.SheetNames.find(n => n.trim().toUpperCase() === 'СОХ');
    if (sohSheetName) {
      foundSOH = true;
      const rows = XLSX.utils.sheet_to_json(wb.Sheets[sohSheetName], { header: 1, defval: '' });
      let nameCol = -1, qtyCol = -1;
      for (let r = 0; r < Math.min(15, rows.length); r++) {
        rows[r].forEach((cell, idx) => {
          const val = String(cell).toLowerCase();
          if (val.includes('номенклатура') || val.includes('товар')) nameCol = idx;
          if (val.includes('остатки') || val.includes('остаток') || val.includes('залишок')) qtyCol = idx;
        });
        if (nameCol !== -1 && qtyCol !== -1) {
          for (let i = r + 1; i < rows.length; i++) {
            const n = String(rows[i][nameCol] || '').trim();
            if (!n || n.toLowerCase().startsWith('итого') || n.toLowerCase().startsWith('всього')) continue;
            const q = parseFloat(String(rows[i][qtyCol] || '0').replace(/\s+/g, '').replace(',', '.'));
            if (q > 0) stockItems.push({ name: n, qty: formatQty(q) });
          }
          break;
        }
      }
    } else {
      const rows = XLSX.utils.sheet_to_json(wb.Sheets[wb.SheetNames[0]], { header: 1, defval: '' });
      for (let r = 0; r < rows.length; r++) {
        const texts = rows[r].filter(c => typeof c === 'string' && c.trim().length > 3);
        const nums = rows[r].filter(c => typeof c === 'number' && c > 0);
        if (texts.length && nums.length) {
          const nameCandidate = texts[texts.length - 1].trim();
          if (nameCandidate.toLowerCase().includes('номенклатура')) continue;
          const nameIdx = rows[r].lastIndexOf(texts[texts.length - 1]);
          let chosenQty = nums[0];
          for (let c = nameIdx + 1; c < rows[r].length; c++) {
            const v = parseFloat(String(rows[r][c] || '').replace(/\s+/g, '').replace(',', '.'));
            if (!isNaN(v) && v > 0) {
              chosenQty = v;
              break;
            }
          }
          stockItems.push({ name: nameCandidate, qty: formatQty(chosenQty) });
        }
      }
    }

    const salesSheetName = wb.SheetNames.find(n => n.trim().toLowerCase().startsWith('продаж'));
    if (salesSheetName) {
      const sRows = XLSX.utils.sheet_to_json(wb.Sheets[salesSheetName], { defval: '' });
      state.salesRows = sRows.map(r => ({
        date: r['DATE'] || r['Дата'] || '',
        asm: String(r['ASM'] || r['Команда'] || '').trim().toUpperCase(),
        bd: String(r['BD'] || r['Маршрут'] || r['Торговый'] || '').trim(),
        code: String(r['CODE'] || r['Код'] || '').trim(),
        name: String(r['NAME'] || r['Точка'] || '').trim(),
        address: String(r['ADDRESS'] || r['Адрес'] || '').trim(),
        total: Number(r['TOTAL'] || r['Упаковок'] || 0),
        sum: Number(r['SUM'] || r['Сумма'] || 0),
        expeditor: String(r['Экспедитор'] || '').trim(),
        expeditorPhone: String(r['ЭкспедиторКонтакты'] || '').trim(),
        driver: String(r['Водитель'] || '').trim(),
        driverPhone: String(r['ВодительКонтакты'] || '').trim()
      })).filter(r => r.name || r.address);
    }

    if (stockItems.length) {
      applyIncomingStock(stockItems, 'replace', foundSOH ? 'СОХ' : 'Файл залишків');
    } else if (state.salesRows.length) {
      saveState();
      renderAll();
      showToast('Завантажено маршрути продажів');
    } else {
      showToast('Не вдалося знайти дані у файлі');
    }
    e.target.value = '';
  });

  document.getElementById('aiMediaInput').addEventListener('change', async (e) => {
    const files = Array.from(e.target.files || []);
    if (!files.length) return;
    const apiKey = localStorage.getItem(API_KEY_STORAGE) || '';
    if (!apiKey) {
      showToast('Спочатку вкажіть Gemini API Key у вкладці «ШІ та База фото»');
      e.target.value = '';
      return;
    }

    showToast('ШІ розпізнає фото/PDF доприходу...');
    const allParsed = [];

    for (const file of files) {
      const base64 = await new Promise((res) => {
        const reader = new FileReader();
        reader.onload = () => res(reader.result.split(',')[1]);
        reader.readAsDataURL(file);
      });

      const prompt = `Ти помічник торгового представника. На зображенні або в PDF — накладна, таблиця або рукописний список доприходу напоїв. Витягни всі товари та їх кількість. Поверни ТІЛЬКИ валідний JSON масив без markdown-обгорток у форматі: [{"name": "Назва товару з об'ємом", "qty": 10}].`;

      try {
        const resp = await fetch(`https://generativelanguage.googleapis.com/v1beta/models/gemini-2.5-flash:generateContent?key=${encodeURIComponent(apiKey)}`, {
          method: 'POST',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify({
            contents: [{
              parts: [
                { text: prompt },
                { inline_data: { mime_type: file.type || 'image/jpeg', data: base64 } }
              ]
            }]
          })
        });
        const json = await resp.json();
        const rawText = json?.candidates?.[0]?.content?.parts?.[0]?.text || '[]';
        const cleanJson = rawText.replace(/```json|```/g, '').trim();
        const parsed = JSON.parse(cleanJson);
        if (Array.isArray(parsed)) allParsed.push(...parsed);
      } catch (err) {
        console.error(err);
        showToast('Помилка розпізнавання файлу: ' + file.name);
      }
    }

    if (allParsed.length) {
      applyIncomingStock(allParsed, 'append', 'Обід (ШІ)');
    }
    e.target.value = '';
  });

  document.getElementById('clearStockBtn').addEventListener('click', () => {
    state.stockMap = {};
    state.otherStock = [];
    selectedSet.clear();
    state.lastUpdated = 'Залишки очищено';
    saveState();
    renderAll();
    showToast('Усі залишки та вибір очищено');
  });

  document.getElementById('printClientBtn').addEventListener('click', () => {
    const cards = Array.from(document.querySelectorAll('#catalogGrid .product-card'));
    const hasSelected = selectedSet.size > 0;
    cards.forEach(card => {
      const id = card.dataset.id;
      const isAvail = card.dataset.avail === '1';
      const include = hasSelected ? selectedSet.has(id) : isAvail;
      card.classList.toggle('print-included', include);
    });
    document.getElementById('printDateLabel').textContent = 'Станом на ' + new Date().toLocaleDateString('uk-UA');
    window.print();
  });

  document.getElementById('selectAvailableBtn').addEventListener('click', () => {
    selectedSet.clear();
    for (const item of catalog) {
      if ((state.stockMap[item.id]?.qty || 0) > 0) {
        selectedSet.add(item.id);
      }
    }
    saveState();
    renderCatalog();
    showToast(`Обрано наявні картки (${selectedSet.size})`);
  });

  document.getElementById('selectAllVisibleBtn').addEventListener('click', () => {
    document.querySelectorAll('#catalogGrid .product-card').forEach(card => {
      if (card.dataset.id) selectedSet.add(card.dataset.id);
    });
    saveState();
    renderCatalog();
    showToast(`Обрано видимі картки (${selectedSet.size})`);
  });

  document.getElementById('clearSelectionBtn').addEventListener('click', () => {
    selectedSet.clear();
    saveState();
    renderCatalog();
    showToast('Вибір знято');
  });

  document.getElementById('clearOtherBtn').addEventListener('click', () => {
    state.otherStock = [];
    saveState();
    renderOther();
    showToast('Розділ «Інше» очищено');
  });

  document.querySelectorAll('.tab-btn').forEach(btn => {
    btn.addEventListener('click', () => {
      document.querySelectorAll('.tab-btn').forEach(b => b.classList.remove('active'));
      document.querySelectorAll('.tab-panel').forEach(p => p.classList.remove('active'));
      btn.classList.add('active');
      document.getElementById('tab-' + btn.dataset.tab).classList.add('active');
    });
  });

  const savedKey = localStorage.getItem(API_KEY_STORAGE) || '';
  document.getElementById('geminiApiKey').value = savedKey;
  document.getElementById('saveKeyBtn').addEventListener('click', () => {
    localStorage.setItem(API_KEY_STORAGE, document.getElementById('geminiApiKey').value.trim());
    showToast('API ключ збережено');
  });

  document.getElementById('addCardBtn').addEventListener('click', async () => {
    const name = document.getElementById('newCardName').value.trim();
    const volume = document.getElementById('newCardVolume').value.trim();
    const category = document.getElementById('newCardCategory').value.trim() || 'Напої';
    const imgFile = document.getElementById('newCardImage').files[0];
    if (!name) return showToast('Введіть назву товару');

    let image = '';
    if (imgFile) {
      image = await new Promise((res) => {
        const r = new FileReader();
        r.onload = () => res(r.result);
        r.readAsDataURL(imgFile);
      });
    }

    const existingIdx = catalog.findIndex(x => x.name.toLowerCase() === name.toLowerCase() && x.volume === volume);
    let savedCard;
    if (existingIdx >= 0) {
      catalog[existingIdx] = { ...catalog[existingIdx], category, image: image || catalog[existingIdx].image };
      savedCard = catalog[existingIdx];
    } else {
      savedCard = { id: 'custom_' + Date.now(), category, name, volume, image };
      catalog.push(savedCard);
    }

    const customList = JSON.parse(localStorage.getItem(CATALOG_KEY) || '[]');
    const cIdx = customList.findIndex(x => x.id === savedCard.id);
    if (cIdx >= 0) customList[cIdx] = savedCard;
    else customList.push(savedCard);
    localStorage.setItem(CATALOG_KEY, JSON.stringify(customList));

    document.getElementById('newCardName').value = '';
    document.getElementById('newCardVolume').value = '';
    renderAll();
    showToast('Картку збережено в каталог');
  });

  ['searchStock', 'categoryFilter', 'onlyAvailableToggle', 'onlySelectedToggle'].forEach(id => {
    document.getElementById(id).addEventListener('input', renderCatalog);
    document.getElementById(id).addEventListener('change', renderCatalog);
  });
  ['teamSelect', 'routeSelect', 'searchTT'].forEach(id => {
    document.getElementById(id).addEventListener('input', renderRoutes);
    document.getElementById(id).addEventListener('change', renderRoutes);
  });

  function renderOther() {
    const section = document.getElementById('otherSection');
    const list = document.getElementById('otherList');
    const countEl = document.getElementById('otherCount');

    if (!state.otherStock.length) {
      section.style.display = 'none';
      list.innerHTML = '';
      return;
    }

    section.style.display = 'block';
    countEl.textContent = String(state.otherStock.length);

    list.innerHTML = state.otherStock.map((u, idx) => `
      <div class="unmatched-row">
        <div class="unmatched-meta">
          <span>${u.name}</span>
          ${u.volume ? `<span class="muted">(${u.volume})</span>` : ''}
        </div>
        <div class="unmatched-meta">
          <span class="unmatched-qty">${formatQty(u.qty)} уп.</span>
          <button type="button" class="btn-mini" data-other-idx="${idx}">Прибрати</button>
        </div>
      </div>
    `).join('');

    list.querySelectorAll('button[data-other-idx]').forEach(btn => {
      btn.addEventListener('click', (ev) => {
        ev.stopPropagation();
        const i = Number(btn.dataset.otherIdx);
        state.otherStock.splice(i, 1);
        saveState();
        renderOther();
      });
    });
  }

  function renderCatalog() {
    const grid = document.getElementById('catalogGrid');
    const query = document.getElementById('searchStock').value.toLowerCase().trim();
    const catFilter = document.getElementById('categoryFilter').value;
    const onlyAvail = document.getElementById('onlyAvailableToggle').checked;
    const onlySel = document.getElementById('onlySelectedToggle').checked;
    const hasAnyStockData = Object.keys(state.stockMap).length > 0;

    const itemsWithStock = catalog.map(c => ({
      ...c,
      qty: formatQty(state.stockMap[c.id]?.qty || 0),
      selected: selectedSet.has(c.id)
    }));

    const cats = Array.from(new Set(itemsWithStock.map(i => i.category)));
    const catSelect = document.getElementById('categoryFilter');
    const prevCat = catSelect.value;
    catSelect.innerHTML = '<option value="ALL">Усі категорії</option>' +
      cats.map(c => `<option value="${c}">${c}</option>`).join('');
    if (cats.includes(prevCat)) catSelect.value = prevCat;

    const filtered = itemsWithStock.filter(item => {
      if (catFilter !== 'ALL' && item.category !== catFilter) return false;
      if (query && !(`${item.name} ${item.volume}`).toLowerCase().includes(query)) return false;
      if (onlyAvail && hasAnyStockData && item.qty <= 0) return false;
      if (onlySel && !item.selected) return false;
      return true;
    });

    document.getElementById('selectedCounter').textContent = `Обрано: ${selectedSet.size}`;
    document.getElementById('stockCounter').textContent = `Позицій: ${filtered.length}`;

    const grouped = {};
    for (const item of filtered) {
      grouped[item.category] = grouped[item.category] || [];
      grouped[item.category].push(item);
    }

    grid.innerHTML = Object.entries(grouped).map(([cat, items]) => `
      <div class="category-section">
        <div class="category-title">${cat}</div>
        <div class="cards-row">
          ${items.map(it => {
            const isAvail = it.qty > 0;
            return `
              <div class="product-card ${it.selected ? 'selected' : ''} ${hasAnyStockData && !isAvail ? 'out-of-stock' : ''}"
                   data-id="${it.id}"
                   data-avail="${isAvail ? '1' : '0'}">
                <span class="select-box no-print">${it.selected ? '✓' : ''}</span>
                ${hasAnyStockData ? `<span class="internal-stock-badge no-print">${formatQty(it.qty)} уп.</span>` : ''}
                ${it.image
                  ? `<img src="${it.image}" alt="${it.name}" />`
                  : `<div class="no-photo-box">Фото очікується</div>`}
                <div class="product-name">${it.name}</div>
                <div class="product-vol">${it.volume}</div>
              </div>
            `;
          }).join('')}
        </div>
      </div>
    `).join('') || '<p class="muted">Немає товарів за обраним фільтром.</p>';

    grid.querySelectorAll('.product-card').forEach(card => {
      card.addEventListener('click', () => {
        const id = card.dataset.id;
        if (!id) return;
        if (selectedSet.has(id)) {
          selectedSet.delete(id);
        } else {
          selectedSet.add(id);
        }
        saveState();
        renderCatalog();
      });
    });

    renderOther();
  }

  function renderRoutes() {
    const teamSel = document.getElementById('teamSelect');
    const routeSel = document.getElementById('routeSelect');
    const search = document.getElementById('searchTT').value.toLowerCase().trim();

    const teams = Array.from(new Set(['B66', ...state.salesRows.map(r => r.asm === 'В66' ? 'B66' : r.asm).filter(Boolean)]));
    const curTeam = teamSel.value || 'B66';
    teamSel.innerHTML = teams.map(t => `<option value="${t}" ${t === curTeam ? 'selected' : ''}>${t}</option>`).join('');

    const teamRows = state.salesRows.filter(r => {
      const normAsm = r.asm === 'В66' ? 'B66' : r.asm;
      return normAsm === curTeam;
    });

    const routes = Array.from(new Set(teamRows.map(r => r.bd).filter(Boolean))).sort();
    const curRoute = routeSel.value || 'ALL';
    routeSel.innerHTML = `<option value="ALL">Усі маршрути ${curTeam} (${routes.length})</option>` +
      routes.map(rt => `<option value="${rt}" ${rt === curRoute ? 'selected' : ''}>Маршрут ${rt}</option>`).join('');

    const filteredTT = teamRows.filter(r => {
      if (curRoute !== 'ALL' && r.bd !== curRoute) return false;
      if (search && !(`${r.name} ${r.address} ${r.expeditor} ${r.driver}`).toLowerCase().includes(search)) return false;
      return true;
    });

    const totalPacks = filteredTT.reduce((acc, r) => acc + r.total, 0);
    const totalSum = filteredTT.reduce((acc, r) => acc + r.sum, 0);

    document.getElementById('routeSummary').innerHTML = `
      <div class="stat-box"><div class="val">${filteredTT.length}</div><div class="lbl">Виїхало ТТ</div></div>
      <div class="stat-box"><div class="val">${totalPacks} уп.</div><div class="lbl">Всього упаковок</div></div>
      <div class="stat-box"><div class="val">${totalSum.toFixed(2)} грн</div><div class="lbl">Сума продажів</div></div>
    `;

    document.getElementById('ttList').innerHTML = filteredTT.map(r => `
      <div class="tt-card">
        <div class="tt-header">
          <div class="tt-name">${r.name}</div>
          <span class="tt-route-pill">${r.bd}</span>
        </div>
        <div class="tt-addr">📍 ${r.address}</div>
        <div class="tt-metrics">
          <span>📦 Упаковок: <strong>${r.total}</strong></span>
          <span>📅 ${r.date}</span>
        </div>
        <div class="tt-crew">
          <div>🚚 Водій: <strong>${r.driver || '—'}</strong> ${r.driverPhone ? `(${r.driverPhone})` : ''}</div>
          <div>📋 Експедитор: <strong>${r.expeditor || '—'}</strong> ${r.expeditorPhone ? `(${r.expeditorPhone})` : ''}</div>
        </div>
      </div>
    `).join('') || '<p class="muted">Завантажте ЗВІТ.xlsx, щоб побачити виїзди ТТ по маршрутах B66.</p>';
  }

  function renderAll() {
    document.getElementById('statusDate').textContent = state.lastUpdated
      ? `Оновлено: ${state.lastUpdated}`
      : `Готово до роботи (${catalog.length} карток у базі)`;
    renderCatalog();
    renderRoutes();
  }

  renderAll();
})();
