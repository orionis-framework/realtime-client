/**
 * Orionis Realtime v1 JSON client.
 * Copyright (c) 2023 Raul Mauricio Uñate Castro.
 * MIT license; see the accompanying LICENSE file.
 */

/** JSON values only: no undefined, bigint, Date, getters, cycles, nonfinite numbers, or lone surrogates. */
export type JsonValue = null | boolean | number | string | JsonValue[] | JsonObject;
export interface JsonObject {
  [key: string]: JsonValue;
}

export type RealtimeState =
  | 'idle'
  | 'connecting'
  | 'connected'
  | 'reconnecting'
  | 'stopping'
  | 'disposed';

export type Unsubscribe = () => void;

export interface RealtimeUrlContext {
  /** 0 for the initial connection, 1 for the first reconnect attempt. */
  readonly attempt: number;
  readonly signal: AbortSignal;
}

/** At most 32 unfinished URL-factory callbacks are retained per client. */
export type RealtimeUrlFactory = (
  context: RealtimeUrlContext,
) => string | URL | Promise<string | URL>;

export type RealtimeUrl = string | URL | RealtimeUrlFactory;

/** Structural transport surface; the native browser WebSocket satisfies it. */
export interface WebSocketLike {
  readonly readyState: number;
  readonly bufferedAmount: number;
  addEventListener(type: string, listener: (event: RealtimeSocketEvent) => void): void;
  removeEventListener(type: string, listener: (event: RealtimeSocketEvent) => void): void;
  send(data: string): void;
  close(code?: number, reason?: string): void;
}

export interface RealtimeSocketEvent {
  readonly type: string;
  readonly data?: unknown;
  readonly code?: number;
  readonly reason?: string;
  readonly wasClean?: boolean;
}

export type WebSocketFactory = (url: string, protocols: string[]) => WebSocketLike;

export interface ReconnectOptions {
  /** Default true. Reconnects transport only; never replays invocations or streams. */
  enabled?: boolean;
  /** Default 10. */
  maxAttempts?: number;
  /** Milliseconds; default 500. */
  initialDelayMs?: number;
  /** Milliseconds; default 30000. */
  maxDelayMs?: number;
  /** Default 2. */
  factor?: number;
  /** Default 0.2. */
  jitter?: number;
}

export interface RealtimeClientOptions {
  /** WebSocket subprotocols, not a Realtime codec selector. Default []. */
  protocols?: string[];
  /** Synchronous factory. Defaults to the native WebSocket constructor. */
  webSocketFactory?: WebSocketFactory;
  /** Default 10000 milliseconds; includes the Realtime ready handshake. */
  connectTimeoutMs?: number;
  /** Default 1000 milliseconds. */
  closeTimeoutMs?: number;
  /** Default 30000 milliseconds; 0 disables the local invocation deadline. */
  invocationTimeoutMs?: number;
  /** Default 30000 milliseconds; applies to event handlers and server callbacks. */
  callbackTimeoutMs?: number;
  /** Default 30000 milliseconds; 0 disables heartbeat. */
  heartbeatIntervalMs?: number;
  /** Default 10000 milliseconds. */
  heartbeatTimeoutMs?: number;
  /** Default 10000 milliseconds. */
  sendTimeoutMs?: number;
  /** Default 128. */
  maxPendingInvocations?: number;
  /**
   * Global budget for event handlers and server RPC handlers. Default 32.
   * Timed-out handlers retain their slot until their actual promise settles.
   */
  maxConcurrentHandlers?: number;
  /** Maximum UTF-8 bytes per WebSocket message. Default 1048576. */
  maxMessageBytes?: number;
  /** Default 2097152 bytes. */
  maxQueuedBytes?: number;
  /** Default 262144 bytes. */
  maxBufferedAmount?: number;
  /** Default 64 items per stream. */
  maxStreamBufferItems?: number;
  /** Default 1048576 bytes per stream. */
  maxStreamBufferBytes?: number;
  /** Default 64. */
  maxJsonDepth?: number;
  /** Default 100000. */
  maxJsonNodes?: number;
  reconnect?: ReconnectOptions;
}

export interface InvocationOptions {
  kwargs?: JsonObject;
  /** Total local deadline in milliseconds; 0 disables it. */
  timeoutMs?: number;
  /** Optional positive server deadline in seconds, sent as wire field timeout. */
  serverTimeout?: number;
  signal?: AbortSignal;
}

export interface RealtimeHandlerContext {
  readonly signal: AbortSignal;
  readonly connectionId: string;
}

export type RealtimeEventHandler<Args extends readonly unknown[] = JsonValue[]> =
  (args: Args) => void | Promise<void>;
export type RealtimeMethodHandler<Args extends readonly unknown[] = JsonValue[], Result = JsonValue | void> = (
  args: Args,
  context: RealtimeHandlerContext,
) => Result | Promise<Result>;

export interface RealtimeStateChange {
  readonly state: RealtimeState;
  readonly previous: RealtimeState;
  readonly attempt: number;
}

/** Single-consumer iterator; only one pending next() is supported. */
export interface RealtimeStream<Item = JsonValue> extends AsyncIterableIterator<Item> {
  /** Deliver buffered items in order before reporting a remote producer error. */
  next(): Promise<IteratorResult<Item>>;
  /** Stops consumption and requests cancellation of the remote invocation. */
  return(value?: unknown): Promise<IteratorResult<Item>>;
  throw(error?: unknown): Promise<IteratorResult<Item>>;
  /** Discards buffered items, including after completion. Reason is local AbortError.cause. */
  cancel(reason?: unknown): void;
}

