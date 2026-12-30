import { test } from "node:test";
import assert from "node:assert/strict";
import "../js/calculos.js";
const C = globalThis.LitroCalc;
const cerca = (a, b, e = 1e-6) => assert.ok(Math.abs(a - b) <= e, `${a} ≠ ${b}`);

test("hora del Ministerio: invierno, verano y textos raros", () => {
  assert.equal(C.instanteMinisterio("29/12/2026 20:57:34"), Date.UTC(2026, 11, 29, 19, 57, 34));
  assert.equal(C.instanteMinisterio("01/07/2026 9:05:00"), Date.UTC(2026, 6, 1, 7, 5, 0));
  for (const x of ["", null, "2026-12-29", "ayer"]) assert.equal(C.instanteMinisterio(x), null);
});
test("antigüedad de los datos", () => {
  const t = Date.now();
  assert.equal(C.antiguedad(t - 3600000, t).estado, "actual");
  assert.equal(C.antiguedad(t - 5 * 3600000, t).estado, "retrasado");
  assert.equal(C.antiguedad(t - 30 * 3600000, t).estado, "antiguo");
});
test("listado: respuestas incompletas, duplicados y coordenadas imposibles", () => {
  const e = (id, lat = "40,4") => ({ IDEESS: id, Latitud: lat, "Longitud (WGS84)": "-3,7", "Precio Gasolina 95 E5": "1,459", "Precio Gasoleo A": "", "Rótulo": " " });
  const j = { Fecha: "29/12/2026 20:00:00", ResultadoConsulta: "OK", ListaEESSPrecio: [e("1"), e("1"), e("2"), e("3", "0,0")] };
  const d = C.leerListado(j);
  assert.equal(d.estaciones.length, 2);
  assert.deepEqual(d.estaciones[0].precios, { g95: 1.459 });
  assert.equal(d.estaciones[0].rotulo, "Sin marca");
  for (const malo of [null, {}, { ...j, ResultadoConsulta: "ERROR" }, { ...j, Fecha: "" }]) assert.throws(() => C.leerListado(malo));
  assert.throws(() => C.leerListado(j, 100), /incompleta/);
});
test("provincias que toca una búsqueda", () => {
  assert.ok(C.provinciasEn(40.4168, -3.7038, 10).includes("28"));
  assert.deepEqual(C.provinciasEn(28.1, -15.4, 10), ["35"]);
  const limite = C.provinciasEn(40.03, -3.6, 15); // Aranjuez
  assert.ok(limite.includes("28") && limite.includes("45"));
  assert.equal(C.PROVINCIAS.length, 52);
});
test("coste real: una más barata pero lejos puede salir más cara", () => {
  const cercaCara = C.costeReal({ precio: 1.5, litros: 40, kmIda: 1, consumo: 6 }), lejosBarata = C.costeReal({ precio: 1.47, litros: 40, kmIda: 15, consumo: 6 });
  cerca(cercaCara.total, 60 + 0.18); cerca(lejosBarata.desvio, 2.646); assert.ok(lejosBarata.total > cercaCara.total);
});
test("calculadora de ahorro", () => {
  const r = C.ahorro({ habitual: 1.6, barata: 1.5, litros: 50, veces: 2, desvio: 10, consumo: 6 });
  cerca(r.porRepostaje, 5 - 0.9); cerca(r.mes, 8.2); cerca(r.anual, 98.4); cerca(r.desvioMes, 1.8);
  cerca(r.gastoHabitual - r.gastoBarata, r.mes);
  cerca(C.ahorro({ habitual: 1.6, barata: r.equilibrio, litros: 50, veces: 2, desvio: 10, consumo: 6 }).porRepostaje, 0);
  assert.equal(C.ahorro({ habitual: 0, barata: 0, litros: 0, veces: 0, desvio: 0, consumo: 0 }).depositos, 0);
});
test("horarios publicados", () => {
  const f = (dia, h, m = 0) => Date.UTC(2026, 11, 28 + dia, h - 1, m); // el 28/12/2026 es lunes; en invierno Madrid es UTC+1
  assert.equal(C.abierta("L-D: 24H", f(0, 3)), true);
  const v = "L-V: 07:00-14:00 y 16:00-20:00; S: 08:00-14:00";
  assert.equal(C.abierta(v, f(0, 13, 59)), true); assert.equal(C.abierta(v, f(0, 15)), false);
  assert.equal(C.abierta(v, f(5, 9)), true); assert.equal(C.abierta(v, f(6, 9)), false);
  assert.equal(C.abierta("L-D: 06:00-02:00", f(2, 1)), true); assert.equal(C.abierta("L-D: 06:00-02:00", f(2, 3)), false);
  assert.equal(C.abierta("S-D: 7:00-15:00", f(0, 9)), false);
  for (const x of ["", "L: 07:00-22:00", "consultar"]) assert.equal(C.abierta(x, f(0, 9)), null);
});
test("tendencia: solo con datos suficientes y sin inventar", () => {
  const s = (n, fn) => Array.from({ length: n }, (_, i) => ({ fecha: i * 86400000, precio: fn(i) }));
  assert.equal(C.tendencia(s(6, () => 1.5)), null);
  assert.equal(C.tendencia([]), null);
  const baja = C.tendencia(s(14, (i) => 1.5 - i * 0.003));
  assert.equal(baja.sentido, "baja"); cerca(baja.porDia, -0.003); assert.ok(baja.en3dias.min < 1.452 && baja.en3dias.max > 1.452);
  const plana = C.tendencia(s(14, () => 1.5)); assert.equal(plana.sentido, "estable"); assert.equal(plana.en3dias, null);
  assert.equal(C.tendencia(s(14, (i) => 1.5 + (i % 2) * 0.03)).en3dias, null, "con ruido no se da horquilla");
});
test("alertas: avisan una vez, repiten si baja más o a la semana", () => {
  const t = Date.now(), a = { objetivo: 1.45 };
  assert.equal(C.debeAvisar(a, 1.46, t), false); assert.equal(C.debeAvisar(a, 1.45, t), true); assert.equal(C.debeAvisar(a, null, t), false);
  const b = { ...a, avisadaEn: t - 3600000, avisadoPrecio: 1.44 };
  assert.equal(C.debeAvisar(b, 1.44, t), false); assert.equal(C.debeAvisar(b, 1.43, t), true);
  assert.equal(C.debeAvisar({ ...b, avisadaEn: t - 8 * 86400000 }, 1.44, t), true);
});
test("marcas, oportunidad y mediana", () => {
  const e = (rotulo, g95, km) => ({ rotulo, km, precios: { g95 } });
  const l = [e("A", 1.5, 1), e("a", 1.6, 2), e("B", 1.4, 40), e("C", 1.52, 3), { rotulo: "D", km: 1, precios: {} }];
  assert.deepEqual(C.porMarca(l, "g95").map((m) => [m.rotulo, m.n]), [["B", 1], ["C", 1], ["A", 2]]);
  const o = C.oportunidad(l, "g95", { litros: 40, consumo: 7 });
  assert.equal(o.estacion.rotulo, "A", "la B es más barata, pero está a 40 km");
  assert.equal(C.oportunidad(l.slice(0, 2), "g95", { litros: 40, consumo: 7 }), null);
  assert.equal(C.mediana([3, 1, 2]), 2); assert.equal(C.mediana([]), null);
});
test("repostajes: consumo real con parciales y ahorro solo donde hay media", () => {
  const d = (dia) => new Date(2026, 0, dia).getTime();
  const r = [{ fecha: d(1), litros: 40, importe: 60, km: 1000, lleno: true, mediaZona: 1.6 }, { fecha: d(10), litros: 20, importe: 30, km: 1300, lleno: false }, { fecha: d(20), litros: 10, importe: 15, km: 1500, lleno: true, mediaZona: 1.4 }];
  cerca(C.consumoReal(r), 6); assert.equal(C.consumoReal(r.slice(0, 1)), null);
  const s = C.resumenRepostajes(r); cerca(s.ahorro, 4 - 1); assert.equal(s.conMedia, 2); cerca(s.precioMedio, 1.5); assert.equal(s.meses.length, 1);
});
test("día local, no UTC", () => assert.equal(C.claveDia(new Date(2026, 0, 5, 0, 30)), "2026-01-05"));
test("fechas imposibles y cambios de hora", () => {
  for (const x of ["31/02/2026 10:00:00", "99/99/2026 10:00:00", "00/01/2026 1:00:00", "29/02/2027 1:00:00", "29/12/2026 24:00:00", "29/12/2026 10:60:00"]) assert.equal(C.instanteMinisterio(x), null, x);
  const casos = { "29/02/2028 1:00:00": Date.UTC(2028, 1, 29), "29/03/2026 01:30:00": Date.UTC(2026, 2, 29, 0, 30), "29/03/2026 03:30:00": Date.UTC(2026, 2, 29, 1, 30), "25/10/2026 01:30:00": Date.UTC(2026, 9, 24, 23, 30),
    "25/10/2026 02:30:00": Date.UTC(2026, 9, 25, 0, 30), "25/10/2026 03:30:00": Date.UTC(2026, 9, 25, 2, 30) };
  for (const [t, ms] of Object.entries(casos)) assert.equal(C.instanteMinisterio(t), ms, t);
  // de 02:00:00 a 02:59:59 del último domingo de marzo no existe: se rechaza, sin convertirla en otra hora
  for (const x of ["29/03/2026 02:00:00", "29/03/2026 02:30:00", "29/03/2026 2:59:59", "30/03/2025 02:30:00", "28/03/2027 02:15:00"]) assert.equal(C.instanteMinisterio(x), null, x);
  assert.equal(C.instanteMinisterio("29/03/2026 01:59:59"), Date.UTC(2026, 2, 29, 0, 59, 59)); assert.equal(C.instanteMinisterio("29/03/2026 03:00:00"), Date.UTC(2026, 2, 29, 1, 0, 0));
  assert.throws(() => C.leerListado({ Fecha: "29/03/2026 02:30:00", ResultadoConsulta: "OK", ListaEESSPrecio: [{ IDEESS: "1", Latitud: "40,4", "Longitud (WGS84)": "-3,7", "Precio Gasolina 95 E5": "1,5" }] }, 1, Date.UTC(2026, 2, 29, 2)), /sin fecha válida/);
  // ida y vuelta, hora a hora, por los dos cambios de 2026
  for (const d of [Date.UTC(2026, 2, 28, 12), Date.UTC(2026, 9, 24, 12)]) for (let h = 0; h < 30; h++) {
    const ms = d + h * 3600000, t = new Date(C.horaEn("Europe/Madrid", ms)).toISOString().replace(/^(\d+)-(\d+)-(\d+)T(.{8}).*/, "$3/$2/$1 $4"), r = C.instanteMinisterio(t);
    assert.ok(r === ms || r === ms - 3600000 && t.startsWith("25/10/2026 02"), t);
  }
});
test("fecha futura: no se acepta", () => {
  const t = Date.UTC(2026, 11, 29, 10), j = { Fecha: "29/12/2026 13:00:00", ResultadoConsulta: "OK", ListaEESSPrecio: [{ IDEESS: "1", Latitud: "40,4", "Longitud (WGS84)": "-3,7", "Precio Gasolina 95 E5": "1,5" }] };
  assert.throws(() => C.leerListado(j, 1, t), /futura/); assert.ok(C.leerListado(j, 1, t + 7200000));
});
test("horario con la hora de la gasolinera: Canarias va una hora por detrás", () => {
  const t = Date.UTC(2026, 11, 29, 21, 30), h = "L-D: 07:00-22:00"; // 22:30 en Madrid, 21:30 en Canarias
  assert.equal(C.abierta(h, t, C.zonaDe(40.4)), false); assert.equal(C.abierta(h, t, C.zonaDe(28.1)), true);
});
test("la función del servidor entiende las fechas igual que la web", async () => {
  const { readFileSync } = await import("node:fs"), ts = readFileSync(new URL("../supabase/functions/importar-precios/index.ts", import.meta.url), "utf8");
  const js = ts.slice(ts.indexOf("const enMadrid"), ts.indexOf("function convertir")).replace(/: (number|string|unknown)( \| null)?(?=[,)\s{])/g, "");
  const f = new Function(js.replace(/\/\/.*$/gm, "") + "; return fechaMinisterio;")();
  for (const x of ["29/12/2026 9:12:44", "01/07/2026 09:05:00", "31/02/2026 10:00:00", "29/03/2026 01:30:00", "29/03/2026 03:30:00", "29/03/2026 01:59:59", "29/03/2026 02:00:00", "29/03/2026 02:30:00", "29/03/2026 02:59:59", "29/03/2026 03:00:00", "30/03/2025 02:30:00", "28/03/2027 02:30:00", "28/03/2026 02:30:00", "25/10/2026 01:30:00", "25/10/2026 02:00:00", "25/10/2026 02:30:00", "25/10/2026 02:59:59", "25/10/2026 03:00:00", "25/10/2026 03:30:00", "26/10/2025 02:30:00", "24/10/2026 24:00:00", "", "ayer"]) {
    const w = C.instanteMinisterio(x); assert.equal(f(x), w === null ? null : new Date(w).toISOString(), x);
  }
});
test("un identificador que no sea un número se descarta: va dentro del HTML", () => {
  assert.equal(C.normalizar({ IDEESS: '1" onclick="x', Latitud: "40,4", "Longitud (WGS84)": "-3,7" }), null); assert.equal(C.normalizar({ IDEESS: "123", Latitud: "40,4", "Longitud (WGS84)": "-3,7" }).id, "123");
});
