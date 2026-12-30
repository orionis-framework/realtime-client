<p align="center">
  <a href="https://orionis-framework.com/">
    <img src="https://raw.githubusercontent.com/orionis-framework/.github/main/profile/assets/orionis.jpg" width="100%" alt="Orionis Framework — Cosmo intenta alcanzar una estrella fugaz" />
  </a>
</p>

<p align="center">
  <strong>Orionis Realtime para JavaScript y TypeScript</strong><br />
  Invoca métodos del Hub, escucha eventos y recibe datos en streaming con un solo WebSocket.
</p>

<p align="center">
  <a href="#instalación"><strong>Instalación</strong></a> &nbsp;&nbsp;
  <a href="#typescript"><strong>TypeScript</strong></a> &nbsp;&nbsp;
  <a href="#api-pública"><strong>API</strong></a> &nbsp;&nbsp;
  <a href="https://docs.orionis-framework.com/es/realtime/javascript-client/"><strong>Documentación</strong></a> &nbsp;&nbsp;
  <a href="https://github.com/orionis-framework/realtime-client/blob/master/README.md"><strong>In English</strong></a> &nbsp;&nbsp;
  <a href="https://github.com/orionis-framework/framework"><strong>Framework</strong></a>
</p>

<p align="center">
  <a href="https://github.com/orionis-framework/realtime-client/releases"><img src="https://img.shields.io/github/package-json/v/orionis-framework/realtime-client?label=Cliente&amp;style=flat-square&amp;labelColor=152746&amp;color=007b91" alt="Versión del cliente" /></a>
  <a href="#typescript"><img src="https://img.shields.io/badge/TypeScript-TS%20%2F%20TSX-26659a?style=flat-square&amp;labelColor=152746&amp;logo=typescript&amp;logoColor=white" alt="Tipos de TypeScript incluidos" /></a>
  <a href="https://github.com/orionis-framework/realtime-client/actions/workflows/ci.yml"><img src="https://img.shields.io/github/actions/workflow/status/orionis-framework/realtime-client/ci.yml?branch=master&amp;label=Pruebas&amp;style=flat-square&amp;labelColor=152746" alt="Pruebas en master" /></a>
  <a href="https://github.com/orionis-framework/realtime-client/blob/master/LICENSE"><img src="https://img.shields.io/badge/Licencia-MIT-ffce54?style=flat-square&amp;labelColor=152746" alt="Licencia MIT" /></a>
</p>

## Instalación

Usa un navegador moderno o Node.js 22+ con `WebSocket`, `AbortController` y `TextEncoder` nativos. El cliente se distribuye como módulo ES con tipos incluidos y sin dependencias de ejecución.

