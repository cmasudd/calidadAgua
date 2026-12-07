# Monitoreo de Calidad de Agua C+

[Visitar el sitio web](https://cmasudd.github.io/calidadAgua/)

Sitio público del Centro C+ de la Universidad del Desarrollo para consultar,
visualizar y descargar mediciones de calidad y nivel de agua.

El proyecto se encuentra en preparación. La documentación inicial de
dispositivos, variables, ubicaciones e identidad visual está en
[`documentacion/`](documentacion/).

## Licenciamiento propuesto — en revisión

El esquema descrito en
[`LICENCIAMIENTO_PROPUESTO.md`](LICENCIAMIENTO_PROPUESTO.md) es una **propuesta
en revisión**. Todavía no constituye una política institucional aprobada ni una
concesión definitiva de licencia. Debe ser validado por las unidades jurídica
y de transferencia tecnológica de la Universidad del Desarrollo antes de su
adopción.

Mientras esa revisión no termine, no debe asumirse que los logos, marcas,
código, documentación o datos de este repositorio pueden reutilizarse bajo las
licencias propuestas.

## Datos y funcionamiento

- Doce estaciones en nueve sitios. La red incluye ocho dispositivos conectados
  y cuatro pilotos finalizados en Caleta Lenga, Vasco da Gama, Boca Maule y
  Puente Rocuant. Las estaciones del mismo lugar comparten marcador y foto.
- Series de la red en CSV mensuales desde 2025. Los CSV preliminares de los
  pilotos abarcan 2021–2022 y se indexan en `data/emr-historico.json`. La
  ubicación de cada piloto es aproximada.
- `data/manifest.json` describe estaciones, variables y archivos disponibles.
- `data/latest.csv` resume las lecturas recientes del exportador. Cuando una
  estación no figura en él, el sitio busca su última lectura en la serie.
- El navegador consulta los dispositivos conectados cada diez minutos y señala
  las estaciones con lecturas de las últimas 24 horas.
- El publicador local reconstruye el mes vigente y publica cambios una vez por
  hora.
- La descarga total entrega un ZIP con un CSV separado y nombrado por estación.

Las variables de nivel incluyen distancia al agua, profundidad, temperatura y
humedad del aire. Los valores son mediciones preliminares de cada sensor; no
representan por sí solos una cota de nivel comparable entre lugares.

Los períodos de 24 horas y 7 días muestran las mediciones individuales. En 30
días y en todo el histórico, la línea corresponde al promedio diario y la banda
representa el mínimo y máximo de cada día.

## Exportación manual

```bash
/var/www/api_sensores/venv/bin/python scripts/export_monthly_csv.py
```

Para reconstruir todo el histórico publicado:

```bash
/var/www/api_sensores/venv/bin/python scripts/export_monthly_csv.py --all
```

Las credenciales se leen por defecto desde `/var/www/api_sensores/.env` y
nunca se incorporan al repositorio.

## Automatización

El servidor ejecuta `scripts/update_data.sh` dentro de un clon exclusivo para
publicación. La tarea debe protegerse con `flock` y programarse una vez por
hora. La interfaz en vivo funciona de manera separada y consulta sólo una
lectura reciente por estación cada diez minutos.