export interface RealtimeErrorOptions {
  code?: string;
  cause?: unknown;
}

export class RealtimeError extends Error {
  readonly code: string;
  constructor(message?: string, options?: RealtimeErrorOptions);
}

export class ConnectionError extends RealtimeError {
  constructor(message?: string, options?: RealtimeErrorOptions);
}

export class ProtocolError extends RealtimeError {
  constructor(message?: string, options?: RealtimeErrorOptions);
}

export class RemoteError extends RealtimeError {
  constructor(code: string, message: string);
}

export class TimeoutError extends RealtimeError {
  constructor(message?: string, options?: RealtimeErrorOptions);
}

export class AbortError extends RealtimeError {
  constructor(message?: string, options?: RealtimeErrorOptions);
}

export class LimitError extends RealtimeError {
  constructor(message?: string, options?: RealtimeErrorOptions);
}

// Walk the declared fields so payload interfaces need no string index signature.
type JsonFields<T> = T extends JsonValue ? T
  : T extends (...args: never[]) => unknown ? never
  : T extends object ? { [P in keyof T]: JsonFields<T[P]> }
  : never;

type EntryFields<T, ExtraResult> = {
  [P in keyof T]: P extends 'kwargs'
    ? Exclude<JsonFields<T[P]>, readonly unknown[]>
    : JsonFields<T[P]> | (P extends 'result' ? ExtraResult : never)
};
type Entries<T, Shape, ExtraResult = never> = {
  [K in keyof T]: Shape & EntryFields<T[K], ExtraResult>
};
type Call = { args: readonly unknown[]; kwargs?: object };
type HubSections = Partial<Record<'methods' | 'streams' | 'events' | 'handlers', object>>;

interface Contract<Hub extends HubSections> {
  methods?: Entries<Hub['methods'], Call & { result: unknown }>;
  streams?: Entries<Hub['streams'], Call & { item: unknown }>;
  events?: Entries<Hub['events'], readonly unknown[]>;
  handlers?: Entries<Hub['handlers'], { args: readonly unknown[]; result: unknown }, void>;
}

type DynamicHub = {
  methods: Record<string, { args: JsonValue[]; result: JsonValue }>;
  streams: Record<string, { args: JsonValue[]; item: JsonValue }>;
  events: Record<string, JsonValue[]>;
  handlers: Record<string, { args: JsonValue[]; result: JsonValue | void }>;
};

type Catalog<Hub, Section extends keyof DynamicHub> =
  Section extends keyof Hub ? NonNullable<Hub[Section]> : DynamicHub[Section];
type OptionsFor<C> = 'kwargs' extends keyof C
  ? Omit<InvocationOptions, 'kwargs'> & Pick<C, 'kwargs'>
  : InvocationOptions;
type CallParameters<C extends Call> = C extends { kwargs: object }
  ? [args: C['args'], options: OptionsFor<C>]
  : [] extends C['args']
    ? [args?: C['args'], options?: OptionsFor<C>]
    : [args: C['args'], options?: OptionsFor<C>];

/**
 * Optionally describe methods, streams, events and handlers by target name.
 * Undeclared sections use the dynamic JSON API. Contracts are compile-time only.
 * Use public Python identifiers of at most 128 code points for all targets.
 */
export class RealtimeClient<Hub extends Contract<Hub> = {}> {
  constructor(url: RealtimeUrl, options?: RealtimeClientOptions);
  readonly state: RealtimeState;
  /** null unless state is connected. */
  readonly connectionId: string | null;
  /** Resolve on v1 ready. Reject with not_connected while a failed socket awaits close. */
  connect(): Promise<void>;
  /** Restartable shutdown. Call connect() again to start a new connection. */
  stop(): Promise<void>;
  /** Permanent shutdown; this client cannot reconnect afterward. */
  dispose(): Promise<void>;
  /** Requires connected state; never queues or replays disconnected calls. */
  invoke<K extends keyof Catalog<Hub, 'methods'> & string>(
    target: K, ...parameters: CallParameters<Catalog<Hub, 'methods'>[K]>
  ): Promise<Catalog<Hub, 'methods'>[K]['result']>;
  /** Eager: starts the invocation immediately; consume or cancel it. */
  stream<K extends keyof Catalog<Hub, 'streams'> & string>(
    target: K, ...parameters: CallParameters<Catalog<Hub, 'streams'>[K]>
  ): RealtimeStream<Catalog<Hub, 'streams'>[K]['item']>;
  on<K extends keyof Catalog<Hub, 'events'> & string>(
    target: K, handler: RealtimeEventHandler<Catalog<Hub, 'events'>[K]>
  ): Unsubscribe;
  /** Only one registered method handler per target is allowed. */
  handle<K extends keyof Catalog<Hub, 'handlers'> & string>(
    target: K,
    handler: RealtimeMethodHandler<Catalog<Hub, 'handlers'>[K]['args'], Catalog<Hub, 'handlers'>[K]['result']>
  ): Unsubscribe;
  /** Async observers coalesce: notifications are skipped while this handler is pending. */
  onState(handler: (change: RealtimeStateChange) => void): Unsubscribe;
  /** Async observers coalesce; at most 1024 unfinished observer callbacks are retained. */
  onError(handler: (error: RealtimeError) => void): Unsubscribe;
}
