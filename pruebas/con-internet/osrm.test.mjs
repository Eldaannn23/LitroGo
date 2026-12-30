// Las distancias por carretera REALES (OSRM). Solo lectura.
import assert from "node:assert/strict";
import { pedir, prueba } from "../ayuda/externo.mjs";

prueba("distancias por carretera (OSRM)", async () => {
  const { j } = await pedir("https://router.project-osrm.org/table/v1/driving/-3.7038,40.4168;-3.69,40.43?sources=0&annotations=distance,duration");
  assert.ok(j.distances[0][1] > 500 && j.distances[0][1] < 10000);
});
