import Docker from 'dockerode';

export class SecurityViolation extends Error {
    constructor(message: string) {
        super(message);
        this.name = 'SecurityViolation';
    }
}

export interface ExecutionPayload {
    action: string;
    target?: string;
    containerId?: string;
}

// Allowlist: anything not listed here is refused before Docker is touched.
export const executeAction = async (payload: ExecutionPayload) => {
    if (payload?.action !== 'RESTART_CONTAINER') {
        throw new SecurityViolation(`Action not permitted: ${String(payload?.action)}`);
    }
    if (!payload.containerId) {
        throw new SecurityViolation('RESTART_CONTAINER requires a containerId');
    }
    // Built per call: the Docker client is only needed when an allowed action runs.
    await new Docker().getContainer(payload.containerId).restart();
};
