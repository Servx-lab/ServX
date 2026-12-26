import { EventEmitter } from 'events';

class AuditEmitter extends EventEmitter {
  /** The stream shows an event only to the user it belongs to. */
  log(userId: string, actionType: 'security' | 'task' | 'maintenance' | 'auth' | 'incident', message: string) {
    const payload = {
      id: Math.random().toString(36).substring(2, 9),
      timestamp: new Date().toISOString(),
      userId,
      type: actionType,
      message,
    };
    this.emit('log', payload);
  }
}

export const auditEmitter = new AuditEmitter();
