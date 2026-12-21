/** Payload does not match the event contract. Publish is rejected. */
export class EventPayloadError extends Error {
  readonly eventName: string;
  readonly eventVersion: number;

  constructor(eventName: string, eventVersion: number, detail: string) {
    super(`Event ${eventName} version ${eventVersion} payload ${detail}`);
    this.name = 'EventPayloadError';
    this.eventName = eventName;
    this.eventVersion = eventVersion;
  }
}

/** A manifest `payloadSchema` is not the flat type map the bus accepts. */
export class EventSchemaError extends Error {
  constructor(message: string) {
    super(message);
    this.name = 'EventSchemaError';
  }
}

/**
 * Manifest declarations and registered handlers disagree.
 * Thrown during API startup so the process does not serve a partial bus.
 */
export class EventRegistrationError extends Error {
  constructor(message: string) {
    super(message);
    this.name = 'EventRegistrationError';
  }
}

/** A subscriber failed after the defined attempts, or a queued job was rejected. */
export class EventDeliveryError extends Error {
  constructor(message: string, options?: { cause?: unknown }) {
    super(message, options);
    this.name = 'EventDeliveryError';
  }
}

/** Queued event data is not the job contract. */
export class EventJobError extends Error {
  constructor(message: string) {
    super(message);
    this.name = 'EventJobError';
  }
}
