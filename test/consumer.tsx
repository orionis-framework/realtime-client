import { RealtimeClient, type Unsubscribe } from "@orionis-framework/realtime-client";

// Compile JSX without coupling the client or its tests to a particular UI runtime.
declare global {
    namespace JSX {
        interface Element {
            readonly type: "output";
        }
        interface ElementChildrenAttribute {
            children: unknown;
        }
        interface IntrinsicElements {
            output: { children: string };
        }
    }
}

type StatusProps = Pick<RealtimeClient, "state" | "connectionId">;

function ConnectionStatus({ state, connectionId }: StatusProps) {
    return <output>{connectionId ?? state}</output>;
}

type ChatHub = { events: { message: [payload: { author: string; text: string }] } };
const client = new RealtimeClient<ChatHub>("wss://example.invalid/realtime");
export const initial = <ConnectionStatus state={client.state} connectionId={client.connectionId} />;

export function observeMessages(render: (element: JSX.Element) => void): Unsubscribe {
    return client.on("message", ([message]) => {
        render(<output>{message.author + ": " + message.text}</output>);
        // @ts-expect-error Render a string, not the entire event payload.
        render(<output>{message}</output>);
    });
}

export function observe(render: (element: JSX.Element) => void): Unsubscribe {
    return client.onState(({ state }) => {
        render(<ConnectionStatus state={state} connectionId={client.connectionId} />);
    });
}

// @ts-expect-error The client's public state union does not include "open".
export const invalidState = <ConnectionStatus state="open" connectionId={null} />;
// @ts-expect-error A connection ID must be a string or null.
export const invalidId = <ConnectionStatus state="connected" connectionId={42} />;
