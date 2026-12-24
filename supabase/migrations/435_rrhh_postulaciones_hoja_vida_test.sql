-- 435 · Enlace público de hoja de vida + test por cargo (postulaciones RRHH)
--
-- Luis (24-12-2026): «Prepara todo para mandar después un link a los empleados y hagan
-- su hoja de vida y test. Los test deben ser de acuerdo al cargo que pretenden.»
--
-- Tablas:
--   rrhh_postulacion_enlaces  enlaces con token (general o por cargo)
--   rrhh_test_preguntas       banco de preguntas editable por RRHH, por familia de cargo
--   rrhh_postulaciones        hojas de vida y resultados del test recibidos
--   rrhh_postulacion_intentos registro para límite anti-spam
--
-- Seguridad: RLS activo, sin acceso para anon. Todo lo público pasa por las rutas
-- /api/postulacion/* del servidor (service role) que validan el token del enlace.
-- El personal autenticado con permiso equipo.gestionar lee y edita.
--
-- Idempotente. Defensivo en Preview vacío.

create table if not exists public.rrhh_postulacion_enlaces (
  id uuid primary key default gen_random_uuid(),
  token text not null unique,
  tipo text not null default 'general' check (tipo in ('general', 'cargo')),
  cargo_codigo text,
  etiqueta text,
  activo boolean not null default true,
  usos integer not null default 0,
  created_by uuid,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);

create table if not exists public.rrhh_test_preguntas (
  id uuid primary key default gen_random_uuid(),
  familia text not null,
  categoria text not null default 'tecnica' check (categoria in ('tecnica', 'seguridad', 'actitud')),
  enunciado text not null,
  opciones jsonb not null,
  correcta smallint not null default 0,
  orden integer not null default 0,
  activa boolean not null default true,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);

create table if not exists public.rrhh_postulaciones (
  id uuid primary key default gen_random_uuid(),
  enlace_id uuid references public.rrhh_postulacion_enlaces (id) on delete set null,
  cedula text not null,
  cedula_digitos text not null,
  nombre_completo text not null,
  telefono text,
  email text,
  cargo_codigo text not null,
  cargo_nombre text not null,
  familia text not null,
  hoja_vida jsonb not null default '{}'::jsonb,
  respuestas jsonb not null default '[]'::jsonb,
  puntaje integer not null default 0,
  puntaje_max integer not null default 0,
  porcentaje numeric(5,2) not null default 0,
  detalle_puntaje jsonb not null default '{}'::jsonb,
  estado text not null default 'recibida'
    check (estado in ('recibida', 'aprobada', 'registrada', 'vinculada', 'rechazada')),
  empleado_id uuid,
  empleado_existente_id uuid,
  archivos jsonb not null default '[]'::jsonb,
  ip_hash text,
  nota_rrhh text,
  revisado_por uuid,
  revisado_at timestamptz,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);

create table if not exists public.rrhh_postulacion_intentos (
  id bigserial primary key,
  ip_hash text not null,
  accion text not null,
  created_at timestamptz not null default now()
);

create index if not exists idx_rrhh_postulaciones_estado on public.rrhh_postulaciones (estado, created_at desc);
create index if not exists idx_rrhh_postulaciones_cedula on public.rrhh_postulaciones (cedula_digitos);
create index if not exists idx_rrhh_test_preguntas_familia on public.rrhh_test_preguntas (familia, activa, orden);
create index if not exists idx_rrhh_postulacion_intentos on public.rrhh_postulacion_intentos (ip_hash, accion, created_at desc);

-- FK a ci_empleados solo si existe (Preview vacío)
do $$
begin
  if to_regclass('public.ci_empleados') is not null then
    if not exists (select 1 from pg_constraint where conname = 'rrhh_postulaciones_empleado_fkey') then
      alter table public.rrhh_postulaciones
        add constraint rrhh_postulaciones_empleado_fkey
        foreign key (empleado_id) references public.ci_empleados (id) on delete set null;
    end if;
    if not exists (select 1 from pg_constraint where conname = 'rrhh_postulaciones_existente_fkey') then
      alter table public.rrhh_postulaciones
        add constraint rrhh_postulaciones_existente_fkey
        foreign key (empleado_existente_id) references public.ci_empleados (id) on delete set null;
    end if;
  end if;
end $$;

-- ── RLS ──────────────────────────────────────────────────────────────────
-- Sin políticas: anon y authenticated no leen ni escriben nada directamente.
-- Solo el servidor (service role) accede, desde /api/postulacion/* (público, con token)
-- y /api/rrhh/postulaciones/* (con permiso equipo.gestionar).
do $$
declare
  t text;
begin
  foreach t in array array['rrhh_postulacion_enlaces', 'rrhh_test_preguntas', 'rrhh_postulaciones', 'rrhh_postulacion_intentos'] loop
    execute format('alter table public.%I enable row level security', t);
    execute format('revoke all on public.%I from anon', t);
    execute format('revoke all on public.%I from authenticated', t);
    execute format('revoke all on public.%I from public', t);
    execute format('grant select, insert, update, delete on public.%I to service_role', t);
  end loop;
  execute 'revoke all on sequence public.rrhh_postulacion_intentos_id_seq from anon, authenticated, public';
  execute 'grant usage, select on sequence public.rrhh_postulacion_intentos_id_seq to service_role';
end $$;

comment on table public.rrhh_postulaciones is
  'Hojas de vida y tests por cargo recibidos por el enlace público /postulacion/<token>.';

-- Banco inicial: 200 preguntas (10 por familia de cargo). Solo se siembra si la tabla está vacía,
-- para no pisar lo que RRHH haya editado.
insert into public.rrhh_test_preguntas (familia, categoria, enunciado, opciones, correcta, orden)
select v.* from (values
  ('ayudante', 'tecnica', '¿Cuál es la proporción más usada para preparar un mortero de pega de bloques?', '["1 parte de cemento por 4 a 6 de arena","Solo cemento y agua","1 parte de cemento por 20 de arena","Solo cal y agua"]'::jsonb, 0, 1),
  ('ayudante', 'tecnica', '¿Para qué sirve una carretilla en la obra?', '["Mezclar pintura únicamente","Transportar materiales dentro de la obra","Medir niveles","Cortar cabillas"]'::jsonb, 1, 2),
  ('ayudante', 'tecnica', '¿Qué herramienta se usa para verificar que una pared quede vertical?', '["La segueta","La llana de goma","La plomada o el nivel","El metro de tela"]'::jsonb, 2, 3),
  ('ayudante', 'tecnica', 'Antes de vaciar concreto, ¿qué se debe hacer con el encofrado?', '["Mojarlo con aceite de motor usado","Quitarle los puntales","Nada, se vacía directamente","Revisar que esté firme, limpio y bien apuntalado"]'::jsonb, 3, 4),
  ('ayudante', 'tecnica', '¿Qué significa «curar» el concreto?', '["Mantenerlo húmedo varios días para que alcance su resistencia","Pintarlo","Secarlo con fuego","Pulirlo con lija"]'::jsonb, 0, 5),
  ('ayudante', 'seguridad', '¿Qué equipo de protección personal es obligatorio en una obra?', '["Gorra y sandalias","Casco, botas de seguridad y chaleco","Solo guantes de tela","Ninguno si el trabajo es corto"]'::jsonb, 1, 6),
  ('ayudante', 'seguridad', 'Si ves un cable eléctrico pelado en la zona de trabajo, ¿qué haces?', '["Lo mueves con la mano","Lo cubres con arena","No lo tocas y avisas de inmediato al responsable","Sigues trabajando normalmente"]'::jsonb, 2, 7),
  ('ayudante', 'seguridad', 'Al levantar un saco de cemento, ¿cuál es la forma correcta?', '["Doblar la espalda con las piernas rectas","Levantarlo de un tirón","Cargarlo sobre la cabeza sin apoyo","Doblar las rodillas y mantener la espalda recta"]'::jsonb, 3, 8),
  ('ayudante', 'actitud', 'Si no sabes cómo hacer una tarea que te asignaron, ¿qué haces?', '["Pregunto al encargado antes de empezar","La hago como yo crea mejor","No la hago y no digo nada","Le pido a otro que la haga por mí"]'::jsonb, 0, 9),
  ('ayudante', 'actitud', '¿Qué haces si vas a llegar tarde al trabajo?', '["No aviso y llego cuando pueda","Aviso con anticipación al encargado","Aviso al día siguiente","Le pido a un compañero que marque por mí"]'::jsonb, 1, 10),
  ('albanil', 'tecnica', '¿Qué herramienta se usa para comprobar el nivel horizontal de una hilada de bloques?', '["La plomada sola","La escuadra de carpintero","El martillo de goma","El nivel de burbuja"]'::jsonb, 3, 1),
  ('albanil', 'tecnica', '¿Para qué se mojan los bloques antes de pegarlos?', '["Para que no absorban el agua del mortero y la pega sea mejor","Para que pesen más","Para limpiarles el polvo solamente","No se deben mojar nunca"]'::jsonb, 0, 2),
  ('albanil', 'tecnica', 'En un friso, ¿qué es «maestrear»?', '["Pintar la pared","Hacer guías o maestras para dejar la superficie plana","Picar el friso viejo","Colocar cerámica"]'::jsonb, 1, 3),
  ('albanil', 'tecnica', '¿Qué se usa para verificar la escuadra (90°) de un ambiente?', '["El nivel de manguera","La llana","La regla 3-4-5 o una escuadra","El cincel"]'::jsonb, 2, 4),
  ('albanil', 'tecnica', '¿Cuál es la función del rayado o puente de adherencia antes de frisar?', '["Decorar","Impermeabilizar","Nivelar el piso","Mejorar la adherencia del friso a la pared"]'::jsonb, 3, 5),
  ('albanil', 'seguridad', 'Al cortar bloques o cerámica con disco, ¿qué protección es indispensable?', '["Lentes de seguridad, guantes y mascarilla","Solo guantes de tela","Nada si el corte es rápido","Protector solar"]'::jsonb, 0, 6),
  ('albanil', 'seguridad', 'Para trabajar en un andamio, ¿qué debes verificar antes de subir?', '["Que sea alto","Que esté nivelado, firme, con barandas y tablones completos","Que tenga ruedas","Nada, si aguanta el peso basta"]'::jsonb, 1, 7),
  ('albanil', 'seguridad', '¿Qué haces con los restos de clavos y alambres en el piso de la obra?', '["Los dejo donde están","Los entierro bajo la arena","Los recojo y los desecho en el lugar indicado","Los boto por la ventana"]'::jsonb, 2, 8),
  ('albanil', 'actitud', 'Si notas que una pared quedó fuera de plomo, ¿qué haces?', '["La tapo con friso y no digo nada","Espero a que otro lo note","Sigo avanzando para terminar rápido","Lo informo y la corrijo antes de seguir"]'::jsonb, 3, 9),
  ('albanil', 'actitud', 'Un ayudante nuevo comete un error. ¿Cuál es la mejor reacción?', '["Le explico con calma cómo hacerlo bien","Lo regaño delante de todos","Lo ignoro","Le pido al encargado que lo despida"]'::jsonb, 0, 10),
  ('electricista', 'tecnica', 'En Venezuela, ¿cuál es la tensión monofásica residencial más común?', '["120 V","12 V","480 V","24 V"]'::jsonb, 0, 1),
  ('electricista', 'tecnica', '¿Qué instrumento se usa para medir tensión, corriente y resistencia?', '["El nivel","El multímetro","El calibrador","El tacómetro"]'::jsonb, 1, 2),
  ('electricista', 'tecnica', '¿De qué color es normalmente el conductor de puesta a tierra?', '["Negro","Rojo","Verde o verde con amarillo","Blanco"]'::jsonb, 2, 3),
  ('electricista', 'tecnica', '¿Cuál es la función de un breaker o interruptor termomagnético?', '["Aumentar el voltaje","Medir el consumo","Regular la iluminación","Proteger el circuito contra sobrecargas y cortocircuitos"]'::jsonb, 3, 4),
  ('electricista', 'tecnica', '¿Qué protección se usa para evitar electrocución por fugas de corriente a tierra?', '["El interruptor diferencial (GFCI / RCD)","Un fusible de mayor amperaje","Un transformador","Un capacitor"]'::jsonb, 0, 5),
  ('electricista', 'seguridad', 'Antes de trabajar en un circuito, ¿qué debes hacer primero?', '["Trabajar con guantes de tela","Desenergizar, bloquear y verificar ausencia de tensión","Pedir que alguien sostenga el cable","Bajar un poco el breaker"]'::jsonb, 1, 6),
  ('electricista', 'seguridad', '¿Qué tipo de escalera es más segura para trabajos eléctricos?', '["De aluminio","De hierro","De fibra de vidrio","Cualquiera sirve"]'::jsonb, 2, 7),
  ('electricista', 'seguridad', '¿Se puede trabajar en instalaciones eléctricas con las manos mojadas?', '["Sí, si uso guantes de tela","Sí, si el voltaje es 120 V","Solo de noche","No, nunca"]'::jsonb, 3, 8),
  ('electricista', 'actitud', 'Si el cliente pide una instalación que no cumple las normas de seguridad, ¿qué haces?', '["Le explico el riesgo y propongo hacerlo según la norma","La hago como pide sin decir nada","La hago y cobro más","Me voy sin explicar"]'::jsonb, 0, 9),
  ('electricista', 'actitud', 'Al terminar un trabajo, ¿qué haces con el área?', '["Me voy apenas termine","La dejo limpia, pruebo la instalación y explico el resultado","Dejo los restos para otro día","Solo pruebo si me lo piden"]'::jsonb, 1, 10),
  ('plomero', 'tecnica', '¿Qué cinta se usa para sellar las roscas de tuberías?', '["Cinta aislante eléctrica","Cinta de papel","Cinta doble faz","Cinta de teflón"]'::jsonb, 3, 1),
  ('plomero', 'tecnica', 'Para unir tuberías de PVC, ¿qué se utiliza?', '["Limpiador y pegamento solvente para PVC","Silicona común","Soldadura de estaño","Tornillos"]'::jsonb, 0, 2),
  ('plomero', 'tecnica', '¿Cuál es la función de un sifón en un lavamanos?', '["Aumentar la presión","Evitar que los malos olores del drenaje suban","Filtrar el agua potable","Calentar el agua"]'::jsonb, 1, 3),
  ('plomero', 'tecnica', '¿Qué pendiente mínima se recomienda en tuberías de aguas servidas?', '["0 %, deben ir totalmente horizontales","20 %","Alrededor de 1 a 2 %","No importa la pendiente"]'::jsonb, 2, 4),
  ('plomero', 'tecnica', '¿Con qué se hace la prueba de presión de una instalación de agua potable?', '["Con un multímetro","Con un nivel","Con una linterna","Con una bomba de prueba y manómetro"]'::jsonb, 3, 5),
  ('plomero', 'seguridad', 'Al soldar tuberías de cobre con soplete, ¿qué debes tener a mano?', '["Extintor y protección contra quemaduras","Un balde de gasolina","Guantes de tela","Nada especial"]'::jsonb, 0, 6),
  ('plomero', 'seguridad', 'Antes de reparar una tubería, ¿qué debes hacer?', '["Abrir todas las llaves","Cerrar la llave de paso y liberar la presión","Golpear la tubería","Nada"]'::jsonb, 1, 7),
  ('plomero', 'seguridad', 'Al trabajar en tanquillas o espacios confinados, ¿qué es lo más importante?', '["Entrar rápido para terminar antes","Usar solo linterna","Ventilar, medir gases y nunca entrar solo","Trabajar de noche"]'::jsonb, 2, 8),
  ('plomero', 'actitud', 'Si detectas una fuga oculta mientras trabajas, ¿qué haces?', '["La tapo para que no se vea","No digo nada","La dejo para después sin avisar","La informo al cliente o encargado y propongo la reparación"]'::jsonb, 3, 9),
  ('plomero', 'actitud', '¿Qué haces con las herramientas al terminar la jornada?', '["Las limpio, las guardo y reviso que estén completas","Las dejo donde trabajé","Las presto sin avisar","Las dejo a la intemperie"]'::jsonb, 0, 10),
  ('carpintero', 'tecnica', '¿Qué herramienta se usa para verificar ángulos de 90° en madera?', '["La plomada","El formón","La escuadra","El serrucho"]'::jsonb, 2, 1),
  ('carpintero', 'tecnica', '¿Para qué sirve un cepillo de carpintero?', '["Cortar clavos","Medir humedad","Taladrar","Alisar y nivelar la superficie de la madera"]'::jsonb, 3, 2),
  ('carpintero', 'tecnica', '¿Qué es un encofrado?', '["El molde donde se vacía el concreto","Un tipo de pintura","Una viga metálica","Un piso terminado"]'::jsonb, 0, 3),
  ('carpintero', 'tecnica', '¿Qué debes revisar en la madera antes de usarla en una estructura?', '["Solo el color","Que esté seca, derecha y sin grietas ni polilla","Solo el precio","Que sea liviana"]'::jsonb, 1, 4),
  ('carpintero', 'tecnica', '¿Qué unión es más resistente para un marco de madera?', '["Solo clavos pequeños","Cinta adhesiva","Espiga y caja (mortaja) bien ajustada y encolada","Grapas"]'::jsonb, 2, 5),
  ('carpintero', 'seguridad', 'Al usar una sierra circular, ¿qué protección es obligatoria?', '["Guantes de tela sueltos","Solo casco","Ninguna si tengo experiencia","Lentes, protección auditiva y nunca quitar el guarda"]'::jsonb, 3, 6),
  ('carpintero', 'seguridad', '¿Dónde se deben guardar los solventes y pegamentos inflamables?', '["En un lugar ventilado, lejos de chispas y fuentes de calor","Junto a la soldadora","Al sol","En cualquier lugar"]'::jsonb, 0, 7),
  ('carpintero', 'seguridad', '¿Qué haces con el aserrín acumulado en el taller?', '["Lo dejo acumular","Lo limpio con frecuencia porque es combustible","Lo uso para apoyar herramientas","Lo barro hacia un rincón"]'::jsonb, 1, 8),
  ('carpintero', 'actitud', 'Si te faltan materiales para terminar el trabajo, ¿qué haces?', '["Improviso con material inadecuado","Paro y espero sin avisar","Aviso a tiempo al encargado para que los consiga","Uso material de otra obra sin permiso"]'::jsonb, 2, 9),
  ('carpintero', 'actitud', '¿Cómo cuidas las herramientas eléctricas?', '["Las presto a cualquiera","Las dejo bajo la lluvia","Las fuerzo si no cortan","Reviso cables y discos, y las uso según las instrucciones"]'::jsonb, 3, 10),
  ('herrero', 'tecnica', '¿Qué proceso une metales fundiendo un electrodo o aporte?', '["El remachado","El atornillado","El doblado","La soldadura"]'::jsonb, 3, 1),
  ('herrero', 'tecnica', '¿Para qué sirve la amoladora o esmeril?', '["Cortar y desbastar metal","Soldar","Medir","Pintar"]'::jsonb, 0, 2),
  ('herrero', 'tecnica', 'En cabillas, ¿qué significa el «traslape»?', '["El diámetro de la cabilla","La longitud en que se superponen dos cabillas para dar continuidad","El doblez a 90°","La separación entre estribos"]'::jsonb, 1, 3),
  ('herrero', 'tecnica', '¿Qué herramienta se usa para doblar cabillas?', '["La segueta","El nivel","La grifa o dobladora","La llana"]'::jsonb, 2, 4),
  ('herrero', 'tecnica', '¿Por qué se limpia la escoria de un cordón de soldadura?', '["Para que brille","Para enfriarlo","No hace falta limpiarla","Para revisar la calidad del cordón y poder soldar encima"]'::jsonb, 3, 5),
  ('herrero', 'seguridad', 'Al soldar, ¿qué protección facial se debe usar?', '["Careta de soldar con el filtro adecuado","Lentes de sol","Una gorra","Nada, si cierro los ojos basta"]'::jsonb, 0, 6),
  ('herrero', 'seguridad', '¿Qué riesgo hay al soldar cerca de materiales inflamables?', '["Ninguno","Incendio por chispas y proyecciones","Solo ruido","Solo polvo"]'::jsonb, 1, 7),
  ('herrero', 'seguridad', 'Al cortar metal con disco, ¿qué debes verificar del disco?', '["Que sea el más barato","Que esté gastado","Que sea para metal, esté en buen estado y tenga la guarda","Nada"]'::jsonb, 2, 8),
  ('herrero', 'actitud', 'Si una soldadura te queda defectuosa, ¿qué haces?', '["La tapo con pintura","La dejo así","La cubro con masilla","La retiro y la rehago correctamente"]'::jsonb, 3, 9),
  ('herrero', 'actitud', '¿Qué haces si un compañero trabaja sin protección?', '["Le aviso del riesgo y, si sigue, informo al encargado","No es mi problema","Me burlo","Hago lo mismo"]'::jsonb, 0, 10),
  ('operador', 'tecnica', 'Antes de encender un equipo pesado, ¿qué revisión se hace?', '["Niveles de aceite, refrigerante, combustible, fugas y estado general","Solo el combustible","Solo las luces","Ninguna"]'::jsonb, 0, 1),
  ('operador', 'tecnica', '¿Qué indica una luz roja de presión de aceite en el tablero?', '["Que hay que acelerar","Detener el equipo y revisar, porque puede dañarse el motor","Que falta combustible","Que el equipo está listo"]'::jsonb, 1, 2),
  ('operador', 'tecnica', '¿Qué significa la capacidad de carga de un equipo de izaje?', '["El peso del equipo","La velocidad máxima","El peso máximo que puede levantar con seguridad","El tamaño de la cabina"]'::jsonb, 2, 3),
  ('operador', 'tecnica', 'Al operar cerca de una excavación, ¿qué precaución tomas?', '["Acercarme lo más posible","Trabajar solo de noche","No hace falta precaución","Mantener distancia del borde y respetar la señalización"]'::jsonb, 3, 4),
  ('operador', 'tecnica', '¿Para qué sirve el horómetro?', '["Registrar las horas de trabajo del equipo","Medir la velocidad","Medir la presión","Medir la temperatura"]'::jsonb, 0, 5),
  ('operador', 'seguridad', '¿Quién debe guiar al operador cuando la visibilidad es limitada?', '["Nadie","Un señalero o paletero designado","Cualquier persona que pase","El operador se guía solo"]'::jsonb, 1, 6),
  ('operador', 'seguridad', 'Al bajar del equipo, ¿cómo se hace de forma segura?', '["Saltando","De espaldas al equipo","Usando los tres puntos de apoyo, de frente al equipo","Con las manos ocupadas"]'::jsonb, 2, 7),
  ('operador', 'seguridad', '¿Qué haces si hay personas dentro del radio de giro del equipo?', '["Toco la bocina y sigo","Acelero para terminar antes","Sigo si no me miran","Detengo la maniobra hasta que se retiren"]'::jsonb, 3, 8),
  ('operador', 'actitud', 'Si el equipo presenta una falla, ¿qué haces?', '["Lo detengo y reporto la falla al encargado","Sigo trabajando hasta que se dañe","Lo reparo sin autorización","Se lo paso a otro operador sin avisar"]'::jsonb, 0, 9),
  ('operador', 'actitud', '¿Puedes operar un equipo bajo efectos del alcohol?', '["Sí, si es poco","No, nunca","Solo en horas de la mañana","Solo si nadie me ve"]'::jsonb, 1, 10),
  ('chofer', 'tecnica', 'Antes de salir con el vehículo, ¿qué debes revisar?', '["Solo el combustible","Solo la radio","Frenos, luces, cauchos, niveles y documentos","Nada"]'::jsonb, 2, 1),
  ('chofer', 'tecnica', '¿Qué documento autoriza a conducir un vehículo de carga?', '["La cédula solamente","El carnet de la empresa","Ninguno","La licencia del grado correspondiente vigente"]'::jsonb, 3, 2),
  ('chofer', 'tecnica', '¿Cómo se debe asegurar la carga en un camión?', '["Bien distribuida, amarrada y dentro de la capacidad","Suelta si el viaje es corto","Solo en la parte trasera","No hace falta asegurarla"]'::jsonb, 0, 3),
  ('chofer', 'tecnica', 'En una bajada larga, ¿cómo se controla mejor la velocidad?', '["Pisando el embrague todo el tiempo","Usando una marcha baja y el freno de motor","En neutro","Apagando el motor"]'::jsonb, 1, 4),
  ('chofer', 'tecnica', '¿Qué distancia de seguimiento se recomienda con un vehículo cargado?', '["Menor, porque es más pesado","La misma siempre","Mayor que la normal, porque frena más lento","Pegarse al vehículo de adelante"]'::jsonb, 2, 5),
  ('chofer', 'seguridad', '¿Es obligatorio el cinturón de seguridad?', '["Solo en carretera","Solo si hay fiscalización","No","Sí, siempre, para el conductor y los pasajeros"]'::jsonb, 3, 6),
  ('chofer', 'seguridad', '¿Qué haces si sientes sueño mientras conduces?', '["Me detengo en un lugar seguro y descanso","Abro la ventana y sigo","Subo la velocidad para llegar antes","Tomo café y sigo sin parar"]'::jsonb, 0, 7),
  ('chofer', 'seguridad', 'Al retroceder en una obra, ¿qué precaución tomas?', '["Retroceder rápido","Pedir apoyo de un señalero y revisar los espejos","Tocar la bocina una vez y seguir","Mirar solo un espejo"]'::jsonb, 1, 8),
  ('chofer', 'actitud', 'Si tienes un incidente de tránsito, ¿qué haces?', '["Me voy del lugar","Lo oculto","Aseguro la zona y aviso de inmediato a la empresa","Culpo a otro"]'::jsonb, 2, 9),
  ('chofer', 'actitud', '¿Usas el vehículo de la empresa para asuntos personales?', '["Sí, cuando quiera","Sí, los fines de semana","Sí, si no hay gasolina que pagar","No, solo con autorización"]'::jsonb, 3, 10),
  ('maestro_obra', 'tecnica', '¿Qué documento indica las medidas y detalles de una construcción?', '["Los planos","La factura","El contrato laboral","La nómina"]'::jsonb, 0, 1),
  ('maestro_obra', 'tecnica', '¿Para qué sirve un cronograma de obra?', '["Calcular salarios","Planificar y controlar las actividades y sus tiempos","Comprar materiales únicamente","Registrar asistencia"]'::jsonb, 1, 2),
  ('maestro_obra', 'tecnica', '¿Qué se revisa antes de vaciar una losa?', '["Solo el color del concreto","Solo la hora","Armaduras, encofrado, instalaciones embebidas, niveles y limpieza","Nada"]'::jsonb, 2, 3),
  ('maestro_obra', 'tecnica', '¿Cómo se calcula la cantidad de bloques de una pared?', '["Por el peso de la pared","Por el número de obreros","A ojo","Multiplicando largo por alto y dividiendo entre el área de un bloque, más desperdicio"]'::jsonb, 3, 4),
  ('maestro_obra', 'tecnica', '¿Qué es una cubicación?', '["El cálculo de cantidades de obra","Un tipo de bloque","Una prueba de concreto","Un plano eléctrico"]'::jsonb, 0, 5),
  ('maestro_obra', 'seguridad', '¿Quién es responsable de que el personal use los equipos de protección?', '["Solo cada trabajador","El supervisor o maestro de obra, junto con cada trabajador","Nadie","El vigilante"]'::jsonb, 1, 6),
  ('maestro_obra', 'seguridad', '¿Qué se hace ante un accidente en la obra?', '["Seguir trabajando","Ocultarlo","Atender al lesionado, avisar y reportar el accidente","Esperar al día siguiente"]'::jsonb, 2, 7),
  ('maestro_obra', 'seguridad', '¿Qué debe haber en la obra para emergencias?', '["Solo agua potable","Solo un teléfono","Nada obligatorio","Botiquín, extintor y rutas de evacuación señalizadas"]'::jsonb, 3, 8),
  ('maestro_obra', 'actitud', 'Si un obrero no rinde, ¿cómo actúas?', '["Hablo con él, identifico la causa y le doy instrucciones claras","Lo insulto","Lo ignoro","Le bajo el trabajo sin hablar"]'::jsonb, 0, 9),
  ('maestro_obra', 'actitud', '¿Cómo informas el avance de la obra?', '["Solo cuando hay buenas noticias","Con reportes claros y veraces, aunque haya retrasos","No informo","Exagero el avance"]'::jsonb, 1, 10),
  ('pintor', 'tecnica', '¿Para qué se lija una superficie antes de pintar?', '["Para cambiar el color","Para mojarla","Para eliminar imperfecciones y mejorar la adherencia","No hace falta"]'::jsonb, 2, 1),
  ('pintor', 'tecnica', '¿Qué se aplica antes de la pintura para sellar la superficie?', '["El barniz final","El thinner puro","La pasta profesional al final","El fondo o sellador"]'::jsonb, 3, 2),
  ('pintor', 'tecnica', '¿Qué se usa para diluir pintura de caucho?', '["Agua, según indique el fabricante","Gasolina","Aceite","Thinner siempre"]'::jsonb, 0, 3),
  ('pintor', 'tecnica', 'En impermeabilización, ¿por qué se respetan los tiempos de secado entre capas?', '["Para ahorrar material","Para que cada capa cure y el sistema funcione","Para cambiar de color","No importa"]'::jsonb, 1, 4),
  ('pintor', 'tecnica', '¿Qué se hace con las grietas antes de impermeabilizar?', '["Se pintan encima","Se agrandan","Se reparan y sellan","Se dejan igual"]'::jsonb, 2, 5),
  ('pintor', 'seguridad', 'Al pintar en espacios cerrados con solventes, ¿qué se necesita?', '["Cerrar puertas y ventanas","Trabajar rápido sin protección","Encender fuego para secar","Buena ventilación y mascarilla adecuada"]'::jsonb, 3, 6),
  ('pintor', 'seguridad', 'Al trabajar en altura para pintar fachadas, ¿qué se usa?', '["Arnés y línea de vida, o andamio seguro","Una escalera apoyada sin sujetar","Nada","Una cuerda cualquiera"]'::jsonb, 0, 7),
  ('pintor', 'seguridad', '¿Cómo se desechan los restos de pintura y solventes?', '["Por el drenaje","Según las indicaciones, sin verterlos en drenajes","En la tierra","Quemándolos"]'::jsonb, 1, 8),
  ('pintor', 'actitud', 'Si ves una mancha o falla en la pintura terminada, ¿qué haces?', '["La dejo si no se nota mucho","Culpo al material","La corrijo antes de entregar","Espero que el cliente la vea"]'::jsonb, 2, 9),
  ('pintor', 'actitud', '¿Cómo proteges los muebles y pisos del cliente?', '["No hace falta","Los muevo después de pintar","Los limpio al final si se manchan","Los cubro con plástico o papel antes de empezar"]'::jsonb, 3, 10),
  ('vigilante', 'tecnica', '¿Cuál es la función principal de un vigilante?', '["Hacer trabajos de obra","Proteger personas, bienes e instalaciones y reportar novedades","Cobrar a los clientes","Manejar la nómina"]'::jsonb, 1, 1),
  ('vigilante', 'tecnica', '¿Qué se registra en el libro de novedades?', '["Solo los nombres de los obreros","Nada","Entradas, salidas, incidentes y hechos relevantes del turno","Solo el clima"]'::jsonb, 2, 2),
  ('vigilante', 'tecnica', 'Si llega una persona desconocida a la obra, ¿qué haces?', '["La dejo pasar sin preguntar","La ignoro","La acompaño a donde quiera","Le pido identificación, verifico con el responsable y registro su ingreso"]'::jsonb, 3, 3),
  ('vigilante', 'tecnica', '¿Qué haces al recibir el turno?', '["Reviso el libro de novedades y hago un recorrido de verificación","Me voy directo a descansar","Firmo y me siento","Espero a que pase algo"]'::jsonb, 0, 4),
  ('vigilante', 'tecnica', 'Al controlar la salida de materiales, ¿qué verificas?', '["Solo que el camión sea grande","La autorización o nota de salida y que coincida con lo que sale","Nada","Solo la hora"]'::jsonb, 1, 5),
  ('vigilante', 'seguridad', 'Ante un incendio, ¿qué haces primero?', '["Intentar apagarlo solo sin avisar","Salir sin decir nada","Dar la alarma, avisar a emergencias y evacuar","Grabarlo con el teléfono"]'::jsonb, 2, 6),
  ('vigilante', 'seguridad', 'Si detectas un robo en curso, ¿qué haces?', '["Enfrento solo a los ladrones","Me escondo y no aviso","Espero al cambio de turno","No me expongo, aviso a las autoridades y al responsable"]'::jsonb, 3, 7),
  ('vigilante', 'seguridad', '¿Puedes abandonar el puesto antes de que llegue el relevo?', '["No, debo esperar el relevo","Sí, si terminó mi hora","Sí, si no hay nadie","Sí, avisando después"]'::jsonb, 0, 8),
  ('vigilante', 'actitud', '¿Qué haces si un conocido te pide entrar sin autorización?', '["Lo dejo pasar","Aplico las mismas reglas que para cualquier persona","Lo dejo pasar si me trae algo","Le pido que vuelva de noche"]'::jsonb, 1, 9),
  ('vigilante', 'actitud', '¿Está permitido dormir durante el turno de vigilancia?', '["Sí, si no pasa nada","Sí, después de medianoche","No, debo mantenerme alerta","Sí, por turnos con otro vigilante"]'::jsonb, 2, 10),
  ('deposito', 'tecnica', '¿Para qué sirve una nota de entrega o requisición?', '["Para registrar y autorizar la salida o entrega de materiales","Para pagar salarios","Para medir materiales","Para hacer planos"]'::jsonb, 0, 1),
  ('deposito', 'tecnica', '¿Qué es un inventario físico?', '["Una lista de precios","El conteo real de los materiales existentes","Un pedido de compra","Un reporte de asistencia"]'::jsonb, 1, 2),
  ('deposito', 'tecnica', '¿Cómo se deben almacenar los sacos de cemento?', '["Directamente en el suelo","A la intemperie","Sobre paletas, protegidos de la humedad y separados de la pared","Junto al agua"]'::jsonb, 2, 3),
  ('deposito', 'tecnica', '¿Qué significa PEPS en el manejo de inventario?', '["Precio especial por salida","Pedido especial para stock","Producto entregado por salida","Primero en entrar, primero en salir"]'::jsonb, 3, 4),
  ('deposito', 'tecnica', 'Si el conteo no coincide con el sistema, ¿qué haces?', '["Reviso, recuento y reporto la diferencia","Ajusto el sistema sin avisar","No hago nada","Lo anoto en un papel y lo boto"]'::jsonb, 0, 5),
  ('deposito', 'seguridad', '¿Cómo se deben almacenar materiales pesados en estantes?', '["Los más pesados arriba","Los más pesados abajo y sin sobrecargar","Apilados sin orden","En cualquier lugar"]'::jsonb, 1, 6),
  ('deposito', 'seguridad', '¿Dónde se guardan los productos químicos e inflamables?', '["Junto a los alimentos","Al sol","En un área ventilada, señalizada y separada","Cerca de la soldadura"]'::jsonb, 2, 7),
  ('deposito', 'seguridad', 'Al mover cargas pesadas en el depósito, ¿qué usas?', '["Solo la fuerza de la espalda","Nada","Una carretilla dañada","Ayuda mecánica o de compañeros y protección lumbar si aplica"]'::jsonb, 3, 8),
  ('deposito', 'actitud', 'Si alguien pide material sin autorización, ¿qué haces?', '["No lo entrego y consulto al responsable","Se lo entrego","Se lo entrego si es amigo","Lo dejo que lo tome"]'::jsonb, 0, 9),
  ('deposito', 'actitud', '¿Cómo mantienes el depósito?', '["Como quede al final del día","Ordenado, limpio y con los materiales identificados","Solo ordeno cuando hay visita","Solo la entrada"]'::jsonb, 1, 10),
  ('mecanico', 'tecnica', '¿Qué indica el nivel bajo de aceite en un motor?', '["Riesgo de daño por falta de lubricación","Que el motor está frío","Que sobra combustible","Nada importante"]'::jsonb, 0, 1),
  ('mecanico', 'tecnica', '¿Qué herramienta se usa para apretar tornillos con un torque específico?', '["La llave de impacto siempre","El torquímetro","El alicate","El martillo"]'::jsonb, 1, 2),
  ('mecanico', 'tecnica', '¿Para qué sirve el filtro de aire?', '["Enfriar el aceite","Filtrar el combustible","Evitar que entre polvo al motor","Limpiar el escape"]'::jsonb, 2, 3),
  ('mecanico', 'tecnica', '¿Qué mantenimiento se hace con más frecuencia en un equipo?', '["Pintura","Cambio de cabina","Cambio de cauchos cada semana","Cambio de aceite y filtros según horas de trabajo"]'::jsonb, 3, 4),
  ('mecanico', 'tecnica', '¿Qué revisas si un sistema hidráulico pierde fuerza?', '["Nivel y fugas de aceite hidráulico, mangueras y bomba","La batería","Las luces","El asiento"]'::jsonb, 0, 5),
  ('mecanico', 'seguridad', '¿Cómo se asegura un equipo levantado con gato?', '["Con bloques de madera cualquiera","Con soportes o burros de seguridad","Con el gato solo","Con cauchos"]'::jsonb, 1, 6),
  ('mecanico', 'seguridad', 'Al trabajar con baterías, ¿qué precaución tomas?', '["Fumar cerca","Hacer puente con herramientas encima","Evitar chispas y usar protección ocular","Golpearlas"]'::jsonb, 2, 7),
  ('mecanico', 'seguridad', '¿Qué haces con el aceite usado?', '["Lo boto en el suelo","Lo boto por el drenaje","Lo quemo","Lo recojo en envases y lo dispongo según las normas"]'::jsonb, 3, 8),
  ('mecanico', 'actitud', 'Si no tienes el repuesto correcto, ¿qué haces?', '["Informo y espero el repuesto adecuado","Uso uno parecido sin avisar","Improviso con alambre","Entrego el equipo como si estuviera bien"]'::jsonb, 0, 9),
  ('mecanico', 'actitud', '¿Cómo registras el mantenimiento realizado?', '["No lo registro","En la hoja o registro del equipo, con fecha y trabajos hechos","Lo recuerdo de memoria","Solo si me preguntan"]'::jsonb, 1, 10),
  ('domotica', 'tecnica', '¿Qué es un sistema domótico?', '["Un sistema que automatiza y controla funciones de una vivienda","Un sistema de contabilidad","Un tipo de cable","Un programa de nómina"]'::jsonb, 0, 1),
  ('domotica', 'tecnica', '¿Qué protocolo inalámbrico de bajo consumo es común en domótica?', '["HDMI","Zigbee","VGA","RS-232 solamente"]'::jsonb, 1, 2),
  ('domotica', 'tecnica', '¿Qué dispositivo permite controlar luces desde el teléfono?', '["Un breaker común","Un tomacorriente normal","Un interruptor o relé inteligente conectado a la red","Un bombillo incandescente"]'::jsonb, 2, 3),
  ('domotica', 'tecnica', '¿Qué diferencia hay entre una dirección IP fija y una dinámica?', '["No hay diferencia","La fija es más lenta","La dinámica es siempre pública","La fija no cambia; la dinámica la asigna el DHCP y puede cambiar"]'::jsonb, 3, 4),
  ('domotica', 'tecnica', '¿Para qué sirve un sensor de presencia?', '["Detectar movimiento o presencia para activar luces, alarmas u otros equipos","Medir el voltaje","Aumentar la señal WiFi","Grabar audio siempre"]'::jsonb, 0, 5),
  ('domotica', 'seguridad', 'Antes de instalar un módulo detrás de un interruptor, ¿qué haces?', '["Trabajo con el circuito energizado","Corto la energía y verifico ausencia de tensión","Uso guantes de tela","Pido que alguien sostenga el cable"]'::jsonb, 1, 6),
  ('domotica', 'seguridad', '¿Qué recomendación de seguridad aplica a dispositivos conectados a internet?', '["Dejar la contraseña de fábrica","Compartir la contraseña con todos","Cambiar las contraseñas por defecto y mantener el firmware actualizado","Desactivar las actualizaciones"]'::jsonb, 2, 7),
  ('domotica', 'seguridad', 'Al trabajar en altura para instalar equipos, ¿qué usas?', '["Una silla","Una mesa con ruedas","Nada","Escalera estable y, si aplica, protección contra caídas"]'::jsonb, 3, 8),
  ('domotica', 'actitud', 'Al entregar una instalación al cliente, ¿qué haces?', '["Pruebo todo con el cliente y le explico cómo usarlo","Me voy apenas funcione","Le dejo un manual sin explicar","Solo pruebo lo principal"]'::jsonb, 0, 9),
  ('domotica', 'actitud', 'Si algo no funciona después de la instalación, ¿qué haces?', '["Digo que es culpa del cliente","Reviso, identifico la causa y lo soluciono o lo reporto","No contesto","Cambio todo sin revisar"]'::jsonb, 1, 10),
  ('cctv', 'tecnica', '¿Qué significa CCTV?', '["Circuito cerrado de televisión","Central de control de tráfico vehicular","Cable coaxial de televisión","Control central de tensión"]'::jsonb, 0, 1),
  ('cctv', 'tecnica', '¿Qué equipo graba las imágenes de cámaras IP?', '["El DVR solo analógico","El NVR","El router","El switch sin disco"]'::jsonb, 1, 2),
  ('cctv', 'tecnica', '¿Qué ventaja tiene PoE?', '["Aumenta la resolución","Reduce el precio","Alimenta la cámara y transmite datos por el mismo cable de red","Graba sin disco"]'::jsonb, 2, 3),
  ('cctv', 'tecnica', '¿Qué resolución corresponde a una cámara de 2 megapíxeles aproximadamente?', '["480p","4K","720 × 480","1080p (Full HD)"]'::jsonb, 3, 4),
  ('cctv', 'tecnica', '¿Dónde conviene colocar una cámara para identificar rostros?', '["A una altura y ángulo que capture la cara, con buena iluminación","Muy alta apuntando al cielo","Contra el sol directo","Detrás de un vidrio reflejante"]'::jsonb, 0, 5),
  ('cctv', 'seguridad', 'Al instalar cámaras en postes o fachadas, ¿qué protección usas?', '["Solo casco","Arnés, casco y escalera asegurada","Nada si es rápido","Guantes de tela"]'::jsonb, 1, 6),
  ('cctv', 'seguridad', 'Al trabajar cerca de líneas eléctricas, ¿qué debes hacer?', '["Tocarlas con cuidado","Usar escalera metálica","Mantener distancia segura y coordinar el corte de energía si hace falta","Trabajar bajo la lluvia"]'::jsonb, 2, 7),
  ('cctv', 'seguridad', '¿Cómo se protege el acceso a las grabaciones?', '["Con la contraseña de fábrica","Compartiendo el acceso con todos","Sin contraseña","Con usuarios y contraseñas seguras, solo para personal autorizado"]'::jsonb, 3, 8),
  ('cctv', 'actitud', 'Si un cliente pide apuntar una cámara hacia la propiedad privada del vecino, ¿qué haces?', '["Le explico que debe respetar la privacidad y propongo otra ubicación","La instalo sin decir nada","La instalo y cobro más","Me niego sin explicar"]'::jsonb, 0, 9),
  ('cctv', 'actitud', '¿Qué haces al terminar la instalación?', '["Me voy sin probar","Verifico todas las cámaras, la grabación y el acceso remoto con el cliente","Pruebo solo una cámara","Dejo que el cliente pruebe después"]'::jsonb, 1, 10),
  ('alarmas', 'tecnica', '¿Qué sensor detecta la apertura de una puerta o ventana?', '["El sensor de humo","El detector de movimiento PIR","La sirena","El contacto magnético"]'::jsonb, 3, 1),
  ('alarmas', 'tecnica', '¿Qué detecta un sensor PIR?', '["Movimiento de cuerpos que emiten calor","La apertura de puertas","El humo","La rotura de vidrios únicamente"]'::jsonb, 0, 2),
  ('alarmas', 'tecnica', '¿Para qué sirve la zona de entrada/salida en una alarma?', '["Activar la sirena de inmediato","Dar tiempo para salir al armar y entrar antes de que suene","Apagar el sistema","Grabar video"]'::jsonb, 1, 3),
  ('alarmas', 'tecnica', '¿Qué función cumple la batería de respaldo de un panel de alarma?', '["Aumentar el volumen","Mejorar la señal","Mantener el sistema funcionando si se va la electricidad","Cargar los sensores"]'::jsonb, 2, 4),
  ('alarmas', 'tecnica', '¿Qué es un tamper?', '["Un tipo de sirena","Un control remoto","Un cable de red","Un interruptor que detecta la manipulación o apertura de un equipo"]'::jsonb, 3, 5),
  ('alarmas', 'seguridad', 'Antes de cablear una alarma, ¿qué verificas?', '["Que no haya cables eléctricos energizados en el recorrido","Nada","Que el cable sea barato","Que sea de día"]'::jsonb, 0, 6),
  ('alarmas', 'seguridad', 'Al instalar una sirena exterior en altura, ¿qué usas?', '["Una silla","Escalera asegurada y protección contra caídas","Me subo a la reja","Nada"]'::jsonb, 1, 7),
  ('alarmas', 'seguridad', '¿Qué se hace con los códigos de instalador y de usuario?', '["Se dejan los de fábrica","Se escriben en la puerta","Se configuran seguros y se entregan solo al responsable","Se comparten con todos"]'::jsonb, 2, 8),
  ('alarmas', 'actitud', 'Si una alarma da falsas alarmas repetidas, ¿qué haces?', '["La desconecto","Le digo al cliente que es normal","Bajo el volumen de la sirena","Reviso sensores, ubicación y configuración hasta corregirlo"]'::jsonb, 3, 9),
  ('alarmas', 'actitud', '¿Qué haces con la información de seguridad del cliente?', '["La mantengo confidencial","La comento con otros clientes","La publico","La comparto con conocidos"]'::jsonb, 0, 10),
  ('redes', 'tecnica', '¿Qué cable se usa comúnmente para redes Ethernet?', '["Cable coaxial de TV","Cable UTP categoría 5e o 6","Cable dúplex eléctrico","Fibra óptica siempre"]'::jsonb, 1, 1),
  ('redes', 'tecnica', '¿Qué norma de ponchado es la más usada en conectores RJ45?', '["T568Z","RS-485","T568B","RJ11"]'::jsonb, 2, 2),
  ('redes', 'tecnica', '¿Qué equipo conecta varios dispositivos en una red local?', '["El módem solamente","La impresora","El UPS","El switch"]'::jsonb, 3, 3),
  ('redes', 'tecnica', '¿Qué herramienta se usa para verificar la continuidad y el orden de un cable de red?', '["El probador de cables (tester)","El multímetro de alta tensión","El nivel","El amperímetro"]'::jsonb, 0, 4),
  ('redes', 'tecnica', '¿Qué significa que una red WiFi tenga poca cobertura en un área?', '["Que hay demasiada velocidad","Que la señal llega débil o no llega","Que el cable está ponchado","Que el switch está apagado"]'::jsonb, 1, 5),
  ('redes', 'seguridad', 'Al tender cableado por techos, ¿qué precaución tomas?', '["Caminar sobre el cielo raso","Trabajar sin luz","Revisar que no haya cables eléctricos dañados y pisar solo superficies firmes","Nada"]'::jsonb, 2, 6),
  ('redes', 'seguridad', 'Al usar escaleras para instalar puntos de red, ¿qué verificas?', '["Que sea liviana","Que sea metálica cerca de electricidad","Nada","Que esté estable, abierta y asegurada"]'::jsonb, 3, 7),
  ('redes', 'seguridad', '¿Cómo se protege un rack o router de la empresa?', '["Con contraseñas seguras y acceso restringido","Con la clave de fábrica","Dejándolo abierto","Compartiendo la clave"]'::jsonb, 0, 8),
  ('redes', 'actitud', 'Si un trabajo de cableado queda desordenado, ¿qué haces?', '["Lo dejo así si funciona","Ordeno, etiqueto los cables y dejo todo identificado","Lo tapo","Le pido al cliente que lo ordene"]'::jsonb, 1, 9),
  ('redes', 'actitud', 'Si no logras resolver una falla de red, ¿qué haces?', '["Digo que ya quedó","Cambio equipos sin autorización","Documento lo revisado y pido apoyo al responsable","Me voy sin avisar"]'::jsonb, 2, 10),
  ('administracion', 'tecnica', '¿Qué documento respalda una compra o gasto de la empresa?', '["La nómina","El currículum","La factura","El plano"]'::jsonb, 2, 1),
  ('administracion', 'tecnica', 'En una hoja de cálculo, ¿qué función suma un rango de celdas?', '["CONTAR","PROMEDIO","BUSCARV","SUMA"]'::jsonb, 3, 2),
  ('administracion', 'tecnica', '¿Qué es una conciliación bancaria?', '["Comparar los registros de la empresa con el estado de cuenta del banco","Pagar la nómina","Hacer un presupuesto","Cobrar una factura"]'::jsonb, 0, 3),
  ('administracion', 'tecnica', '¿Qué es una cuenta por pagar?', '["Un ingreso","Una deuda de la empresa con un proveedor","Un préstamo a un cliente","Un inventario"]'::jsonb, 1, 4),
  ('administracion', 'tecnica', '¿Para qué sirve archivar los documentos por fecha y tipo?', '["Para ocupar espacio","Para decorar","Para encontrarlos rápido y mantener el control","No sirve"]'::jsonb, 2, 5),
  ('administracion', 'seguridad', '¿Qué haces si ves un cable suelto o un derrame en la oficina?', '["Lo ignoro","Lo tapo","Espero a que otro lo vea","Lo reporto o lo corrijo para evitar accidentes"]'::jsonb, 3, 6),
  ('administracion', 'seguridad', 'Ante una emergencia en la oficina, ¿qué debes conocer?', '["Las rutas de evacuación y el punto de encuentro","El horario de almuerzo","La clave del WiFi","Nada"]'::jsonb, 0, 7),
  ('administracion', 'seguridad', '¿Cómo proteges la información confidencial de la empresa?', '["La dejo abierta en pantalla","No la comparto y bloqueo el equipo al ausentarme","La envío a mi correo personal","La comento con visitas"]'::jsonb, 1, 8),
  ('administracion', 'actitud', 'Si cometes un error en un registro, ¿qué haces?', '["Lo oculto","Culpo a otro","Lo informo y lo corrijo","Lo dejo para después"]'::jsonb, 2, 9),
  ('administracion', 'actitud', '¿Cómo manejas varias tareas con la misma fecha de entrega?', '["Hago la más fácil y dejo las otras","Espero a que me recuerden","Pido prórroga sin intentar","Las priorizo y organizo el tiempo"]'::jsonb, 3, 10),
  ('ventas', 'tecnica', '¿Qué es lo primero para ofrecer una buena solución al cliente?', '["Hablar de precios de inmediato","Mostrar el producto más caro","Escuchar sus necesidades","Hablar de la competencia"]'::jsonb, 2, 1),
  ('ventas', 'tecnica', '¿Qué es una cotización o presupuesto?', '["Una factura pagada","Un contrato firmado","Un recibo de nómina","El documento con los productos o servicios ofrecidos y sus precios"]'::jsonb, 3, 2),
  ('ventas', 'tecnica', 'Si un cliente pone una objeción por precio, ¿qué haces?', '["Explico el valor y los beneficios de la propuesta","Bajo el precio sin autorización","Discuto con el cliente","Le digo que es lo que hay"]'::jsonb, 0, 3),
  ('ventas', 'tecnica', '¿Por qué es importante hacer seguimiento a un cliente?', '["Para molestarlo","Para resolver dudas y aumentar la posibilidad de cerrar la venta","No es importante","Solo si el cliente llama"]'::jsonb, 1, 4),
  ('ventas', 'tecnica', '¿Qué es el servicio postventa?', '["La publicidad","El inventario","La atención al cliente después de la compra","La compra de materiales"]'::jsonb, 2, 5),
  ('ventas', 'seguridad', 'Durante una visita a una obra, ¿qué debes usar?', '["Ropa informal sin protección","Sandalias","Nada","Casco, botas y chaleco si el área lo requiere"]'::jsonb, 3, 6),
  ('ventas', 'seguridad', 'Al manejar información de clientes, ¿qué debes hacer?', '["Protegerla y usarla solo para fines de la empresa","Compartirla con otras empresas","Publicarla","Guardarla en un teléfono sin clave"]'::jsonb, 0, 7),
  ('ventas', 'seguridad', '¿Qué haces si notas una condición insegura en una exhibición o visita?', '["La ignoro","La reporto al responsable","Espero un accidente","La grabo y la publico"]'::jsonb, 1, 8),
  ('ventas', 'actitud', 'Si no conoces la respuesta a una pregunta del cliente, ¿qué haces?', '["Invento una respuesta","Cambio de tema","Le digo que lo verifico y le respondo luego","Le digo que no sé y termino"]'::jsonb, 2, 9),
  ('ventas', 'actitud', '¿Qué haces si prometiste llamar a un cliente?', '["Lo llamo cuando me acuerde","Espero a que él llame","No lo llamo","Lo llamo en el momento acordado"]'::jsonb, 3, 10),
  ('compras', 'tecnica', '¿Qué se compara al evaluar ofertas de proveedores?', '["Solo el precio","Solo la marca","Solo el tiempo de entrega","Precio, calidad, tiempo de entrega y condiciones de pago"]'::jsonb, 3, 1),
  ('compras', 'tecnica', '¿Qué es una orden de compra?', '["El documento que formaliza un pedido a un proveedor","Una factura de venta","Un recibo de pago de nómina","Una cotización del cliente"]'::jsonb, 0, 2),
  ('compras', 'tecnica', '¿Para qué sirve tener varios proveedores cotizados?', '["Para confundir","Para comparar y elegir la mejor opción","No sirve","Para comprar más caro"]'::jsonb, 1, 3),
  ('compras', 'tecnica', '¿Qué se verifica al recibir una compra?', '["Solo que llegue el paquete","Solo el precio","Que la cantidad, calidad y precio coincidan con la orden y la factura","Nada"]'::jsonb, 2, 4),
  ('compras', 'tecnica', '¿Qué es el stock mínimo?', '["El precio mínimo","La cantidad máxima","El número de proveedores","La cantidad mínima que debe haber para no quedarse sin material"]'::jsonb, 3, 5),
  ('compras', 'seguridad', 'Al revisar materiales en un almacén, ¿qué protección usas?', '["La que exija el área, como botas y casco","Ninguna","Solo guantes de tela","Sandalias"]'::jsonb, 0, 6),
  ('compras', 'seguridad', '¿Cómo manejas los pagos y datos bancarios de proveedores?', '["Pagando a cualquier cuenta que me envíen","Verificando los datos y siguiendo las autorizaciones","Compartiendo claves","Pagando sin revisar"]'::jsonb, 1, 7),
  ('compras', 'seguridad', 'Si un proveedor ofrece un regalo personal a cambio de elegirlo, ¿qué haces?', '["Lo acepto","Lo acepto si es pequeño","Lo rechazo y lo informo a la empresa","Lo acepto si nadie se entera"]'::jsonb, 2, 8),
  ('compras', 'actitud', 'Si un material llega defectuoso, ¿qué haces?', '["Lo acepto para no tener problemas","Lo uso igual","Lo devuelvo sin avisar a nadie","Lo reporto, documento y gestiono el reclamo con el proveedor"]'::jsonb, 3, 9),
  ('compras', 'actitud', '¿Cómo registras las compras?', '["Con orden, factura y soporte archivados","De memoria","En notas sueltas","Solo si me lo piden"]'::jsonb, 0, 10)
) as v(familia, categoria, enunciado, opciones, correcta, orden)
where not exists (select 1 from public.rrhh_test_preguntas);

-- Enlace general inicial (RRHH puede crear otros por cargo desde /rrhh/postulaciones).
insert into public.rrhh_postulacion_enlaces (token, tipo, etiqueta)
select replace(gen_random_uuid()::text, '-', '') || replace(gen_random_uuid()::text, '-', ''), 'general', 'Enlace general'
where not exists (select 1 from public.rrhh_postulacion_enlaces where tipo = 'general');

notify pgrst, 'reload schema';
