export type MailboxEventName = 'inquiry:created' | 'reply:created' | 'visit:created';

export interface MailboxEventPayloadMap {
  'inquiry:created': {
    inquiryId: string;
    ticketCode: string;
    authorName: string;
    title: string;
    createdAt: string;
  };
  'reply:created': {
    inquiryId: string;
    ticketCode: string;
    senderRole: 'visitor' | 'admin';
    senderName: string;
    bodyPreview: string;
    createdAt: string;
  };
  'visit:created': {
    id: string;
    path: string;
    deviceType: string;
    createdAt: string;
  };
}

export interface BrokerMessage<E extends MailboxEventName = MailboxEventName> {
  event: E;
  data: MailboxEventPayloadMap[E];
}

type Listener = (message: BrokerMessage) => void;

const globalForBroker = globalThis as typeof globalThis & {
  __mailboxBroker?: Set<Listener>;
};

const listeners = (globalForBroker.__mailboxBroker ??= new Set<Listener>());

export function subscribe(listener: Listener): () => void {
  listeners.add(listener);
  return () => {
    listeners.delete(listener);
  };
}

export function publish<E extends MailboxEventName>(
  event: E,
  data: MailboxEventPayloadMap[E]
): void {
  const message: BrokerMessage<E> = { event, data };
  for (const listener of listeners) {
    try {
      listener(message);
    } catch {
      // Drop errors from closed listeners safely
    }
  }
}
