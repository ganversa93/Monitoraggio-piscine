// Calcoli della piscina: nessun accesso alla pagina, usabile da browser e da Node.
(function (radice, crea) {
  if (typeof module === 'object' && module.exports) module.exports = crea();
  else radice.Calc = crea();
})(this, function () {
  'use strict';

  // dose, su, giu = g/m³ per unità; prima = % della dose totale.
  const PARAMETRI = {
    alcalinita: { min: 60, obiettivo: 80, max: 120, dose: 1.8, prima: 50 },
    ph: { min: 7.4, obiettivo: 7.5, max: 7.6, su: 30, giu: 40, prima: 50 },
    sale: { min: 2800, obiettivo: 3000, max: 3500, dose: 1, prima: 75 },
    cianurico: { min: 20, obiettivo: 30, max: 50, dose: 1, prima: 75 },
    durezza: { min: 100, obiettivo: 150, max: 350, dose: 1.5, prima: 50 },
    cloro: { min: 1, obiettivo: 2, max: 3 }
  };
  const VOLUME = 31.8;
  const NOMI = {
    alcalinita: 'Alcalinità', ph: 'pH', sale: 'Sale', cianurico: 'Acido cianurico',
    durezza: 'Durezza', cloro: 'Cloro libero', cloroTotale: 'Cloro totale'
  };
  // Valori oltre i quali si tratta quasi certamente di un errore di battitura.
  const LIMITI = {
    alcalinita: 1000, ph: 14, sale: 50000, cianurico: 1000, durezza: 5000, cloro: 50, cloroTotale: 50
  };
  const PRODOTTI = {
    bicarbonato: 'Bicarbonato', phPiu: 'pH più', phMeno: 'pH meno', sale: 'Sale',
    stabilizzante: 'Stabilizzante', calcio: 'Cloruro di calcio',
    dicloro: 'Dicloro', tricloro: 'Tricloro', ipocloritoCalcio: 'Ipoclorito di calcio', cloroLiquido: 'Cloro liquido'
  };
  // Prodotti per la piscina a cloro: % tipica di cloro attivo (da correggere con l'etichetta).
  const CLORI = {
    dicloro: { percentuale: 56, unita: 'kg', stabilizzato: true },
    tricloro: { percentuale: 90, unita: 'kg', stabilizzato: true, lento: true },
    ipocloritoCalcio: { percentuale: 65, unita: 'kg' },
    cloroLiquido: { percentuale: 12, unita: 'l' }
  };
  const IMPIANTO = { tipo: 'sale', prodotto: 'dicloro', percentuale: 56, prima: 75 };
  const SHOCK = 10; // cloro libero da raggiungere = 10 volte il combinato
  const PER_ALZARE = {
    alcalinita: 'bicarbonato', ph: 'phPiu', sale: 'sale', cianurico: 'stabilizzante', durezza: 'calcio'
  };
  const ALCALINITA_RIF = 80;   // riferimento fisso della correzione pH
  const PH_MIN_ALC_ALTA = 7.2; // con alcalinità alta il pH va tenuto a 7,2-7,4
  const CAMBIO_MAX = 0.20;
  const CAMBIO_DUREZZA = 0.25;
  const CLORO_NO_BAGNO = 5;
  const COMBINATO_MAX = 0.5;

  // Toglie i residui binari (es. 1.7 - 1.2 = 0.5000000000000001).
  const pulisci = n => Math.round(n * 1e6) / 1e6;

  // Testo -> numero. Vuoto = null, non valido = NaN. Virgola o punto decimale;
  // se ci sono entrambi, l'ultimo è il decimale (1.234,5).
  function numero(testo) {
    let s = String(testo == null ? '' : testo).replace(/\s/g, '');
    if (!s) return null;
    const v = s.lastIndexOf(','), p = s.lastIndexOf('.');
    if (v >= 0 && p >= 0) s = v > p ? s.replace(/\./g, '') : s.replace(/,/g, '');
    s = s.replace(',', '.');
    return /^(\d+\.?\d*|\.\d+)$/.test(s) ? Number(s) : NaN;
  }

  const salePpm = v => v == null ? null : pulisci(v <= 20 ? v * 1000 : v);

  // Forme della vasca: a e b in metri (per «superficie», a è in m²).
  const FORME = {
    rettangolare: { nome: 'Rettangolare', a: 'Lunghezza (m)', b: 'Larghezza (m)', area: (a, b) => a * b },
    rotonda: { nome: 'Rotonda', a: 'Diametro (m)', area: a => Math.PI * a * a / 4 },
    ovale: { nome: 'Ovale', a: 'Lunghezza (m)', b: 'Larghezza (m)', area: (a, b) => Math.PI * a * b / 4 },
    superficie: { nome: 'Altra forma', a: 'Superficie (m²)', area: a => a }
  };
  // Altezza in cm, oppure in metri fino a 5 (1,20 = 120).
  const altezzaCm = v => v == null ? null : pulisci(v <= 5 ? v * 100 : v);
  // m³ arrotondati a due decimali; null se mancano le misure della vasca.
  function volumeAcqua(vasca, cm) {
    const f = FORME[vasca.forma];
    if (!f || !(vasca.a > 0) || (f.b && !(vasca.b > 0))) return null;
    return Math.round(pulisci(f.area(vasca.a, vasca.b) * cm / 100) * 100) / 100;
  }

  // misure: numeri (sale già in ppm) o null se non misurate.
  function calcola(misure, volume, parametri, impianto) {
    const I = impianto || IMPIANTO, aCloro = I.tipo === 'cloro';
    const P = parametri || PARAMETRI;
    const m = misure, out = [];
    const c = k => m[k] != null;
    const alcAlta = c('alcalinita') && m.alcalinita > P.alcalinita.max;

    for (const id of ['alcalinita', 'ph', 'sale', 'cianurico', 'durezza']) {
      if (!c(id) || (id === 'sale' && aCloro)) continue;
      const v = m[id], p = P[id];
      const stato = v < p.min ? 'basso' : v > p.max ? 'alto' : 'ok';
      const r = { id, valore: v, stato, tipo: 'nessuna', testi: [] };
      out.push(r);

      const dose = (prodotto, kg) => {
        r.tipo = 'dose'; r.prodotto = prodotto; r.unita = 'kg';
        r.totale = pulisci(kg); r.prima = pulisci(kg * p.prima / 100);
      };
      const acqua = m3 => {
        r.tipo = 'acqua'; r.unita = 'm³';
        r.totale = pulisci(m3); r.prima = pulisci(Math.min(m3, volume * CAMBIO_MAX));
      };

      if (stato === 'ok') continue;
      if (id === 'ph') {
        if (stato === 'basso' && alcAlta && v >= PH_MIN_ALC_ALTA) {
          r.stato = 'ok';
          r.testi.push('Nessuna dose: con l’alcalinità alta il pH va tenuto a 7,2-7,4.');
          continue;
        }
        const alc = c('alcalinita') ? m.alcalinita : ALCALINITA_RIF;
        const kg = (stato === 'basso' ? (p.obiettivo - v) * p.su : (v - p.obiettivo) * p.giu)
          * volume / 1000 * alc / ALCALINITA_RIF;
        if (kg > 0) dose(stato === 'basso' ? 'phPiu' : 'phMeno', kg);
        else r.testi.push('Con alcalinità 0 la dose non è calcolabile: correggi prima l’alcalinità, poi rimisura.');
        if (!c('alcalinita')) r.testi.push('Alcalinità non misurata: dose calcolata con 80 ppm.');
      } else if (stato === 'basso') {
        dose(PER_ALZARE[id], (p.obiettivo - v) * p.dose * volume / 1000);
      } else if (id === 'alcalinita') {
        r.tipo = 'consiglio';
        r.testi.push('Nessuna dose: tieni il pH a 7,2-7,4 con pH meno.');
      } else {
        acqua(id === 'durezza' ? volume * CAMBIO_DUREZZA : volume * (1 - p.obiettivo / v));
      }
    }

    // 1 ppm = 1 g di cloro attivo per m³, diviso per la quota attiva del prodotto.
    function doseCloro(r, v, comb, combAlto) {
      const p = P.cloro, prod = CLORI[I.prodotto];
      const dose = (ppm, perc) => {
        r.tipo = 'dose'; r.prodotto = I.prodotto; r.unita = prod.unita;
        const q = ppm * volume / (I.percentuale / 100) / 1000;
        r.totale = pulisci(q); r.prima = pulisci(q * perc / 100);
      };
      r.boost = combAlto || undefined;
      if (r.ripeti) return; // misure incoerenti: nessuna dose
      if (r.stato === 'alto') {
        r.testi.push('Sospendi il cloro e lascialo scendere, poi rimisura.');
        if (combAlto) r.testi.push('Il cloro combinato è oltre 0,5: quando il libero è rientrato, rimisura e valuta il trattamento shock.');
        return;
      }
      if (combAlto && !prod.lento) {
        r.shock = true;
        dose(Math.max(SHOCK * comb, p.obiettivo) - v, 100);
        r.testi.push('Trattamento shock: il cloro combinato è oltre 0,5. Va fatto con la dose intera, di sera.');
        r.testi.push('Niente bagno finché il cloro libero non è tornato nei limiti.');
      } else {
        if (r.stato === 'basso') dose(p.obiettivo - v, I.prima);
        if (combAlto) r.testi.push('Il cloro combinato è oltre 0,5: serve un trattamento shock, ma il tricloro si scioglie troppo lentamente. Usa un cloro rapido.');
        else if (r.stato === 'basso' && prod.lento) r.testi.push('Il tricloro si scioglie lentamente: il cloro salirà poco alla volta.');
      }
      if (r.tipo === 'dose' && prod.stabilizzato && c('cianurico') && m.cianurico > P.cianurico.max)
        r.testi.push('Questo prodotto aggiunge altro acido cianurico, che è già alto: meglio un cloro non stabilizzato.');
    }

    if (c('cloro') || c('cloroTotale')) {
      const p = P.cloro, v = c('cloro') ? m.cloro : null;
      const r = { id: 'cloro', valore: v, stato: 'ok', tipo: 'nessuna', testi: [] };
      out.push(r);
      if (v == null) {
        r.stato = 'nd';
        r.testi.push('Misura anche il cloro libero: il totale da solo non basta.');
      } else {
        const comb = c('cloroTotale') ? pulisci(m.cloroTotale - v) : 0;
        const boost = comb > COMBINATO_MAX;
        r.noBagno = v > CLORO_NO_BAGNO;
        if (r.noBagno) r.testi.push('Niente bagno finché il cloro libero è oltre 5.');
        if (comb < 0) {
          r.ripeti = true;
          r.testi.push('Il cloro totale non può essere minore del libero: ripeti il test.');
        }
        if (aCloro) {
          r.stato = v < p.min ? 'basso' : v > p.max ? 'alto' : 'ok';
          doseCloro(r, v, comb, boost);
        } else if (v < p.min) {
          r.stato = 'basso';
          r.testi.push('Aumenta le ore di funzionamento o usa BOOST.');
        } else if (v > p.max) {
          r.stato = 'alto';
          r.testi.push('Riduci le ore di funzionamento.');
        }
        if (boost && !aCloro) {
          r.boost = true;
          r.testi.push((r.stato === 'alto' ? 'Quando il cloro libero è rientrato, usa BOOST: ' : 'Usa BOOST: ')
            + 'il cloro combinato (totale meno libero) è oltre 0,5.');
        }
        if (r.testi.length && r.tipo === 'nessuna') r.tipo = 'consiglio';
      }
    }
    return out;
  }

  return { PARAMETRI, VOLUME, NOMI, LIMITI, PRODOTTI, CLORI, IMPIANTO, numero, salePpm, FORME, altezzaCm, volumeAcqua, calcola };
});
