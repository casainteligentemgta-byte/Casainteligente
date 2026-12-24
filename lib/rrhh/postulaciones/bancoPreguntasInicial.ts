import type { FamiliaTest } from './cargosPostulacion';

/**
 * Banco inicial de preguntas (se siembra en rrhh_test_preguntas con la migración 435).
 * Después RRHH lo edita desde /rrhh/postulaciones → «Banco de preguntas».
 * Formato por línea: categoría | enunciado | opción correcta | distractores…
 *   T = técnica, S = seguridad laboral, A = actitud / responsabilidad.
 */
export type CategoriaPregunta = 'tecnica' | 'seguridad' | 'actitud';

export type PreguntaSemilla = {
  familia: FamiliaTest;
  categoria: CategoriaPregunta;
  enunciado: string;
  opciones: string[];
  correcta: number;
  orden: number;
};

const BANCO: Record<FamiliaTest, string[]> = {
  ayudante: [
    'T|¿Cuál es la proporción más usada para preparar un mortero de pega de bloques?|1 parte de cemento por 4 a 6 de arena|Solo cemento y agua|1 parte de cemento por 20 de arena|Solo cal y agua',
    'T|¿Para qué sirve una carretilla en la obra?|Transportar materiales dentro de la obra|Mezclar pintura únicamente|Medir niveles|Cortar cabillas',
    'T|¿Qué herramienta se usa para verificar que una pared quede vertical?|La plomada o el nivel|La segueta|La llana de goma|El metro de tela',
    'T|Antes de vaciar concreto, ¿qué se debe hacer con el encofrado?|Revisar que esté firme, limpio y bien apuntalado|Mojarlo con aceite de motor usado|Quitarle los puntales|Nada, se vacía directamente',
    'T|¿Qué significa «curar» el concreto?|Mantenerlo húmedo varios días para que alcance su resistencia|Pintarlo|Secarlo con fuego|Pulirlo con lija',
    'S|¿Qué equipo de protección personal es obligatorio en una obra?|Casco, botas de seguridad y chaleco|Gorra y sandalias|Solo guantes de tela|Ninguno si el trabajo es corto',
    'S|Si ves un cable eléctrico pelado en la zona de trabajo, ¿qué haces?|No lo tocas y avisas de inmediato al responsable|Lo mueves con la mano|Lo cubres con arena|Sigues trabajando normalmente',
    'S|Al levantar un saco de cemento, ¿cuál es la forma correcta?|Doblar las rodillas y mantener la espalda recta|Doblar la espalda con las piernas rectas|Levantarlo de un tirón|Cargarlo sobre la cabeza sin apoyo',
    'A|Si no sabes cómo hacer una tarea que te asignaron, ¿qué haces?|Pregunto al encargado antes de empezar|La hago como yo crea mejor|No la hago y no digo nada|Le pido a otro que la haga por mí',
    'A|¿Qué haces si vas a llegar tarde al trabajo?|Aviso con anticipación al encargado|No aviso y llego cuando pueda|Aviso al día siguiente|Le pido a un compañero que marque por mí',
  ],
  albanil: [
    'T|¿Qué herramienta se usa para comprobar el nivel horizontal de una hilada de bloques?|El nivel de burbuja|La plomada sola|La escuadra de carpintero|El martillo de goma',
    'T|¿Para qué se mojan los bloques antes de pegarlos?|Para que no absorban el agua del mortero y la pega sea mejor|Para que pesen más|Para limpiarles el polvo solamente|No se deben mojar nunca',
    'T|En un friso, ¿qué es «maestrear»?|Hacer guías o maestras para dejar la superficie plana|Pintar la pared|Picar el friso viejo|Colocar cerámica',
    'T|¿Qué se usa para verificar la escuadra (90°) de un ambiente?|La regla 3-4-5 o una escuadra|El nivel de manguera|La llana|El cincel',
    'T|¿Cuál es la función del rayado o puente de adherencia antes de frisar?|Mejorar la adherencia del friso a la pared|Decorar|Impermeabilizar|Nivelar el piso',
    'S|Al cortar bloques o cerámica con disco, ¿qué protección es indispensable?|Lentes de seguridad, guantes y mascarilla|Solo guantes de tela|Nada si el corte es rápido|Protector solar',
    'S|Para trabajar en un andamio, ¿qué debes verificar antes de subir?|Que esté nivelado, firme, con barandas y tablones completos|Que sea alto|Que tenga ruedas|Nada, si aguanta el peso basta',
    'S|¿Qué haces con los restos de clavos y alambres en el piso de la obra?|Los recojo y los desecho en el lugar indicado|Los dejo donde están|Los entierro bajo la arena|Los boto por la ventana',
    'A|Si notas que una pared quedó fuera de plomo, ¿qué haces?|Lo informo y la corrijo antes de seguir|La tapo con friso y no digo nada|Espero a que otro lo note|Sigo avanzando para terminar rápido',
    'A|Un ayudante nuevo comete un error. ¿Cuál es la mejor reacción?|Le explico con calma cómo hacerlo bien|Lo regaño delante de todos|Lo ignoro|Le pido al encargado que lo despida',
  ],
  electricista: [
    'T|En Venezuela, ¿cuál es la tensión monofásica residencial más común?|120 V|12 V|480 V|24 V',
    'T|¿Qué instrumento se usa para medir tensión, corriente y resistencia?|El multímetro|El nivel|El calibrador|El tacómetro',
    'T|¿De qué color es normalmente el conductor de puesta a tierra?|Verde o verde con amarillo|Negro|Rojo|Blanco',
    'T|¿Cuál es la función de un breaker o interruptor termomagnético?|Proteger el circuito contra sobrecargas y cortocircuitos|Aumentar el voltaje|Medir el consumo|Regular la iluminación',
    'T|¿Qué protección se usa para evitar electrocución por fugas de corriente a tierra?|El interruptor diferencial (GFCI / RCD)|Un fusible de mayor amperaje|Un transformador|Un capacitor',
    'S|Antes de trabajar en un circuito, ¿qué debes hacer primero?|Desenergizar, bloquear y verificar ausencia de tensión|Trabajar con guantes de tela|Pedir que alguien sostenga el cable|Bajar un poco el breaker',
    'S|¿Qué tipo de escalera es más segura para trabajos eléctricos?|De fibra de vidrio|De aluminio|De hierro|Cualquiera sirve',
    'S|¿Se puede trabajar en instalaciones eléctricas con las manos mojadas?|No, nunca|Sí, si uso guantes de tela|Sí, si el voltaje es 120 V|Solo de noche',
    'A|Si el cliente pide una instalación que no cumple las normas de seguridad, ¿qué haces?|Le explico el riesgo y propongo hacerlo según la norma|La hago como pide sin decir nada|La hago y cobro más|Me voy sin explicar',
    'A|Al terminar un trabajo, ¿qué haces con el área?|La dejo limpia, pruebo la instalación y explico el resultado|Me voy apenas termine|Dejo los restos para otro día|Solo pruebo si me lo piden',
  ],
  plomero: [
    'T|¿Qué cinta se usa para sellar las roscas de tuberías?|Cinta de teflón|Cinta aislante eléctrica|Cinta de papel|Cinta doble faz',
    'T|Para unir tuberías de PVC, ¿qué se utiliza?|Limpiador y pegamento solvente para PVC|Silicona común|Soldadura de estaño|Tornillos',
    'T|¿Cuál es la función de un sifón en un lavamanos?|Evitar que los malos olores del drenaje suban|Aumentar la presión|Filtrar el agua potable|Calentar el agua',
    'T|¿Qué pendiente mínima se recomienda en tuberías de aguas servidas?|Alrededor de 1 a 2 %|0 %, deben ir totalmente horizontales|20 %|No importa la pendiente',
    'T|¿Con qué se hace la prueba de presión de una instalación de agua potable?|Con una bomba de prueba y manómetro|Con un multímetro|Con un nivel|Con una linterna',
    'S|Al soldar tuberías de cobre con soplete, ¿qué debes tener a mano?|Extintor y protección contra quemaduras|Un balde de gasolina|Guantes de tela|Nada especial',
    'S|Antes de reparar una tubería, ¿qué debes hacer?|Cerrar la llave de paso y liberar la presión|Abrir todas las llaves|Golpear la tubería|Nada',
    'S|Al trabajar en tanquillas o espacios confinados, ¿qué es lo más importante?|Ventilar, medir gases y nunca entrar solo|Entrar rápido para terminar antes|Usar solo linterna|Trabajar de noche',
    'A|Si detectas una fuga oculta mientras trabajas, ¿qué haces?|La informo al cliente o encargado y propongo la reparación|La tapo para que no se vea|No digo nada|La dejo para después sin avisar',
    'A|¿Qué haces con las herramientas al terminar la jornada?|Las limpio, las guardo y reviso que estén completas|Las dejo donde trabajé|Las presto sin avisar|Las dejo a la intemperie',
  ],
  carpintero: [
    'T|¿Qué herramienta se usa para verificar ángulos de 90° en madera?|La escuadra|La plomada|El formón|El serrucho',
    'T|¿Para qué sirve un cepillo de carpintero?|Alisar y nivelar la superficie de la madera|Cortar clavos|Medir humedad|Taladrar',
    'T|¿Qué es un encofrado?|El molde donde se vacía el concreto|Un tipo de pintura|Una viga metálica|Un piso terminado',
    'T|¿Qué debes revisar en la madera antes de usarla en una estructura?|Que esté seca, derecha y sin grietas ni polilla|Solo el color|Solo el precio|Que sea liviana',
    'T|¿Qué unión es más resistente para un marco de madera?|Espiga y caja (mortaja) bien ajustada y encolada|Solo clavos pequeños|Cinta adhesiva|Grapas',
    'S|Al usar una sierra circular, ¿qué protección es obligatoria?|Lentes, protección auditiva y nunca quitar el guarda|Guantes de tela sueltos|Solo casco|Ninguna si tengo experiencia',
    'S|¿Dónde se deben guardar los solventes y pegamentos inflamables?|En un lugar ventilado, lejos de chispas y fuentes de calor|Junto a la soldadora|Al sol|En cualquier lugar',
    'S|¿Qué haces con el aserrín acumulado en el taller?|Lo limpio con frecuencia porque es combustible|Lo dejo acumular|Lo uso para apoyar herramientas|Lo barro hacia un rincón',
    'A|Si te faltan materiales para terminar el trabajo, ¿qué haces?|Aviso a tiempo al encargado para que los consiga|Improviso con material inadecuado|Paro y espero sin avisar|Uso material de otra obra sin permiso',
    'A|¿Cómo cuidas las herramientas eléctricas?|Reviso cables y discos, y las uso según las instrucciones|Las presto a cualquiera|Las dejo bajo la lluvia|Las fuerzo si no cortan',
  ],
  herrero: [
    'T|¿Qué proceso une metales fundiendo un electrodo o aporte?|La soldadura|El remachado|El atornillado|El doblado',
    'T|¿Para qué sirve la amoladora o esmeril?|Cortar y desbastar metal|Soldar|Medir|Pintar',
    'T|En cabillas, ¿qué significa el «traslape»?|La longitud en que se superponen dos cabillas para dar continuidad|El diámetro de la cabilla|El doblez a 90°|La separación entre estribos',
    'T|¿Qué herramienta se usa para doblar cabillas?|La grifa o dobladora|La segueta|El nivel|La llana',
    'T|¿Por qué se limpia la escoria de un cordón de soldadura?|Para revisar la calidad del cordón y poder soldar encima|Para que brille|Para enfriarlo|No hace falta limpiarla',
    'S|Al soldar, ¿qué protección facial se debe usar?|Careta de soldar con el filtro adecuado|Lentes de sol|Una gorra|Nada, si cierro los ojos basta',
    'S|¿Qué riesgo hay al soldar cerca de materiales inflamables?|Incendio por chispas y proyecciones|Ninguno|Solo ruido|Solo polvo',
    'S|Al cortar metal con disco, ¿qué debes verificar del disco?|Que sea para metal, esté en buen estado y tenga la guarda|Que sea el más barato|Que esté gastado|Nada',
    'A|Si una soldadura te queda defectuosa, ¿qué haces?|La retiro y la rehago correctamente|La tapo con pintura|La dejo así|La cubro con masilla',
    'A|¿Qué haces si un compañero trabaja sin protección?|Le aviso del riesgo y, si sigue, informo al encargado|No es mi problema|Me burlo|Hago lo mismo',
  ],
  operador: [
    'T|Antes de encender un equipo pesado, ¿qué revisión se hace?|Niveles de aceite, refrigerante, combustible, fugas y estado general|Solo el combustible|Solo las luces|Ninguna',
    'T|¿Qué indica una luz roja de presión de aceite en el tablero?|Detener el equipo y revisar, porque puede dañarse el motor|Que hay que acelerar|Que falta combustible|Que el equipo está listo',
    'T|¿Qué significa la capacidad de carga de un equipo de izaje?|El peso máximo que puede levantar con seguridad|El peso del equipo|La velocidad máxima|El tamaño de la cabina',
    'T|Al operar cerca de una excavación, ¿qué precaución tomas?|Mantener distancia del borde y respetar la señalización|Acercarme lo más posible|Trabajar solo de noche|No hace falta precaución',
    'T|¿Para qué sirve el horómetro?|Registrar las horas de trabajo del equipo|Medir la velocidad|Medir la presión|Medir la temperatura',
    'S|¿Quién debe guiar al operador cuando la visibilidad es limitada?|Un señalero o paletero designado|Nadie|Cualquier persona que pase|El operador se guía solo',
    'S|Al bajar del equipo, ¿cómo se hace de forma segura?|Usando los tres puntos de apoyo, de frente al equipo|Saltando|De espaldas al equipo|Con las manos ocupadas',
    'S|¿Qué haces si hay personas dentro del radio de giro del equipo?|Detengo la maniobra hasta que se retiren|Toco la bocina y sigo|Acelero para terminar antes|Sigo si no me miran',
    'A|Si el equipo presenta una falla, ¿qué haces?|Lo detengo y reporto la falla al encargado|Sigo trabajando hasta que se dañe|Lo reparo sin autorización|Se lo paso a otro operador sin avisar',
    'A|¿Puedes operar un equipo bajo efectos del alcohol?|No, nunca|Sí, si es poco|Solo en horas de la mañana|Solo si nadie me ve',
  ],
  chofer: [
    'T|Antes de salir con el vehículo, ¿qué debes revisar?|Frenos, luces, cauchos, niveles y documentos|Solo el combustible|Solo la radio|Nada',
    'T|¿Qué documento autoriza a conducir un vehículo de carga?|La licencia del grado correspondiente vigente|La cédula solamente|El carnet de la empresa|Ninguno',
    'T|¿Cómo se debe asegurar la carga en un camión?|Bien distribuida, amarrada y dentro de la capacidad|Suelta si el viaje es corto|Solo en la parte trasera|No hace falta asegurarla',
    'T|En una bajada larga, ¿cómo se controla mejor la velocidad?|Usando una marcha baja y el freno de motor|Pisando el embrague todo el tiempo|En neutro|Apagando el motor',
    'T|¿Qué distancia de seguimiento se recomienda con un vehículo cargado?|Mayor que la normal, porque frena más lento|Menor, porque es más pesado|La misma siempre|Pegarse al vehículo de adelante',
    'S|¿Es obligatorio el cinturón de seguridad?|Sí, siempre, para el conductor y los pasajeros|Solo en carretera|Solo si hay fiscalización|No',
    'S|¿Qué haces si sientes sueño mientras conduces?|Me detengo en un lugar seguro y descanso|Abro la ventana y sigo|Subo la velocidad para llegar antes|Tomo café y sigo sin parar',
    'S|Al retroceder en una obra, ¿qué precaución tomas?|Pedir apoyo de un señalero y revisar los espejos|Retroceder rápido|Tocar la bocina una vez y seguir|Mirar solo un espejo',
    'A|Si tienes un incidente de tránsito, ¿qué haces?|Aseguro la zona y aviso de inmediato a la empresa|Me voy del lugar|Lo oculto|Culpo a otro',
    'A|¿Usas el vehículo de la empresa para asuntos personales?|No, solo con autorización|Sí, cuando quiera|Sí, los fines de semana|Sí, si no hay gasolina que pagar',
  ],
  maestro_obra: [
    'T|¿Qué documento indica las medidas y detalles de una construcción?|Los planos|La factura|El contrato laboral|La nómina',
    'T|¿Para qué sirve un cronograma de obra?|Planificar y controlar las actividades y sus tiempos|Calcular salarios|Comprar materiales únicamente|Registrar asistencia',
    'T|¿Qué se revisa antes de vaciar una losa?|Armaduras, encofrado, instalaciones embebidas, niveles y limpieza|Solo el color del concreto|Solo la hora|Nada',
    'T|¿Cómo se calcula la cantidad de bloques de una pared?|Multiplicando largo por alto y dividiendo entre el área de un bloque, más desperdicio|Por el peso de la pared|Por el número de obreros|A ojo',
    'T|¿Qué es una cubicación?|El cálculo de cantidades de obra|Un tipo de bloque|Una prueba de concreto|Un plano eléctrico',
    'S|¿Quién es responsable de que el personal use los equipos de protección?|El supervisor o maestro de obra, junto con cada trabajador|Solo cada trabajador|Nadie|El vigilante',
    'S|¿Qué se hace ante un accidente en la obra?|Atender al lesionado, avisar y reportar el accidente|Seguir trabajando|Ocultarlo|Esperar al día siguiente',
    'S|¿Qué debe haber en la obra para emergencias?|Botiquín, extintor y rutas de evacuación señalizadas|Solo agua potable|Solo un teléfono|Nada obligatorio',
    'A|Si un obrero no rinde, ¿cómo actúas?|Hablo con él, identifico la causa y le doy instrucciones claras|Lo insulto|Lo ignoro|Le bajo el trabajo sin hablar',
    'A|¿Cómo informas el avance de la obra?|Con reportes claros y veraces, aunque haya retrasos|Solo cuando hay buenas noticias|No informo|Exagero el avance',
  ],
  pintor: [
    'T|¿Para qué se lija una superficie antes de pintar?|Para eliminar imperfecciones y mejorar la adherencia|Para cambiar el color|Para mojarla|No hace falta',
    'T|¿Qué se aplica antes de la pintura para sellar la superficie?|El fondo o sellador|El barniz final|El thinner puro|La pasta profesional al final',
    'T|¿Qué se usa para diluir pintura de caucho?|Agua, según indique el fabricante|Gasolina|Aceite|Thinner siempre',
    'T|En impermeabilización, ¿por qué se respetan los tiempos de secado entre capas?|Para que cada capa cure y el sistema funcione|Para ahorrar material|Para cambiar de color|No importa',
    'T|¿Qué se hace con las grietas antes de impermeabilizar?|Se reparan y sellan|Se pintan encima|Se agrandan|Se dejan igual',
    'S|Al pintar en espacios cerrados con solventes, ¿qué se necesita?|Buena ventilación y mascarilla adecuada|Cerrar puertas y ventanas|Trabajar rápido sin protección|Encender fuego para secar',
    'S|Al trabajar en altura para pintar fachadas, ¿qué se usa?|Arnés y línea de vida, o andamio seguro|Una escalera apoyada sin sujetar|Nada|Una cuerda cualquiera',
    'S|¿Cómo se desechan los restos de pintura y solventes?|Según las indicaciones, sin verterlos en drenajes|Por el drenaje|En la tierra|Quemándolos',
    'A|Si ves una mancha o falla en la pintura terminada, ¿qué haces?|La corrijo antes de entregar|La dejo si no se nota mucho|Culpo al material|Espero que el cliente la vea',
    'A|¿Cómo proteges los muebles y pisos del cliente?|Los cubro con plástico o papel antes de empezar|No hace falta|Los muevo después de pintar|Los limpio al final si se manchan',
  ],
  vigilante: [
    'T|¿Cuál es la función principal de un vigilante?|Proteger personas, bienes e instalaciones y reportar novedades|Hacer trabajos de obra|Cobrar a los clientes|Manejar la nómina',
    'T|¿Qué se registra en el libro de novedades?|Entradas, salidas, incidentes y hechos relevantes del turno|Solo los nombres de los obreros|Nada|Solo el clima',
    'T|Si llega una persona desconocida a la obra, ¿qué haces?|Le pido identificación, verifico con el responsable y registro su ingreso|La dejo pasar sin preguntar|La ignoro|La acompaño a donde quiera',
    'T|¿Qué haces al recibir el turno?|Reviso el libro de novedades y hago un recorrido de verificación|Me voy directo a descansar|Firmo y me siento|Espero a que pase algo',
    'T|Al controlar la salida de materiales, ¿qué verificas?|La autorización o nota de salida y que coincida con lo que sale|Solo que el camión sea grande|Nada|Solo la hora',
    'S|Ante un incendio, ¿qué haces primero?|Dar la alarma, avisar a emergencias y evacuar|Intentar apagarlo solo sin avisar|Salir sin decir nada|Grabarlo con el teléfono',
    'S|Si detectas un robo en curso, ¿qué haces?|No me expongo, aviso a las autoridades y al responsable|Enfrento solo a los ladrones|Me escondo y no aviso|Espero al cambio de turno',
    'S|¿Puedes abandonar el puesto antes de que llegue el relevo?|No, debo esperar el relevo|Sí, si terminó mi hora|Sí, si no hay nadie|Sí, avisando después',
    'A|¿Qué haces si un conocido te pide entrar sin autorización?|Aplico las mismas reglas que para cualquier persona|Lo dejo pasar|Lo dejo pasar si me trae algo|Le pido que vuelva de noche',
    'A|¿Está permitido dormir durante el turno de vigilancia?|No, debo mantenerme alerta|Sí, si no pasa nada|Sí, después de medianoche|Sí, por turnos con otro vigilante',
  ],
  deposito: [
    'T|¿Para qué sirve una nota de entrega o requisición?|Para registrar y autorizar la salida o entrega de materiales|Para pagar salarios|Para medir materiales|Para hacer planos',
    'T|¿Qué es un inventario físico?|El conteo real de los materiales existentes|Una lista de precios|Un pedido de compra|Un reporte de asistencia',
    'T|¿Cómo se deben almacenar los sacos de cemento?|Sobre paletas, protegidos de la humedad y separados de la pared|Directamente en el suelo|A la intemperie|Junto al agua',
    'T|¿Qué significa PEPS en el manejo de inventario?|Primero en entrar, primero en salir|Precio especial por salida|Pedido especial para stock|Producto entregado por salida',
    'T|Si el conteo no coincide con el sistema, ¿qué haces?|Reviso, recuento y reporto la diferencia|Ajusto el sistema sin avisar|No hago nada|Lo anoto en un papel y lo boto',
    'S|¿Cómo se deben almacenar materiales pesados en estantes?|Los más pesados abajo y sin sobrecargar|Los más pesados arriba|Apilados sin orden|En cualquier lugar',
    'S|¿Dónde se guardan los productos químicos e inflamables?|En un área ventilada, señalizada y separada|Junto a los alimentos|Al sol|Cerca de la soldadura',
    'S|Al mover cargas pesadas en el depósito, ¿qué usas?|Ayuda mecánica o de compañeros y protección lumbar si aplica|Solo la fuerza de la espalda|Nada|Una carretilla dañada',
    'A|Si alguien pide material sin autorización, ¿qué haces?|No lo entrego y consulto al responsable|Se lo entrego|Se lo entrego si es amigo|Lo dejo que lo tome',
    'A|¿Cómo mantienes el depósito?|Ordenado, limpio y con los materiales identificados|Como quede al final del día|Solo ordeno cuando hay visita|Solo la entrada',
  ],
  mecanico: [
    'T|¿Qué indica el nivel bajo de aceite en un motor?|Riesgo de daño por falta de lubricación|Que el motor está frío|Que sobra combustible|Nada importante',
    'T|¿Qué herramienta se usa para apretar tornillos con un torque específico?|El torquímetro|La llave de impacto siempre|El alicate|El martillo',
    'T|¿Para qué sirve el filtro de aire?|Evitar que entre polvo al motor|Enfriar el aceite|Filtrar el combustible|Limpiar el escape',
    'T|¿Qué mantenimiento se hace con más frecuencia en un equipo?|Cambio de aceite y filtros según horas de trabajo|Pintura|Cambio de cabina|Cambio de cauchos cada semana',
    'T|¿Qué revisas si un sistema hidráulico pierde fuerza?|Nivel y fugas de aceite hidráulico, mangueras y bomba|La batería|Las luces|El asiento',
    'S|¿Cómo se asegura un equipo levantado con gato?|Con soportes o burros de seguridad|Con bloques de madera cualquiera|Con el gato solo|Con cauchos',
    'S|Al trabajar con baterías, ¿qué precaución tomas?|Evitar chispas y usar protección ocular|Fumar cerca|Hacer puente con herramientas encima|Golpearlas',
    'S|¿Qué haces con el aceite usado?|Lo recojo en envases y lo dispongo según las normas|Lo boto en el suelo|Lo boto por el drenaje|Lo quemo',
    'A|Si no tienes el repuesto correcto, ¿qué haces?|Informo y espero el repuesto adecuado|Uso uno parecido sin avisar|Improviso con alambre|Entrego el equipo como si estuviera bien',
    'A|¿Cómo registras el mantenimiento realizado?|En la hoja o registro del equipo, con fecha y trabajos hechos|No lo registro|Lo recuerdo de memoria|Solo si me preguntan',
  ],
  domotica: [
    'T|¿Qué es un sistema domótico?|Un sistema que automatiza y controla funciones de una vivienda|Un sistema de contabilidad|Un tipo de cable|Un programa de nómina',
    'T|¿Qué protocolo inalámbrico de bajo consumo es común en domótica?|Zigbee|HDMI|VGA|RS-232 solamente',
    'T|¿Qué dispositivo permite controlar luces desde el teléfono?|Un interruptor o relé inteligente conectado a la red|Un breaker común|Un tomacorriente normal|Un bombillo incandescente',
    'T|¿Qué diferencia hay entre una dirección IP fija y una dinámica?|La fija no cambia; la dinámica la asigna el DHCP y puede cambiar|No hay diferencia|La fija es más lenta|La dinámica es siempre pública',
    'T|¿Para qué sirve un sensor de presencia?|Detectar movimiento o presencia para activar luces, alarmas u otros equipos|Medir el voltaje|Aumentar la señal WiFi|Grabar audio siempre',
    'S|Antes de instalar un módulo detrás de un interruptor, ¿qué haces?|Corto la energía y verifico ausencia de tensión|Trabajo con el circuito energizado|Uso guantes de tela|Pido que alguien sostenga el cable',
    'S|¿Qué recomendación de seguridad aplica a dispositivos conectados a internet?|Cambiar las contraseñas por defecto y mantener el firmware actualizado|Dejar la contraseña de fábrica|Compartir la contraseña con todos|Desactivar las actualizaciones',
    'S|Al trabajar en altura para instalar equipos, ¿qué usas?|Escalera estable y, si aplica, protección contra caídas|Una silla|Una mesa con ruedas|Nada',
    'A|Al entregar una instalación al cliente, ¿qué haces?|Pruebo todo con el cliente y le explico cómo usarlo|Me voy apenas funcione|Le dejo un manual sin explicar|Solo pruebo lo principal',
    'A|Si algo no funciona después de la instalación, ¿qué haces?|Reviso, identifico la causa y lo soluciono o lo reporto|Digo que es culpa del cliente|No contesto|Cambio todo sin revisar',
  ],
  cctv: [
    'T|¿Qué significa CCTV?|Circuito cerrado de televisión|Central de control de tráfico vehicular|Cable coaxial de televisión|Control central de tensión',
    'T|¿Qué equipo graba las imágenes de cámaras IP?|El NVR|El DVR solo analógico|El router|El switch sin disco',
    'T|¿Qué ventaja tiene PoE?|Alimenta la cámara y transmite datos por el mismo cable de red|Aumenta la resolución|Reduce el precio|Graba sin disco',
    'T|¿Qué resolución corresponde a una cámara de 2 megapíxeles aproximadamente?|1080p (Full HD)|480p|4K|720 × 480',
    'T|¿Dónde conviene colocar una cámara para identificar rostros?|A una altura y ángulo que capture la cara, con buena iluminación|Muy alta apuntando al cielo|Contra el sol directo|Detrás de un vidrio reflejante',
    'S|Al instalar cámaras en postes o fachadas, ¿qué protección usas?|Arnés, casco y escalera asegurada|Solo casco|Nada si es rápido|Guantes de tela',
    'S|Al trabajar cerca de líneas eléctricas, ¿qué debes hacer?|Mantener distancia segura y coordinar el corte de energía si hace falta|Tocarlas con cuidado|Usar escalera metálica|Trabajar bajo la lluvia',
    'S|¿Cómo se protege el acceso a las grabaciones?|Con usuarios y contraseñas seguras, solo para personal autorizado|Con la contraseña de fábrica|Compartiendo el acceso con todos|Sin contraseña',
    'A|Si un cliente pide apuntar una cámara hacia la propiedad privada del vecino, ¿qué haces?|Le explico que debe respetar la privacidad y propongo otra ubicación|La instalo sin decir nada|La instalo y cobro más|Me niego sin explicar',
    'A|¿Qué haces al terminar la instalación?|Verifico todas las cámaras, la grabación y el acceso remoto con el cliente|Me voy sin probar|Pruebo solo una cámara|Dejo que el cliente pruebe después',
  ],
  alarmas: [
    'T|¿Qué sensor detecta la apertura de una puerta o ventana?|El contacto magnético|El sensor de humo|El detector de movimiento PIR|La sirena',
    'T|¿Qué detecta un sensor PIR?|Movimiento de cuerpos que emiten calor|La apertura de puertas|El humo|La rotura de vidrios únicamente',
    'T|¿Para qué sirve la zona de entrada/salida en una alarma?|Dar tiempo para salir al armar y entrar antes de que suene|Activar la sirena de inmediato|Apagar el sistema|Grabar video',
    'T|¿Qué función cumple la batería de respaldo de un panel de alarma?|Mantener el sistema funcionando si se va la electricidad|Aumentar el volumen|Mejorar la señal|Cargar los sensores',
    'T|¿Qué es un tamper?|Un interruptor que detecta la manipulación o apertura de un equipo|Un tipo de sirena|Un control remoto|Un cable de red',
    'S|Antes de cablear una alarma, ¿qué verificas?|Que no haya cables eléctricos energizados en el recorrido|Nada|Que el cable sea barato|Que sea de día',
    'S|Al instalar una sirena exterior en altura, ¿qué usas?|Escalera asegurada y protección contra caídas|Una silla|Me subo a la reja|Nada',
    'S|¿Qué se hace con los códigos de instalador y de usuario?|Se configuran seguros y se entregan solo al responsable|Se dejan los de fábrica|Se escriben en la puerta|Se comparten con todos',
    'A|Si una alarma da falsas alarmas repetidas, ¿qué haces?|Reviso sensores, ubicación y configuración hasta corregirlo|La desconecto|Le digo al cliente que es normal|Bajo el volumen de la sirena',
    'A|¿Qué haces con la información de seguridad del cliente?|La mantengo confidencial|La comento con otros clientes|La publico|La comparto con conocidos',
  ],
  redes: [
    'T|¿Qué cable se usa comúnmente para redes Ethernet?|Cable UTP categoría 5e o 6|Cable coaxial de TV|Cable dúplex eléctrico|Fibra óptica siempre',
    'T|¿Qué norma de ponchado es la más usada en conectores RJ45?|T568B|T568Z|RS-485|RJ11',
    'T|¿Qué equipo conecta varios dispositivos en una red local?|El switch|El módem solamente|La impresora|El UPS',
    'T|¿Qué herramienta se usa para verificar la continuidad y el orden de un cable de red?|El probador de cables (tester)|El multímetro de alta tensión|El nivel|El amperímetro',
    'T|¿Qué significa que una red WiFi tenga poca cobertura en un área?|Que la señal llega débil o no llega|Que hay demasiada velocidad|Que el cable está ponchado|Que el switch está apagado',
    'S|Al tender cableado por techos, ¿qué precaución tomas?|Revisar que no haya cables eléctricos dañados y pisar solo superficies firmes|Caminar sobre el cielo raso|Trabajar sin luz|Nada',
    'S|Al usar escaleras para instalar puntos de red, ¿qué verificas?|Que esté estable, abierta y asegurada|Que sea liviana|Que sea metálica cerca de electricidad|Nada',
    'S|¿Cómo se protege un rack o router de la empresa?|Con contraseñas seguras y acceso restringido|Con la clave de fábrica|Dejándolo abierto|Compartiendo la clave',
    'A|Si un trabajo de cableado queda desordenado, ¿qué haces?|Ordeno, etiqueto los cables y dejo todo identificado|Lo dejo así si funciona|Lo tapo|Le pido al cliente que lo ordene',
    'A|Si no logras resolver una falla de red, ¿qué haces?|Documento lo revisado y pido apoyo al responsable|Digo que ya quedó|Cambio equipos sin autorización|Me voy sin avisar',
  ],
  administracion: [
    'T|¿Qué documento respalda una compra o gasto de la empresa?|La factura|La nómina|El currículum|El plano',
    'T|En una hoja de cálculo, ¿qué función suma un rango de celdas?|SUMA|CONTAR|PROMEDIO|BUSCARV',
    'T|¿Qué es una conciliación bancaria?|Comparar los registros de la empresa con el estado de cuenta del banco|Pagar la nómina|Hacer un presupuesto|Cobrar una factura',
    'T|¿Qué es una cuenta por pagar?|Una deuda de la empresa con un proveedor|Un ingreso|Un préstamo a un cliente|Un inventario',
    'T|¿Para qué sirve archivar los documentos por fecha y tipo?|Para encontrarlos rápido y mantener el control|Para ocupar espacio|Para decorar|No sirve',
    'S|¿Qué haces si ves un cable suelto o un derrame en la oficina?|Lo reporto o lo corrijo para evitar accidentes|Lo ignoro|Lo tapo|Espero a que otro lo vea',
    'S|Ante una emergencia en la oficina, ¿qué debes conocer?|Las rutas de evacuación y el punto de encuentro|El horario de almuerzo|La clave del WiFi|Nada',
    'S|¿Cómo proteges la información confidencial de la empresa?|No la comparto y bloqueo el equipo al ausentarme|La dejo abierta en pantalla|La envío a mi correo personal|La comento con visitas',
    'A|Si cometes un error en un registro, ¿qué haces?|Lo informo y lo corrijo|Lo oculto|Culpo a otro|Lo dejo para después',
    'A|¿Cómo manejas varias tareas con la misma fecha de entrega?|Las priorizo y organizo el tiempo|Hago la más fácil y dejo las otras|Espero a que me recuerden|Pido prórroga sin intentar',
  ],
  ventas: [
    'T|¿Qué es lo primero para ofrecer una buena solución al cliente?|Escuchar sus necesidades|Hablar de precios de inmediato|Mostrar el producto más caro|Hablar de la competencia',
    'T|¿Qué es una cotización o presupuesto?|El documento con los productos o servicios ofrecidos y sus precios|Una factura pagada|Un contrato firmado|Un recibo de nómina',
    'T|Si un cliente pone una objeción por precio, ¿qué haces?|Explico el valor y los beneficios de la propuesta|Bajo el precio sin autorización|Discuto con el cliente|Le digo que es lo que hay',
    'T|¿Por qué es importante hacer seguimiento a un cliente?|Para resolver dudas y aumentar la posibilidad de cerrar la venta|Para molestarlo|No es importante|Solo si el cliente llama',
    'T|¿Qué es el servicio postventa?|La atención al cliente después de la compra|La publicidad|El inventario|La compra de materiales',
    'S|Durante una visita a una obra, ¿qué debes usar?|Casco, botas y chaleco si el área lo requiere|Ropa informal sin protección|Sandalias|Nada',
    'S|Al manejar información de clientes, ¿qué debes hacer?|Protegerla y usarla solo para fines de la empresa|Compartirla con otras empresas|Publicarla|Guardarla en un teléfono sin clave',
    'S|¿Qué haces si notas una condición insegura en una exhibición o visita?|La reporto al responsable|La ignoro|Espero un accidente|La grabo y la publico',
    'A|Si no conoces la respuesta a una pregunta del cliente, ¿qué haces?|Le digo que lo verifico y le respondo luego|Invento una respuesta|Cambio de tema|Le digo que no sé y termino',
    'A|¿Qué haces si prometiste llamar a un cliente?|Lo llamo en el momento acordado|Lo llamo cuando me acuerde|Espero a que él llame|No lo llamo',
  ],
  compras: [
    'T|¿Qué se compara al evaluar ofertas de proveedores?|Precio, calidad, tiempo de entrega y condiciones de pago|Solo el precio|Solo la marca|Solo el tiempo de entrega',
    'T|¿Qué es una orden de compra?|El documento que formaliza un pedido a un proveedor|Una factura de venta|Un recibo de pago de nómina|Una cotización del cliente',
    'T|¿Para qué sirve tener varios proveedores cotizados?|Para comparar y elegir la mejor opción|Para confundir|No sirve|Para comprar más caro',
    'T|¿Qué se verifica al recibir una compra?|Que la cantidad, calidad y precio coincidan con la orden y la factura|Solo que llegue el paquete|Solo el precio|Nada',
    'T|¿Qué es el stock mínimo?|La cantidad mínima que debe haber para no quedarse sin material|El precio mínimo|La cantidad máxima|El número de proveedores',
    'S|Al revisar materiales en un almacén, ¿qué protección usas?|La que exija el área, como botas y casco|Ninguna|Solo guantes de tela|Sandalias',
    'S|¿Cómo manejas los pagos y datos bancarios de proveedores?|Verificando los datos y siguiendo las autorizaciones|Pagando a cualquier cuenta que me envíen|Compartiendo claves|Pagando sin revisar',
    'S|Si un proveedor ofrece un regalo personal a cambio de elegirlo, ¿qué haces?|Lo rechazo y lo informo a la empresa|Lo acepto|Lo acepto si es pequeño|Lo acepto si nadie se entera',
    'A|Si un material llega defectuoso, ¿qué haces?|Lo reporto, documento y gestiono el reclamo con el proveedor|Lo acepto para no tener problemas|Lo uso igual|Lo devuelvo sin avisar a nadie',
    'A|¿Cómo registras las compras?|Con orden, factura y soporte archivados|De memoria|En notas sueltas|Solo si me lo piden',
  ],
};

const CAT: Record<string, CategoriaPregunta> = { T: 'tecnica', S: 'seguridad', A: 'actitud' };

/**
 * Coloca la respuesta correcta en una posición variable (según el orden) para que no quede
 * siempre de primera. Determinista: la misma semilla da el mismo banco.
 */
function rotar(correcta: string, distractores: string[], pos: number): { opciones: string[]; correcta: number } {
  const opciones = [...distractores];
  const p = pos % (distractores.length + 1);
  opciones.splice(p, 0, correcta);
  return { opciones, correcta: p };
}

export function bancoPreguntasInicial(): PreguntaSemilla[] {
  const out: PreguntaSemilla[] = [];
  for (const [familia, lineas] of Object.entries(BANCO) as Array<[FamiliaTest, string[]]>) {
    lineas.forEach((linea, i) => {
      const [cat, enunciado, correcta, ...dist] = linea.split('|').map((s) => s.trim());
      const r = rotar(correcta, dist, i + familia.length);
      out.push({
        familia,
        categoria: CAT[cat] ?? 'tecnica',
        enunciado,
        opciones: r.opciones,
        correcta: r.correcta,
        orden: i + 1,
      });
    });
  }
  return out;
}