Descarga el [paquete 1.1.0](https://github.com/orionis-framework/realtime-client/releases/download/v1.1.0/orionis-framework-realtime-client-1.1.0.tgz) en la raíz de tu proyecto y compara su suma SHA-256 con la de [SHA256SUMS.txt](https://github.com/orionis-framework/realtime-client/releases/download/v1.1.0/SHA256SUMS.txt). Instala el archivo descargado desde esa carpeta.

```bash
npm install ./orionis-framework-realtime-client-1.1.0.tgz
```

Conserva el archivo en la misma ruta relativa para las próximas instalaciones, incluso en CI. Este método funciona con la [configuración predeterminada de npm 12](https://docs.npmjs.com/cli/v12/using-npm/config/#allow-remote). Si usas solo el nombre del paquete, el registro instala una versión anterior.

Conéctate a un Hub JSON registrado con `Route.hub(..., protocol="json")`. El cliente usa **Realtime v1** y se prueba con [Orionis Framework 1.24.0](https://github.com/orionis-framework/framework/tree/v1.24.0/orionis/realtime) sobre Granian ASGI y RSGI.

## Envía tu primer mensaje

Configura el [Hub de chat y su ruta](https://docs.orionis-framework.com/es/realtime/chat/) y ejecuta este ejemplo en tu aplicación desde el mismo origen. Usa un empaquetador o sigue las instrucciones de [importación directa en el navegador](#importación-directa-en-el-navegador). El Hub incorpora la conexión a la sala `lobby` durante `onConnect()` y envía cada mensaje a todos los participantes.

```javascript
import { RealtimeClient } from "@orionis-framework/realtime-client";

const client = new RealtimeClient("/realtime/chat/lobby");
const unsubscribe = client.on("message", ([message]) => {
    console.log(message.author, message.text);
});

try {
    await client.connect();
    const delivery = await client.invoke("publish", [
        { author: "Ada", text: "¡Hola, sala!" },
    ]);
    console.log(delivery.delivered, delivery.failed);
} finally {
    unsubscribe();
    await client.dispose();
}
```

El evento `message` contiene el texto del chat. El resultado de `publish` indica cuántos envíos tuvieron éxito y cuántos fallaron. Si vence el tiempo de espera después del envío, un reintento automático puede duplicar el mensaje.

## TypeScript

Describe el mismo Hub en `chat.ts`. `RealtimeClient<ChatHub>` comprueba los nombres de métodos y eventos, infiere los datos de `message` y tipa el resultado de `publish`. El paquete incluye `index.d.ts`, así que los archivos `.ts` y `.tsx` usan la misma importación que JavaScript.

```ts
import { RealtimeClient } from "@orionis-framework/realtime-client";

type Draft = { author: string; text: string };
type Message = Draft & { room: string; sender: string };
type Delivery = { delivered: number; failed: number };

type ChatHub = {
    methods: { publish: { args: [message: Draft]; result: Delivery } };
    events: { message: [message: Message] };
};

export const chat = new RealtimeClient<ChatHub>("/realtime/chat/lobby");

export async function send(message: Draft) {
    await chat.connect();
    const { delivered, failed } = await chat.invoke("publish", [message]);
    return { delivered, failed };
}
```

Cada sección del contrato es opcional. Si declaras una sección, TypeScript comprueba los nombres que incluyes. Las secciones omitidas conservan la API JSON dinámica, igual que `new RealtimeClient(url)`. Valida los datos externos en tiempo de ejecución.

| Sección | Ejemplo de entrada | Llamada del cliente |
| --- | --- | --- |
| `methods` | `publish: { args: [Draft]; result: Delivery }` | `invoke("publish", [draft])` |
| `streams` | `updates: { args: [number]; item: number }` | `stream("updates", [3])` |
| `events` | `message: [Message]` | `on("message", ([message]) => …)` |
| `handlers` | `confirmAction: { args: [string]; result: boolean }` | `handle("confirmAction", ([id]) => …)` |

Declara los argumentos con nombre mediante `kwargs: { room: string }` o `kwargs?: { room: string }` en un método o stream. Si solo hay argumentos obligatorios con nombre, pasa un array posicional vacío, como en `client.invoke("count", [], { kwargs: { room: "lobby" } })`.

### React y TSX

En un proyecto React, suscríbete desde `LatestMessage.tsx`. El efecto devuelve la función de cancelación, así que React elimina esta suscripción al desmontar el componente.

```tsx
import { useEffect, useState } from "react";
import { chat } from "./chat.js";

export function LatestMessage() {
    const [latest, setLatest] = useState("");

    useEffect(() => {
        return chat.on("message", ([message]) => {
            setLatest(message.author + ": " + message.text);
        });
    }, []);

    return <output>{latest}</output>;
}
```

La aplicación gestiona la conexión compartida. Ejecuta `await chat.connect()` al entrar en la sala para recibir mensajes desde el inicio. Usa `await chat.stop()` al salir y `await chat.dispose()` cuando la aplicación deje de usar el cliente de forma definitiva.

## Configuración del navegador

### Importación directa en el navegador

Copia `node_modules/@orionis-framework/realtime-client/orionis-realtime.js` al directorio de assets que sirva tu aplicación e impórtalo desde otro módulo o `<script type="module">`. Ajusta la URL de importación a esa ubicación. El navegador debe cargar los archivos mediante HTTP(S).

Si sirves ambos archivos desde la misma carpeta, sustituye el nombre del paquete por esta ruta relativa.

```javascript
import { RealtimeClient } from "./orionis-realtime.js";
```

### Orígenes del navegador

Orionis admite por defecto conexiones del navegador desde el mismo origen. Si la página y el Hub usan puertos o dominios distintos, añade el **origen HTTP(S) de la página** al archivo `.env` de la aplicación Orionis. Para una página servida por Vite en `http://localhost:5173` y un Hub en `ws://localhost:8000/realtime`, utiliza

```dotenv
CORS_ALLOW_ORIGINS="list:['http://localhost:5173']"
```

Conserva los demás orígenes de confianza de la aplicación y reinicia Orionis. Indica el esquema, el nombre de host y el puerto exactos, sin ruta. `localhost` y `127.0.0.1` son hosts distintos. El servidor comprueba el origen antes de invocar el Hub. Una conexión de Node.js sin cabecera `Origin` puede funcionar aunque el servidor rechace al navegador con HTTP 403.

## API pública

| API | Comportamiento |
| --- | --- |
| `new RealtimeClient(url, options?)` | Acepta un string de URL, un objeto `URL` o una fábrica asíncrona de URL. |
| `connect(): Promise<void>` | Idempotente; resuelve después de un mensaje Realtime `ready` válido, no sólo al abrir WebSocket. |
| `stop(): Promise<void>` | Detiene transporte y reconexión; `connect()` puede iniciarlo nuevamente. |
| `dispose(): Promise<void>` | Cierre definitivo. Esta instancia no puede volver a conectarse. |
| `state` | `idle`, `connecting`, `connected`, `reconnecting`, `stopping` o `disposed`. |
| `connectionId` | ID del servidor mientras está conectado; `null` en otros estados. |
| `invoke(target, args?, options?)` | Devuelve una promesa con el valor JSON del resultado. Requiere conexión activa. |
| `stream(target, args?, options?)` | Inicia inmediatamente un stream y devuelve su iterador asíncrono. |
| `on(target, handler)` | Recibe un **array** de argumentos del evento; devuelve una función para cancelar la suscripción. |
| `handle(target, handler)` | Registra un handler invocable por el servidor por nombre; devuelve una función para retirarlo. Rechaza duplicados. |
| `onState(handler)` | Recibe `{ state, previous, attempt }`; devuelve una función para cancelar la suscripción. |
| `onError(handler)` | Observa instancias normalizadas de `RealtimeError`; devuelve una función para cancelar la suscripción. |

`invoke` y `stream` reciben argumentos posicionales `args` y las opciones `{ kwargs, timeoutMs, serverTimeout, signal }`. `kwargs` es un objeto JSON. Para `invoke`, `stream`, `on` y `handle` utiliza identificadores públicos de Python de hasta 128 puntos de código Unicode. Se admiten nombres como `café` y `new_message`. El cliente rechaza los nombres que empiezan con `_` o contienen puntos, espacios o guiones. Usa el nombre o alias exacto que expone el Hub.

`timeoutMs` es un plazo local total en **milisegundos**, con el valor de `invocationTimeoutMs` por defecto; `0` lo desactiva. `serverTimeout` es opcional, se envía en el campo `timeout` del protocolo en **segundos** y debe cumplir la política del servidor. Si lo omites, esa política decide el plazo. Son dos límites independientes.

El framework no impone un plazo de ejecución predeterminado a los streams, pero el límite local del cliente sigue aplicándose. Para un feed de larga duración utiliza `client.stream("updates", [], { timeoutMs: 0 })` y cancélalo cuando dejes de consumirlo. `serverTimeout` establece un plazo total en el servidor, incluida la transmisión; no mide inactividad.

Las entradas inválidas producen `TypeError`. Una invocación rechaza su promesa; preparar un stream puede lanzar inmediatamente. `onError` permite observar fallos de transporte, protocolo y callbacks; no reemplaza la captura del error de cada operación.

En el navegador, las URL relativas se resuelven respecto a la página actual. Las URL HTTP(S) se convierten a WS(S). Se rechazan credenciales en la URL y fragmentos. Los fallos de conexión o de la fábrica de URL rechazan `connect()` con `ConnectionError` y conservan el error original como causa.

## Consumir un stream

Prepara el [ejemplo FeedHub](https://docs.orionis-framework.com/es/realtime/protocol-and-streaming/), que publica `/realtime/feed` y `updates(count)`:

```javascript
import { RealtimeClient } from "./orionis-realtime.js";

const url = new URL("/realtime/feed", location.href);
url.protocol = location.protocol === "https:" ? "wss:" : "ws:";
const client = new RealtimeClient(url);

try {
    await client.connect();

    const updates = client.stream("updates", [3], {
        timeoutMs: 15000,
        serverTimeout: 10,
    });
    for await (const value of updates) {
        console.log("Update:", value); // 0, 1, 2.
    }
} finally {
    await client.dispose();
}
```

Un stream se inicia **al crearlo**: registra y envía la invocación antes del primer `next()`. Consúmelo o cancélalo. Sólo admite un `next()` pendiente; no realiza lecturas concurrentes. Un `break` en `for await` llama a `return()` y cancela la invocación remota. `stream.cancel(reason)` también cancela; el motivo se conserva localmente como causa del error.

Si el productor falla después de emitir elementos, el iterador entrega los elementos pendientes en orden y luego lanza `RemoteError`. Cancelar un stream, ejecutar `return()` o lanzar un error con `throw()` descarta los elementos pendientes, incluso si el servidor ya terminó. No se envía una cancelación tardía al servidor.

Los buffers tienen límites de elementos y bytes. Un consumidor lento puede recibir `LimitError`; el cliente no crea una cola ilimitada ni solicita reproducir el stream al reconectarse.

Para cancelar una llamada normal mientras hay conexión:

```javascript
const controller = new AbortController();
const pending = client.invoke(
    "publish",
    [{ author: "Ada", text: "A cancellable operation" }],
    { signal: controller.signal, timeoutMs: 10000 },
);
controller.abort("The user cancelled");

try {
    await pending;
} catch (error) {
    console.log(error.code); // aborted.
}
```

Solicitar cancelación no revierte efectos ya completados en el servidor.

## Atender una llamada del servidor

El [ejemplo ConfirmationHub](https://docs.orionis-framework.com/es/realtime/protocol-and-streaming/) invoca `confirmAction` en un cliente. Registra el handler antes de conectar:

```javascript
const removeConfirmation = client.handle(
    "confirmAction",
    ([payload], { signal, connectionId }) => {
        console.log("Server call on:", connectionId);
        if (signal.aborted) return false;
        return window.confirm(String(payload.question));
    },
);
```

Los handlers reciben un array de argumentos y `{ signal, connectionId }`. Pueden devolver un valor JSON o una promesa; `undefined` se convierte en `null`. Un handler asíncrono debe respetar `signal` cuando realice trabajo cancelable. Sustituye el diálogo sencillo por la interfaz de tu aplicación cuando corresponda. Retíralo con `removeConfirmation()`.

Los handlers de eventos registrados con `on` no devuelven resultados. Eventos y llamadas del servidor comparten el presupuesto global `maxConcurrentHandlers` entre conexiones y están limitados por `callbackTimeoutMs`. El plazo aborta el callback y, para llamadas del servidor, envía una respuesta de error sin esperar indefinidamente. Una promesa de aplicación que ignore la cancelación retiene su plaza hasta terminar realmente. JavaScript no puede detener ese trabajo por la fuerza.

Se pueden registrar como máximo 1024 suscripciones combinadas de eventos, métodos, estados y errores. Cancela las suscripciones al retirar un componente para liberar su presupuesto de registros.

Los observadores `onState` y `onError` que devuelven promesas admiten una llamada pendiente por función registrada y como máximo 1024 promesas de observadores sin finalizar por cliente. Se omiten notificaciones mientras esa función siga pendiente o el presupuesto global esté lleno, en lugar de encolarlas. Cancelar la suscripción no libera la plaza de una promesa antes de que termine. Mantén breves estos observadores; los fallos de observadores de error se contienen.

## Opciones de conexión y valores predeterminados

Las opciones de tiempo de esta tabla se expresan en milisegundos:

| Opción | Valor predeterminado |
| --- | --- |
| `protocols` | `[]`; subprotocolos WebSocket, no selección de codec. |
| `webSocketFactory` | `WebSocket` nativo; función síncrona `(url, protocols) => socket`. |
| `connectTimeoutMs` | `10000` |
| `closeTimeoutMs` | `1000` |
| `invocationTimeoutMs` | `30000`; `0` desactiva el plazo local. |
| `callbackTimeoutMs` | `30000` |
| `heartbeatIntervalMs` | `30000`; `0` desactiva heartbeat. |
| `heartbeatTimeoutMs` | `10000` |
| `sendTimeoutMs` | `10000` |
| `maxPendingInvocations` | `128` |
| `maxConcurrentHandlers` | `32` |
| `maxMessageBytes` | `1048576` |
| `maxQueuedBytes` | `2097152` |
| `maxBufferedAmount` | `262144` |
| `maxStreamBufferItems` | `64` |
| `maxStreamBufferBytes` | `1048576` |
| `maxJsonDepth` | `64` |
| `maxJsonNodes` | `100000` |
| `reconnect.enabled` | `true` |
| `reconnect.maxAttempts` | `10` |
| `reconnect.initialDelayMs` | `500` |
| `reconnect.maxDelayMs` | `30000` |
| `reconnect.factor` | `2` |
| `reconnect.jitter` | `0.2` |

La fábrica de URL recibe `{ attempt, signal }`: la conexión inicial es el intento `0` y la primera reconexión es `1`. Puede devolver una URL asíncronamente para que tu aplicación resuelva datos de conexión actualizados. `webSocketFactory` es independiente y síncrona; permite transportes compatibles en pruebas u otros entornos.

Las fábricas de URL tienen además un límite fijo de 32 callbacks realmente pendientes por cliente, entre generaciones de conexión. Una fábrica que ignore la cancelación retiene su plaza hasta finalizar. Al alcanzar el límite, otro intento falla con `connect_failed` y una causa `LimitError` sin llamar a la fábrica; siguen aplicándose los límites de reconexión configurados.

Los presupuestos numéricos y plazos en milisegundos son enteros positivos seguros, excepto `invocationTimeoutMs`, `heartbeatIntervalMs` y `maxBufferedAmount`, que admiten cero. Los temporizadores no pueden superar `2147483647` milisegundos. Los intentos y la espera inicial de reconexión admiten cero, `factor` es como mínimo `1` y `jitter` va de `0` a `1`; la espera máxima debe ser igual o mayor que la inicial. Se admiten hasta 64 subprotocolos únicos y válidos de WebSocket. Las invocaciones aceptan hasta 64 argumentos posicionales y 64 nombrados. Se rechazan nombres de opciones desconocidos.

La reconexión restaura **únicamente el transporte**. Las llamadas y los streams pendientes fallan al desconectarse. La nueva conexión ejecuta de nuevo el ciclo del Hub. Restaura explícitamente el estado de la aplicación. El cliente nunca repite las invocaciones ni las suscripciones a grupos.

Si WebSocket informa de un error, el cliente espera hasta `closeTimeoutMs` para conocer el código de cierre y decidir si debe reintentar. Durante ese intervalo ignora los mensajes tardíos y suspende los temporizadores del transporte. Las nuevas operaciones en esa conexión fallida se rechazan con `not_connected`.

Ante un evento de cierre WebSocket, el cliente reintenta los códigos `1001`, `1006`, `1011`, `1012`, `1013` y `1014` si la reconexión está habilitada. Si recibe un cierre por política (`1008`), un cierre normal (`1000`) o un código privado (`4xxx`), queda inactivo. Si el Hub rechaza el upgrade HTTP con `403`, el navegador puede informar `1006` y ocultar el estado HTTP. En ese caso, el cliente reintenta como ante cualquier otro cierre anómalo con ese código. Un mensaje de protocolo inválido termina la conexión con `4002`. `stop()` y `dispose()` también detienen la reconexión.

Los fallos iniciales de URL, handshake y transporte pueden reintentarse. Tras un `error` del transporte, el cliente espera hasta `closeTimeoutMs` a recibir el código de cierre antes de tratar el error como recuperable. `reconnect.maxAttempts` cuenta los reintentos posteriores al intento inicial. Con un límite de `2`, un handshake rechazado repetidamente puede producir tres intentos (`0`, `1`, `2`) antes de que `connect()` rechace la promesa. La promesa original sigue pendiente durante los reintentos y se resuelve al recibir `ready`, que reinicia el contador.

Los detalles del cierre también dependen del transporte del servidor. El adaptador RSGI de Orionis no expone códigos ni motivos personalizados de cierre WebSocket saliente, por lo que un cierre iniciado por el servidor puede verse como código normal `1000`. El cliente no puede deducir un reinicio ni un rechazo de política a partir de ese código y no lo reintenta automáticamente. ASGI admite detalles de cierre explícitos. Tras un cierre no recuperable que deja el cliente inactivo, la aplicación puede decidir ejecutar otro `connect()` según su propio estado y política de acceso.

WebSocket del navegador no permite añadir encabezados HTTP arbitrarios de autenticación. Los subprotocolos no constituyen autorización. Configura el acceso en el handshake y las operaciones del Hub.

El protocolo Realtime no tiene mensajes de login, renovación de tokens ni expiración de sesiones. Orionis captura el contexto de autenticación del handshake y lo bifurca para cada invocación. La aplicación debe aplicar su política de expiración o revocación; una credencial vencida no garantiza por sí sola el cierre del socket. Una RPC puede fallar con los códigos `unauthorized` o `forbidden` de `RemoteError` manteniendo conectado el transporte. Renueva las credenciales mediante el flujo de autenticación de tu aplicación y reconecta explícitamente si necesitas una identidad nueva en el handshake. La fábrica de URL puede resolver datos actualizados en cada intento; no registres credenciales ni incluyas secretos de larga duración en las URL.

### Grupos y suscripciones a eventos

`on` registra un listener local; su función de desuscripción elimina únicamente ese listener. Orionis no tiene mensajes de protocolo integrados `subscribe`, `join` o `leave`. La membresía pertenece al hook `onConnect` del Hub o a métodos `@remote` definidos por la aplicación que utilizan `self.groups.join(...)` y `self.groups.leave(...)`. Invoca esos métodos sólo si tu Hub los expone. Registra los listeners antes de invocar el método de ingreso para recibir eventos tempranos. La membresía pertenece al Hub y la conexión, se elimina al desconectarse y este cliente no la restaura automáticamente. El administrador integrado es local a cada worker; un despliegue con varios workers debe contemplar ese límite en el servidor.

## Errores y límites JSON

Exports con nombre: `RealtimeError`, `ConnectionError`, `ProtocolError`, `RemoteError`, `TimeoutError`, `AbortError` y `LimitError`.

- `RemoteError` conserva el `code` y el `message` públicos del servidor. Orionis puede devolver códigos de aplicación con más de 64 caracteres. El límite de 64 caracteres se aplica a los códigos de error que el cliente envía al responder a un callback.
- Los códigos locales de timeout de operación, cancelación, protocolo y límites son `timeout`, `aborted`, `protocol_error` y `limit_exceeded`. Un plazo agotado en la cola de envío utiliza `send_timeout`; lecturas concurrentes de un stream utilizan `concurrent_next`.
- Los errores de conexión incluyen `connection_lost`, `not_connected`, `connect_failed`, `connect_timeout`, `heartbeat_timeout`, `send_failed`, `stopped` y `disposed`.
- Los errores ordinarios de handlers se normalizan a `callback_error`; se conservan los códigos de errores que ya son `RealtimeError`. Los fallos de observadores de errores se aíslan.

Sólo se admiten datos JSON simples. Se rechazan ciclos, getters, números no finitos, `undefined`, `bigint`, `Date` y objetos no simples, en lugar de convertirlos silenciosamente. Claves JSON como `__proto__` y `constructor` permanecen como datos inertes. Los mensajes entrantes se limitan y validan; un frame de protocolo inválido termina la conexión y no se interpreta como un resultado satisfactorio.

`maxMessageBytes` mide los bytes UTF-8 de cada mensaje original. El valor predeterminado de 1 MiB coincide con `REALTIME_MAX_MESSAGE_SIZE`. Los límites predeterminados de 128 llamadas pendientes del cliente y 16 invocaciones simultáneas por conexión en el servidor son independientes. Ten en cuenta el error `busy` al programar llamadas concurrentes.

Las cadenas y claves de objetos deben contener Unicode bien formado. Los sustitutos UTF-16 aislados provocan un `TypeError` local. Se admiten pares válidos, incluidos los emojis. Un resultado inválido de un callback genera una respuesta de error sin interrumpir otras llamadas.

Los números JSON utilizan `Number` de JavaScript. Los identificadores enteros fuera del rango seguro `±Number.MAX_SAFE_INTEGER` pueden perder precisión al analizarse; represéntalos como strings en el protocolo de tu aplicación. `BigInt` no se serializa automáticamente.

Las declaraciones describen resultados JSON; no sustituyen la validación del servidor ni demuestran que un resultado remoto tenga la estructura de tu aplicación.

## Desarrollo

Empieza en la raíz del repositorio. `orionis-realtime.js` es el módulo independiente, `index.d.ts` contiene los tipos públicos y `scripts/test-package.mjs` comprueba el archivo instalable.

```bash
npm ci
npm run check
```

Las comprobaciones cubren sintaxis JavaScript, comportamiento del cliente, interoperabilidad con WebSocket nativo y casos TypeScript válidos e inválidos. También generan un tarball real, comprueban su contenido exacto y la integridad SHA-512 de npm, lo instalan sin conexión en un consumidor aislado y verifican sus importaciones y declaraciones. No se necesita compilación ni un manifiesto de integridad propio. Las pruebas y dependencias de desarrollo se excluyen del paquete.

Utiliza `npm run test:coverage` para consultar la cobertura. CI ejecuta las validaciones mediante `npm pack --dry-run` con Node.js 22 y 24, en Windows y Linux. Cuando cambies la API, actualiza ambas guías y los ejemplos `test/types.ts` y `test/consumer.tsx`. Ambos se compilan con resolución de módulos NodeNext y Bundler.

### Integración con el framework real

`npm run test:integration` inicia servidores locales de Orionis con operaciones de Hub y transportes WebSocket reales. Utiliza Python 3.14+ de `../framework/.venv` por defecto. Para elegir otra instalación, configura `ORIONIS_FRAMEWORK_PATH` con la raíz del repositorio o la carpeta `site-packages` que contiene `orionis` y `ORIONIS_PYTHON` con la ruta al intérprete. El proceso comprueba la ruta del módulo cargado. Define `ORIONIS_FRAMEWORK_VERSION` para exigir una versión exacta. La prueba falla si faltan requisitos o hay discrepancias.

```bash
npm run check:release
```

Este comando comprueba el paquete npm y ejecuta las pruebas de integración. CI utiliza el código fuente de la versión de referencia en Node.js 22 y 24 y repite la integración con el paquete publicado en PyPI en Node.js 24. Python y Orionis solo se necesitan para las pruebas de integración.

### Archivos de la versión

Tras completar `npm run check:release`, ejecuta `npm pack` para crear el archivo instalable. El hook `prepack` repite las comprobaciones locales del paquete. Adjunta el archivo probado y `SHA256SUMS.txt` a la [versión correspondiente en GitHub](https://github.com/orionis-framework/realtime-client/releases). La publicación del mismo archivo en npm es un paso manual independiente.

## Cómo contribuir

<a href="https://orionis-framework.com/es/cosmo/"><img align="right" width="78" src="https://raw.githubusercontent.com/orionis-framework/.github/main/profile/assets/cosmo-wave.webp" alt="Conoce a Cosmo, la mascota de Orionis" /></a>

Comparte tu idea en [Discussions](https://github.com/orgs/orionis-framework/discussions) o [informa de un error](https://github.com/orionis-framework/realtime-client/issues) con un ejemplo mínimo, las versiones del cliente y del framework, y la versión del navegador o de Node.js.

[Historial de cambios](https://github.com/orionis-framework/realtime-client/blob/master/CHANGELOG.md) · [Framework](https://github.com/orionis-framework/framework) · [Documentación](https://docs.orionis-framework.com/es/realtime/) · [Patrocina Orionis](https://github.com/sponsors/rmunate)

---

<p align="center">
  Creado y mantenido por <a href="https://github.com/rmunate">Raúl Mauricio Uñate Castro</a><br />
  Distribuido bajo la <a href="https://github.com/orionis-framework/realtime-client/blob/master/LICENSE">licencia MIT</a>.
</p>
