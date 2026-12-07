INSERT INTO resources (slug, title, summary, body, category, keywords, image_url, status)
VALUES
  ('cuida-cada-gota', 'Cuida cada gota', 'Acciones simples para reducir el consumo de agua en casa.', 'Cierra la llave mientras te cepillas, repara fugas pequeñas y reutiliza agua limpia para las plantas cuando sea posible. Empieza midiendo un hábito durante una semana.', 'Agua', 'agua ahorro ducha consumo recursos', NULL, 'published'),
  ('recicla-con-intencion', 'Recicla con intención', 'Reduce, reutiliza y separa correctamente los residuos.', 'Antes de reciclar, evita productos de un solo uso. Limpia los envases y sigue las reglas de recogido de tu municipio para que los materiales puedan aprovecharse.', 'Residuos', 'reciclaje residuos plástico reutilizar separar', NULL, 'published'),
  ('primer-huerto-urbano', 'Crea tu primer huerto urbano', 'Una guía para cultivar alimentos incluso en espacios pequeños.', 'Observa la luz disponible, elige recipientes con drenaje y comienza con hierbas o vegetales fáciles. La constancia es más importante que el tamaño del huerto.', 'Huertos', 'huerto jardín plantas alimentos balcón terraza', '/assets/images/huerto.jpg', 'published'),
  ('energia-consciente', 'Consume menos energía', 'Identifica consumos invisibles y aprovecha mejor la luz natural.', 'Desconecta cargadores que no utilizas, agrupa aparatos en regletas y aprovecha las horas de luz natural. Revisa tu consumo cada mes para medir cambios.', 'Energía', 'energía electricidad aparatos ahorro luz', NULL, 'published'),
  ('movilidad-responsable', 'Muévete de otra manera', 'Opciones realistas para reducir emisiones en trayectos cotidianos.', 'Agrupa diligencias, camina cuando el trayecto sea corto y comparte viajes cuando sea seguro y práctico. Cada recorrido evitado suma.', 'Movilidad', 'movilidad bicicleta caminar transporte emisiones', NULL, 'published'),
  ('reto-siete-dias', 'Siete días de acciones conscientes', 'Un reto breve para convertir ideas sostenibles en acciones.', 'Completa una acción diferente cada día: usa una botella reutilizable, ahorra agua, consume local, desconecta equipos, cambia un trayecto, evita un desechable y comparte una idea.', 'Retos', 'reto desafío semana progreso hábitos', NULL, 'published')
ON DUPLICATE KEY UPDATE
  title = VALUES(title),
  summary = VALUES(summary),
  body = VALUES(body),
  category = VALUES(category),
  keywords = VALUES(keywords),
  image_url = VALUES(image_url),
  status = VALUES(status);

INSERT INTO challenges (slug, title, description, duration_days, is_active)
VALUES ('siete-dias-conscientes', 'Siete días, siete acciones conscientes', 'Completa una acción sostenible cada día y guarda tu progreso.', 7, TRUE)
ON DUPLICATE KEY UPDATE
  title = VALUES(title),
  description = VALUES(description),
  duration_days = VALUES(duration_days),
  is_active = VALUES(is_active);

INSERT INTO challenge_items (challenge_id, code, label, position)
SELECT c.id, seed.code, seed.label, seed.position
FROM challenges c
JOIN (
  SELECT 'botella' AS code, 'Usé una botella reutilizable' AS label, 1 AS position
  UNION ALL SELECT 'ducha', 'Reduje el tiempo de la ducha', 2
  UNION ALL SELECT 'local', 'Elegí un alimento local', 3
  UNION ALL SELECT 'energia', 'Desconecté aparatos sin uso', 4
  UNION ALL SELECT 'transporte', 'Caminé o compartí un viaje', 5
  UNION ALL SELECT 'residuos', 'Evité un producto desechable', 6
  UNION ALL SELECT 'compartir', 'Compartí una idea sostenible', 7
) AS seed
WHERE c.slug = 'siete-dias-conscientes'
ON DUPLICATE KEY UPDATE
  label = VALUES(label),
  position = VALUES(position);

