// Las direcciones REALES (Photon). Solo lectura.
import assert from "node:assert/strict";
import { pedir, prueba } from "../ayuda/externo.mjs";

prueba("direcciones (Photon)", async () => {
  const { j } = await pedir("https://photon.komoot.io/api/?limit=3&bbox=-18.5,27,4.6,44.5&q=Toledo");
  assert.ok(j.features.some((f) => f.properties.countrycode === "ES"));
});
