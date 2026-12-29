# Resultados de las pruebas

<!-- generado --><!-- fin -->

## Fallos reproducidos en la fase 4 (auditoría final)

Cada prueba fallaba con el código de la fase 3 y pasa con el corregido.

| Fallo | Prueba |
| --- | --- |
| Una petición de más de 30 s seguía viva mientras empezaba la siguiente, y un cambio viejo ganaba a uno nuevo | `cola` |
| Al cambiar de cuenta, lo pendiente de la anterior se subía a la nueva | `cola` |
| Dos pestañas escribían a la vez; se perdían borrados hechos antes de cargar la librería; salir perdía datos sin avisar y dejaba preferencias | `cola` |
| El año `0026` se leía como 1926 y la web y el servidor no aceptaban las mismas fechas | `auditoria`, `funcion-importar` |
| `1,5abc` se leía como 1,5 y `1.450,5` como 1,45 | `auditoria` |
| Con una estación repetida, la web y el servidor se quedaban con una distinta | `auditoria` |
| Se perdían 7 de los 8 precios de hidrógeno (pasan de 9,99 € el kilo) | `auditoria` |
| Un precio corregido con la misma fecha no se corregía en el historial | `auditoria` |
| Si se perdía la respuesta al publicar, una importación buena constaba como fallida y no se enviaban avisos | `funcion-importar` |
| Las importaciones abandonadas se borraban sin dejar rastro | `auditoria` |
| Dos ejecuciones a la vez podían mandar el mismo aviso dos veces | `avisos` |
| Un dispositivo recién registrado se borraba si Google aún no lo conocía | `avisos` |
| El tope de repostajes y el de reportes se saltaban con peticiones simultáneas; las alertas cumplidas no tenían tope | `postgres/concurrencia`, `auditoria` |
| Programar la importación con los datos sin rellenar no daba error, y repetirla fallaba | `auditoria` |
| Un doble clic creaba dos alertas iguales | `web` |
| Sin conexión, una página no visitada enseñaba la portada | `web` |
| Títulos que saltaban un nivel, tablas que no se movían con el teclado, textos con poco contraste y un campo sin foco visible | `web`, `estatico` |

